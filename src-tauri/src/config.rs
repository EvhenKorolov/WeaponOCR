//! Настройки приложения. Хранятся в папке `data` рядом с .exe (`weaponocr_config.json`).

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

pub const CONFIG_FILE: &str = "weaponocr_config.json";
pub const CACHE_FILE: &str = "weaponocr_cache.json";
/// Файлы Python-версии (WeaponOCR.py) — используются для миграции.
pub const LEGACY_CONFIG_FILE: &str = "ocr_config.json";
pub const LEGACY_CACHE_FILE: &str = "ocr_cache.json";

#[derive(Serialize, Deserialize, Clone, PartialEq)]
#[serde(default)]
pub struct Config {
    pub tesseract_cmd: String,
    pub langs: String,
    /// Дополнительные аргументы Tesseract (как `tess_config` в Python-версии).
    pub tess_args: String,
    /// 0 = по числу ядер процессора.
    pub threads: usize,
    pub last_folder: String,
    pub show_fuzzy: bool,
    pub fuzzy_threshold: f32,
    pub batch_mode: bool,
    pub single_query: String,
    pub batch_text: String,
    /// Палитра оформления (id из ui/themes.js) или `auto` — как в Windows.
    pub theme: String,
    /// Пара для режима `auto` и переключателя «день/ночь».
    pub theme_dark: String,
    pub theme_light: String,
    /// Подпись подразделения в заголовке окна.
    pub unit_name: String,
    /// Путь к картинке эмблемы (копия в папке data) или пусто.
    pub emblem: String,
    /// Язык интерфейса: ru, uk, en.
    pub lang: String,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            tesseract_cmd: r"C:\Program Files\Tesseract-OCR\tesseract.exe".into(),
            langs: "rus+ukr+eng".into(),
            tess_args: "--oem 1 --psm 6".into(),
            threads: 0,
            last_folder: String::new(),
            show_fuzzy: false,
            fuzzy_threshold: 0.65,
            batch_mode: false,
            single_query: String::new(),
            batch_text: String::new(),
            theme: "dshv_night".into(),
            theme_dark: "dshv_night".into(),
            theme_light: "dshv_day".into(),
            unit_name: String::new(),
            emblem: String::new(),
            lang: "ru".into(),
        }
    }
}

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct LegacyConfig {
    pub tesseract_cmd: String,
    pub tess_config: String,
    pub langs: String,
    pub last_folder: String,
}

impl LegacyConfig {
    pub fn load(path: &Path) -> Option<Self> {
        let text = std::fs::read_to_string(path).ok()?;
        serde_json::from_str(&text).ok()
    }
}

pub fn exe_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(Path::to_path_buf))
        .unwrap_or_else(|| PathBuf::from("."))
}

/// Папка с данными: `data` рядом с .exe (портативный режим: программу можно
/// перенести вместе с папкой на другой компьютер).
pub fn data_dir() -> PathBuf {
    let d = exe_dir().join("data");
    let _ = std::fs::create_dir_all(&d);
    d
}

/// Ищет файл в папке data, рядом с .exe, затем в текущей папке.
pub fn find_near(name: &str) -> Option<PathBuf> {
    [data_dir(), exe_dir(), std::env::current_dir().unwrap_or_default()]
        .into_iter()
        .map(|d| d.join(name))
        .find(|p| p.is_file())
}

/// Версия 2.0 (egui) хранила настройки и кэш прямо рядом с .exe. Если новая
/// программа положена в ту же папку — переносим их в data один раз.
pub fn migrate_from_v2() {
    let data = data_dir();
    for name in [CONFIG_FILE, CACHE_FILE] {
        let old = exe_dir().join(name);
        let new = data.join(name);
        if old.is_file() && !new.exists() {
            let _ = std::fs::copy(&old, &new);
        }
    }
}

impl Config {
    pub fn load() -> Self {
        let path = data_dir().join(CONFIG_FILE);
        if let Ok(text) = std::fs::read_to_string(&path) {
            if let Ok(cfg) = serde_json::from_str::<Config>(&text) {
                return cfg.with_detected_tesseract();
            }
        }
        // Первый запуск: переносим настройки из Python-версии, если они есть.
        let mut cfg = Config::default();
        if let Some(old) = find_near(LEGACY_CONFIG_FILE).and_then(|p| LegacyConfig::load(&p)) {
            if !old.tesseract_cmd.is_empty() {
                cfg.tesseract_cmd = old.tesseract_cmd;
            }
            if !old.langs.is_empty() {
                cfg.langs = old.langs;
            }
            if !old.tess_config.is_empty() {
                cfg.tess_args = old.tess_config;
            }
            cfg.last_folder = old.last_folder;
        }
        let cfg = cfg.with_detected_tesseract();
        cfg.save();
        cfg
    }

    pub fn save(&self) {
        let path = data_dir().join(CONFIG_FILE);
        if let Ok(text) = serde_json::to_string_pretty(self) {
            let _ = std::fs::write(path, text);
        }
    }

    /// Подпись настроек OCR: кэш действителен только для тех же языков и аргументов.
    pub fn ocr_signature(&self) -> u64 {
        signature(&self.langs, &self.tess_args)
    }

    pub fn tesseract_found(&self) -> bool {
        Path::new(&self.tesseract_cmd).is_file() || which_in_path(&self.tesseract_cmd).is_some()
    }

    fn with_detected_tesseract(mut self) -> Self {
        if !self.tesseract_found() {
            if let Some(p) = detect_tesseract() {
                self.tesseract_cmd = p.to_string_lossy().into_owned();
            }
        }
        self
    }

    pub fn effective_threads(&self) -> usize {
        if self.threads == 0 {
            std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4)
        } else {
            self.threads
        }
    }
}

pub fn signature(langs: &str, args: &str) -> u64 {
    // FNV-1a: стабилен между запусками и версиями Rust.
    let norm = format!("{}|{}", langs.trim(), args.split_whitespace().collect::<Vec<_>>().join(" "));
    let mut h: u64 = 0xcbf29ce484222325;
    for b in norm.bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

fn which_in_path(cmd: &str) -> Option<PathBuf> {
    if cmd.contains(['\\', '/']) {
        return None;
    }
    let exe = if cmd.to_lowercase().ends_with(".exe") { cmd.to_string() } else { format!("{cmd}.exe") };
    std::env::var_os("PATH").and_then(|paths| {
        std::env::split_paths(&paths).map(|d| d.join(&exe)).find(|p| p.is_file())
    })
}

pub fn detect_tesseract() -> Option<PathBuf> {
    let mut candidates = vec![
        PathBuf::from(r"C:\Program Files\Tesseract-OCR\tesseract.exe"),
        PathBuf::from(r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe"),
    ];
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        candidates.push(PathBuf::from(local).join(r"Programs\Tesseract-OCR\tesseract.exe"));
    }
    candidates
        .into_iter()
        .find(|p| p.is_file())
        .or_else(|| which_in_path("tesseract"))
}
