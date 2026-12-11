#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! WeaponOCR 3: интерфейс на Tauri (HTML/CSS в папке ui), поиск и OCR — на Rust.

mod cache;
mod config;
mod legacy;
mod matcher;
mod ocr;
mod query;
mod search;

use cache::Cache;
use config::Config;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::RecvTimeoutError;
use std::sync::{Arc, Mutex, RwLock};
use std::time::Duration;
use tauri::{Emitter, Manager, State, WebviewWindow};

type Res<T> = Result<T, String>;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

struct AppState {
    cfg: Mutex<Config>,
    cache: Arc<RwLock<Cache>>,
    cancel: Mutex<Arc<AtomicBool>>,
    running: Arc<AtomicBool>,
}

/// Текст паники из `catch_unwind`.
pub fn panic_text(p: &(dyn std::any::Any + Send)) -> String {
    p.downcast_ref::<&str>()
        .map(|s| s.to_string())
        .or_else(|| p.downcast_ref::<String>().cloned())
        .unwrap_or_else(|| "неизвестная ошибка".into())
}

/// Любая паника записывается в data/weaponocr_crash.log: у оконной программы нет
/// консоли, и иначе причину сбоя не узнать.
fn install_crash_log() {
    let default = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let text = format!(
            "[{}] WeaponOCR {} — паника в потоке «{}»: {}\n{}\n\n",
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0),
            env!("CARGO_PKG_VERSION"),
            std::thread::current().name().unwrap_or("?"),
            info,
            std::backtrace::Backtrace::force_capture(),
        );
        use std::io::Write;
        if let Ok(mut f) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(config::data_dir().join("weaponocr_crash.log"))
        {
            let _ = f.write_all(text.as_bytes());
        }
        default(info);
    }));
}

// ───────────────────────────── состояние и настройки ─────────────────────────────

fn state_json(st: &AppState) -> Value {
    let cfg = st.cfg.lock().unwrap().clone();
    let (entries, bytes) = {
        let c = st.cache.read().unwrap();
        (c.len(), c.disk_size())
    };
    json!({
        "config": cfg,
        "tesseractFound": cfg.tesseract_found(),
        "cache": { "entries": entries, "bytes": bytes },
        "dataDir": config::data_dir(),
        "version": env!("CARGO_PKG_VERSION"),
        "cpus": std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4),
        "running": st.running.load(Ordering::Relaxed),
    })
}

#[tauri::command]
fn get_state(st: State<AppState>) -> Value {
    state_json(&st)
}

/// Частичное обновление настроек: ключи из `patch` поверх текущих.
#[tauri::command]
fn save_settings(st: State<AppState>, patch: Value) -> Res<Value> {
    {
        let mut cfg = st.cfg.lock().unwrap();
        let mut cur = serde_json::to_value(&*cfg).map_err(err)?;
        if let (Some(obj), Some(p)) = (cur.as_object_mut(), patch.as_object()) {
            for (k, v) in p {
                obj.insert(k.clone(), v.clone());
            }
        }
        *cfg = serde_json::from_value(cur).map_err(err)?;
        cfg.save();
    }
    Ok(state_json(&st))
}

#[tauri::command]
fn preview_queries(text: String, batch: bool) -> Vec<query::Query> {
    query::parse(&text, batch)
}

#[tauri::command]
fn pick_folder(window: WebviewWindow, st: State<AppState>) -> Res<Value> {
    let last = st.cfg.lock().unwrap().last_folder.clone();
    let mut dlg = rfd::FileDialog::new().set_title("Папка с изображениями").set_parent(&window);
    if Path::new(&last).is_dir() {
        dlg = dlg.set_directory(&last);
    }
    if let Some(p) = dlg.pick_folder() {
        set_folder_inner(&st, p);
    }
    Ok(state_json(&st))
}

/// Папка, перетащенная в окно (или папка перетащенного файла).
#[tauri::command]
fn set_folder(st: State<AppState>, path: String) -> Res<Value> {
    let p = PathBuf::from(path);
    let dir = if p.is_dir() { Some(p) } else { p.parent().map(Path::to_path_buf) };
    if let Some(d) = dir.filter(|d| d.is_dir()) {
        set_folder_inner(&st, d);
    }
    Ok(state_json(&st))
}

fn set_folder_inner(st: &AppState, p: PathBuf) {
    let mut cfg = st.cfg.lock().unwrap();
    cfg.last_folder = p.to_string_lossy().into_owned();
    cfg.save();
}

