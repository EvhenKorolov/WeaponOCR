//! Фоновый поиск: обход папки, OCR (или кэш) и сопоставление в пуле потоков.

use crate::cache::{self, Cache};
use crate::matcher::{self, FileHit};
use crate::ocr::{self, OcrError};
use rayon::prelude::*;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::mpsc::{channel, Receiver};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, Instant};

pub const IMAGE_EXT: &[&str] = &["png", "jpg", "jpeg", "bmp", "tif", "tiff", "webp", "gif"];
const SAVE_EVERY: usize = 40;

#[derive(Clone)]
pub struct OcrSettings {
    pub cmd: String,
    pub langs: String,
    pub args: String,
    pub sig: u64,
    pub threads: usize,
}

pub enum Msg {
    Scanned { total: usize },
    Progress { done: usize, name: String, from_cache: bool },
    Hit(FileHit),
    Error { path: PathBuf, err: String },
    Fatal(String),
    Finished { cancelled: bool, ocr: usize, cached: usize, elapsed: Duration },
}

pub fn is_image(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| IMAGE_EXT.contains(&e.to_lowercase().as_str()))
}

pub fn collect_images(folder: &Path) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = walkdir::WalkDir::new(folder)
        .into_iter()
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_file() && is_image(e.path()))
        .map(|e| e.into_path())
        .collect();
    files.sort();
    files
}

pub fn spawn(
    folder: PathBuf,
    queries: Vec<String>,
    settings: OcrSettings,
    cache: Arc<RwLock<Cache>>,
    cancel: Arc<AtomicBool>,
) -> Receiver<Msg> {
    let (tx, rx) = channel();
    std::thread::spawn(move || {
        let start = Instant::now();
        let send = |m: Msg| {
            let _ = tx.send(m);
        };

        let files = collect_images(&folder);
        send(Msg::Scanned { total: files.len() });

        let done = AtomicUsize::new(0);
        let ocr_count = AtomicUsize::new(0);
        let cached_count = AtomicUsize::new(0);
        let save_lock = Mutex::new(());

        let pool = rayon::ThreadPoolBuilder::new()
            .num_threads(settings.threads.max(1))
            .build()
            .expect("thread pool");

        pool.install(|| {
            files.par_iter().for_each(|path| {
                if cancel.load(Ordering::Relaxed) {
                    return;
                }
                let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                // Паника на одном файле превращается в ошибку этого файла, а не падение программы.
                let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| process(path, &queries, &settings, &cache)))
                    .unwrap_or_else(|p| Err(OcrError::Other(anyhow::anyhow!("внутренняя ошибка: {}", crate::panic_text(&*p)))));
                let from_cache = matches!(result, Ok((_, true)));
                match result {
                    Ok((hit, cached)) => {
                        if cached {
                            cached_count.fetch_add(1, Ordering::Relaxed);
                        } else {
                            let n = ocr_count.fetch_add(1, Ordering::Relaxed) + 1;
                            // Периодически сохраняем кэш: сбой не потеряет часы OCR.
                            if n % SAVE_EVERY == 0 {
                                if let Ok(_g) = save_lock.try_lock() {
                                    cache::save_shared(&cache);
                                }
                            }
                        }
                        if let Some(hit) = hit {
                            send(Msg::Hit(hit));
                        }
                    }
                    Err(OcrError::NotFound(cmd)) => {
                        if !cancel.swap(true, Ordering::Relaxed) {
                            send(Msg::Fatal(format!("Tesseract не найден: {cmd}. Укажите путь в настройках.")));
                        }
                        return;
                    }
                    Err(OcrError::Other(e)) => send(Msg::Error { path: path.clone(), err: format!("{e:#}") }),
                }
                let d = done.fetch_add(1, Ordering::Relaxed) + 1;
                send(Msg::Progress { done: d, name, from_cache });
            });
        });

        let _g = save_lock.lock();
        cache::save_shared(&cache);
        send(Msg::Finished {
            cancelled: cancel.load(Ordering::Relaxed),
            ocr: ocr_count.load(Ordering::Relaxed),
            cached: cached_count.load(Ordering::Relaxed),
            elapsed: start.elapsed(),
        });
    });
    rx
}

fn process(
    path: &Path,
    queries: &[String],
    s: &OcrSettings,
    cache: &RwLock<Cache>,
) -> Result<(Option<FileHit>, bool), OcrError> {
    let (key, size, mtime) = cache::file_key(path).map_err(|e| OcrError::Other(e.into()))?;
    let (cached, copy) = {
        let c = cache.read().unwrap();
        match c.get(&key, size, mtime, s.sig) {
            Some(w) => (Some(w), false),
            None => (c.get_copy(&key, size, mtime, s.sig), true),
        }
    };
    let (words, from_cache) = match cached {
        Some(w) => {
            if copy {
                // Копия уже распознанного файла: запоминаем и под новым путём.
                cache.write().unwrap().insert(key, size, mtime, s.sig, w.clone());
            }
            (w, true)
        }
        None => {
            let w = Arc::new(ocr::run(&s.cmd, &s.langs, &s.args, path)?);
            cache.write().unwrap().insert(key, size, mtime, s.sig, w.clone());
            (w, false)
        }
    };
    let matches = matcher::find(&words, queries);
    let hit = (!matches.is_empty()).then(|| FileHit {
        path: path.to_path_buf(),
        best: matches.iter().map(|m| m.score).fold(0.0, f32::max),
        matches,
    });
    Ok((hit, from_cache))
}