// ───────────────────────────── поиск ─────────────────────────────

/// Запускает поиск по текущим настройкам. Ход поиска приходит событиями
/// `search` пачками раз в ~120 мс, чтобы интерфейс не захлёбывался.
#[tauri::command]
fn start_search(app: tauri::AppHandle, st: State<AppState>) -> Res<Value> {
    if st.running.load(Ordering::Relaxed) {
        return Err("Поиск уже идёт".into());
    }
    let cfg = st.cfg.lock().unwrap().clone();
    let folder = PathBuf::from(&cfg.last_folder);
    if cfg.last_folder.is_empty() || !folder.is_dir() {
        return Err("Сначала выберите папку с изображениями".into());
    }
    let text = if cfg.batch_mode { &cfg.batch_text } else { &cfg.single_query };
    let queries = query::parse(text, cfg.batch_mode);
    if queries.is_empty() {
        return Err("Не найдено номеров: нужен знак № и не меньше 3 цифр (или просто номер)".into());
    }
    if !cfg.tesseract_found() {
        return Err("Tesseract не найден — укажите путь в настройках".into());
    }

    let cancel = Arc::new(AtomicBool::new(false));
    *st.cancel.lock().unwrap() = cancel.clone();
    st.running.store(true, Ordering::Relaxed);
    let settings = search::OcrSettings {
        cmd: cfg.tesseract_cmd.clone(),
        langs: cfg.langs.clone(),
        args: cfg.tess_args.clone(),
        sig: cfg.ocr_signature(),
        threads: cfg.effective_threads(),
    };
    let numbers = queries.iter().map(|q| q.number.clone()).collect();
    let rx = search::spawn(folder, numbers, settings, st.cache.clone(), cancel);
    let running = st.running.clone();

    std::thread::spawn(move || {
        let mut batch = Batch::default();
        loop {
            let msg = rx.recv_timeout(Duration::from_millis(120));
            let mut done = false;
            match msg {
                Ok(m) => done = batch.push(m),
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => done = true,
            }
            // всё, что уже пришло, — в ту же пачку
            while !done {
                match rx.try_recv() {
                    Ok(m) => done = batch.push(m),
                    Err(_) => break,
                }
            }
            if done {
                running.store(false, Ordering::Relaxed);
            }
            if !batch.is_empty() || done {
                let _ = app.emit("search", batch.take());
            }
            if done {
                break;
            }
        }
    });
    Ok(json!({ "queries": queries }))
}

#[derive(Default)]
struct Batch {
    hits: Vec<matcher::FileHit>,
    errors: Vec<(PathBuf, String)>,
    progress: Option<(usize, String)>,
    cached: usize,
    total: Option<usize>,
    fatal: Option<String>,
    finished: Option<Value>,
}

impl Batch {
    /// true — поиск закончен.
    fn push(&mut self, m: search::Msg) -> bool {
        use search::Msg::*;
        match m {
            Scanned { total } => self.total = Some(total),
            Progress { done, name, from_cache } => {
                if self.progress.as_ref().is_none_or(|(d, _)| done > *d) {
                    self.progress = Some((done, name));
                }
                self.cached += from_cache as usize;
            }
            Hit(h) => self.hits.push(h),
            Error { path, err } => self.errors.push((path, err)),
            Fatal(e) => self.fatal = Some(e),
            Finished { cancelled, ocr, cached, elapsed } => {
                self.finished = Some(json!({ "cancelled": cancelled, "ocr": ocr, "cached": cached, "secs": elapsed.as_secs_f64() }));
                return true;
            }
        }
        false
    }

    fn is_empty(&self) -> bool {
        self.hits.is_empty() && self.errors.is_empty() && self.progress.is_none() && self.total.is_none() && self.fatal.is_none()
    }

    fn take(&mut self) -> Value {
        let b = std::mem::take(self);
        json!({
            "total": b.total,
            "progress": b.progress.map(|(d, n)| json!({ "done": d, "name": n })),
            "cached": b.cached,
            "hits": b.hits,
            "errors": b.errors.iter().map(|(p, e)| json!({ "path": p, "err": e })).collect::<Vec<_>>(),
            "fatal": b.fatal,
            "finished": b.finished,
        })
    }
}

#[tauri::command]
fn stop_search(st: State<AppState>) {
    st.cancel.lock().unwrap().store(true, Ordering::Relaxed);
}

// ───────────────────────────── просмотр и файлы ─────────────────────────────

/// Уменьшенная копия изображения для просмотра (data: URL) и его исходный размер.
/// Декодируем здесь, а не в WebView: так открываются и TIFF, и файлы с любыми путями.
#[tauri::command]
async fn preview_image(path: String) -> Res<Value> {
    let r = std::panic::catch_unwind(|| -> Res<Value> {
        use base64::Engine;
        let img = image::ImageReader::open(&path)
            .map_err(err)?
            .with_guessed_format()
            .map_err(err)?
            .decode()
            .map_err(err)?;
        let (w, h) = (img.width(), img.height());
        let img = if w.max(h) > 2800 { img.thumbnail(2800, 2800) } else { img };
        let mut buf = std::io::Cursor::new(Vec::new());
        let enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, 88);
        img.to_rgb8().write_with_encoder(enc).map_err(err)?;
        let url = format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(buf.into_inner()));
        Ok(json!({ "url": url, "w": w, "h": h }))
    });
    r.unwrap_or_else(|p| Err(format!("сбой декодера: {}", panic_text(&*p))))
}

#[tauri::command]
fn open_path(path: String) -> Res<()> {
    open::that_detached(path).map_err(err)
}

#[tauri::command]
fn reveal_path(path: String) {
    #[cfg(windows)]
    {
        let _ = std::process::Command::new("explorer").arg("/select,").arg(&path).spawn();
    }
    #[cfg(not(windows))]
    if let Some(d) = Path::new(&path).parent() {
        let _ = open::that_detached(d);
    }
}

/// Сохранение текстового файла (отчёт CSV) через диалог.
#[tauri::command]
fn save_text(window: WebviewWindow, name: String, content: String) -> Res<Option<String>> {
    let Some(path) = rfd::FileDialog::new()
        .set_title("Сохранить отчёт")
        .set_file_name(&name)
        .add_filter("CSV (Excel)", &["csv"])
        .set_parent(&window)
        .save_file()
    else {
        return Ok(None);
    };
    std::fs::write(&path, content).map_err(err)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

// ───────────────────────────── эмблема ─────────────────────────────

/// Растровая эмблема становится и значком окна; SVG показывается только в интерфейсе.
fn apply_icon(app: &tauri::AppHandle, emblem: &str) {
    let Some(w) = app.get_webview_window("main") else { return };
    let icon = (!emblem.is_empty())
        .then(|| image::open(emblem).ok())
        .flatten()
        .map(|img| {
            let img = img.thumbnail(256, 256).to_rgba8();
            let (iw, ih) = img.dimensions();
            tauri::image::Image::new_owned(img.into_raw(), iw, ih)
        })
        .or_else(|| app.default_window_icon().cloned());
    if let Some(icon) = icon {
        let _ = w.set_icon(icon);
    }
}

#[tauri::command]
fn pick_emblem(window: WebviewWindow, st: State<AppState>) -> Res<Value> {
    let picked = rfd::FileDialog::new()
        .set_title("Эмблема подразделения")
        .add_filter("PNG / JPG / SVG / WEBP", &["png", "jpg", "jpeg", "svg", "webp"])
        .set_parent(&window)
        .pick_file();
    if let Some(src) = picked {
        let ext = src.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_else(|| "png".into());
        let dir = config::data_dir();
        for old in ["png", "jpg", "jpeg", "svg", "webp"] {
            let _ = std::fs::remove_file(dir.join(format!("emblem.{old}")));
        }
        let dest = dir.join(format!("emblem.{ext}"));
        std::fs::copy(&src, &dest).map_err(err)?;
        let dest = dest.to_string_lossy().into_owned();
        {
            let mut cfg = st.cfg.lock().unwrap();
            cfg.emblem = dest.clone();
            cfg.save();
        }
        apply_icon(window.app_handle(), &dest);
    }
    Ok(state_json(&st))
}

#[tauri::command]
fn clear_emblem(app: tauri::AppHandle, st: State<AppState>) -> Res<Value> {
    {
        let mut cfg = st.cfg.lock().unwrap();
        if !cfg.emblem.is_empty() {
            let _ = std::fs::remove_file(&cfg.emblem);
        }
        cfg.emblem.clear();
        cfg.save();
    }
    apply_icon(&app, "");
    Ok(state_json(&st))
}

/// Эмблема как data: URL для интерфейса.
#[tauri::command]
fn get_emblem(st: State<AppState>) -> Option<String> {
    use base64::Engine;
    let path = st.cfg.lock().unwrap().emblem.clone();
    if path.is_empty() {
        return None;
    }
    let bytes = std::fs::read(&path).ok()?;
    let mime = match Path::new(&path).extension().map(|e| e.to_string_lossy().to_lowercase()).as_deref() {
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("svg") => "image/svg+xml",
        Some("webp") => "image/webp",
        _ => "image/png",
    };
    Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

// ───────────────────────────── Tesseract и кэш ─────────────────────────────

#[tauri::command]
async fn tesseract_version(cmd: String) -> Res<String> {
    ocr::version(&cmd).map_err(|e| format!("{e:#}"))
}

#[tauri::command]
fn pick_tesseract(window: WebviewWindow) -> Option<String> {
    rfd::FileDialog::new()
        .set_title("tesseract.exe")
        .add_filter("tesseract.exe", &["exe"])
        .set_parent(&window)
        .pick_file()
        .map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
fn clear_cache(st: State<AppState>) -> Res<Value> {
    if st.running.load(Ordering::Relaxed) {
        return Err("Дождитесь окончания поиска".into());
    }
    st.cache.write().unwrap().clear();
    Ok(state_json(&st))
}

/// Импорт ocr_cache.json от Python-версии (WeaponOCR.py).
#[tauri::command]
async fn import_legacy(st: State<'_, AppState>) -> Res<String> {
    let Some(file) = rfd::FileDialog::new()
        .set_title("ocr_cache.json от WeaponOCR.py")
        .add_filter("ocr_cache.json", &["json"])
        .pick_file()
    else {
        return Ok(String::new());
    };
    let rep = legacy::import(&file, &st.cache, None).map_err(|e| format!("{e:#}"))?;
    Ok(format!("Импортировано {} из {} записей ({})", rep.imported, rep.legacy_entries, rep.folder))
}

// ───────────────────────────── запуск ─────────────────────────────

fn main() {
    install_crash_log();
    config::migrate_from_v2();
    let cfg = Config::load();
    let cache = Cache::load(config::data_dir().join(config::CACHE_FILE));
    let first_run = !cache.exists_on_disk();
    let state = AppState {
        cfg: Mutex::new(cfg),
        cache: Arc::new(RwLock::new(cache)),
        cancel: Mutex::new(Arc::new(AtomicBool::new(false))),
        running: Arc::new(AtomicBool::new(false)),
    };
    let cache_for_exit = state.cache.clone();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .manage(state)
        .setup(move |app| {
            let st = app.state::<AppState>();
            let emblem = st.cfg.lock().unwrap().emblem.clone();
            apply_icon(app.handle(), &emblem);
            // Окно скрыто до готовности интерфейса (без белой вспышки); интерфейс сам
            // показывает его, а это — запасной путь, если скрипт не дойдёт до show().
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_secs(3));
                if let Some(w) = handle.get_webview_window("main") {
                    if !w.is_visible().unwrap_or(true) {
                        let _ = w.show();
                    }
                }
            });
            // Первый запуск рядом с кэшем Python-версии — переносим его сам.
            if first_run {
                if let Some(legacy_file) = config::find_near(config::LEGACY_CACHE_FILE) {
                    let cache = st.cache.clone();
                    let handle = app.handle().clone();
                    std::thread::spawn(move || {
                        let msg = match legacy::import(&legacy_file, &cache, None) {
                            Ok(r) => json!({ "kind": "good", "text": format!("Перенесён кэш Python-версии: {} из {} записей", r.imported, r.legacy_entries) }),
                            Err(e) => json!({ "kind": "warn", "text": format!("Кэш Python-версии не перенесён: {e:#}") }),
                        };
                        // интерфейс мог ещё не загрузиться — даём ему время
                        std::thread::sleep(Duration::from_millis(1500));
                        let _ = handle.emit("toast", msg);
                    });
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_state,
            save_settings,
            preview_queries,
            pick_folder,
            set_folder,
            start_search,
            stop_search,
            preview_image,
            open_path,
            reveal_path,
            save_text,
            pick_emblem,
            clear_emblem,
            get_emblem,
            tesseract_version,
            pick_tesseract,
            clear_cache,
            import_legacy,
        ])
        .build(tauri::generate_context!())
        .expect("ошибка запуска WeaponOCR");

    app.run(move |handle, event| {
        if let tauri::RunEvent::Exit = event {
            if let Some(st) = handle.try_state::<AppState>() {
                st.cancel.lock().unwrap().store(true, Ordering::Relaxed);
            }
            cache::save_shared(&cache_for_exit);
        }
    });
}
