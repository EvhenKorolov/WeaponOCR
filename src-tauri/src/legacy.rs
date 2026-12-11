//! Импорт кэша Python-версии (ocr_cache.json), чтобы не распознавать заново
//! уже обработанные файлы.
//!
//! Ключ в Python-версии: md5(путь + str(os.path.getmtime(путь))), где путь
//! собран через os.walk/os.path.join от выбранной папки. Восстанавливаем ту же
//! строку для каждого файла в папке и переносим найденные записи.

use crate::cache::{self, Cache, Word};
use crate::config::{self, LegacyConfig};
use crate::search;
use anyhow::{Context, Result};
use md5::{Digest, Md5};
use serde::Deserialize;
use serde_json::Value;
use std::collections::HashMap;
use std::io::BufReader;
use std::path::Path;
use std::sync::{Arc, RwLock};

#[derive(Deserialize, Default)]
#[serde(default)]
struct LegacyData {
    page_num: Vec<Value>,
    block_num: Vec<Value>,
    par_num: Vec<Value>,
    line_num: Vec<Value>,
    left: Vec<Value>,
    top: Vec<Value>,
    width: Vec<Value>,
    height: Vec<Value>,
    text: Vec<Value>,
}

fn num(v: Option<&Value>) -> i64 {
    match v {
        Some(Value::Number(n)) => n.as_i64().unwrap_or(0),
        Some(Value::String(s)) => s.trim().parse().unwrap_or(0),
        _ => 0,
    }
}

fn to_words(d: &LegacyData) -> Vec<Word> {
    let mut words = Vec::new();
    let mut last = None;
    let mut line_id = 0u32;
    for (i, t) in d.text.iter().enumerate() {
        let text = match t {
            Value::String(s) => s.trim().to_string(),
            Value::Number(n) => n.to_string(),
            _ => continue,
        };
        if text.is_empty() {
            continue;
        }
        let key = (num(d.page_num.get(i)), num(d.block_num.get(i)), num(d.par_num.get(i)), num(d.line_num.get(i)));
        if last != Some(key) {
            line_id += 1;
            last = Some(key);
        }
        words.push(Word {
            t: text,
            x: num(d.left.get(i)) as i32,
            y: num(d.top.get(i)) as i32,
            w: num(d.width.get(i)) as i32,
            h: num(d.height.get(i)) as i32,
            l: line_id,
        });
    }
    words
}

/// Как Python печатает float (repr): кратчайшее представление, у целых — «.0».
fn py_float(f: f64) -> String {
    let s = format!("{f}");
    if s.contains('.') { s } else { s + ".0" }
}

fn py_mtime(path: &Path) -> Option<f64> {
    let d = std::fs::metadata(path).ok()?.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?;
    Some(d.as_secs() as f64 + d.subsec_nanos() as f64 * 1e-9)
}

pub struct ImportReport {
    pub imported: usize,
    pub legacy_entries: usize,
    pub folder: String,
}

/// `folder_override` — если пользователь хочет сопоставить с другой папкой.
pub fn import(cache_file: &Path, cache: &Arc<RwLock<Cache>>, folder_override: Option<&str>) -> Result<ImportReport> {
    let cfg_file = cache_file.with_file_name(config::LEGACY_CONFIG_FILE);
    let old_cfg = LegacyConfig::load(&cfg_file).unwrap_or_default();
    let folder = folder_override.map(str::to_string).unwrap_or(old_cfg.last_folder.clone());
    anyhow::ensure!(!folder.is_empty(), "в {} не указана папка (last_folder)", cfg_file.display());
    anyhow::ensure!(Path::new(&folder).is_dir(), "папка не найдена: {folder}");

    let langs = if old_cfg.langs.is_empty() { "rus+ukr+eng".to_string() } else { old_cfg.langs };
    let args = if old_cfg.tess_config.is_empty() { "--oem 1 --psm 6".to_string() } else { old_cfg.tess_config };
    let sig = config::signature(&langs, &args);

    let file = std::fs::File::open(cache_file).with_context(|| format!("не открыть {}", cache_file.display()))?;
    let legacy: HashMap<String, LegacyData> =
        serde_json::from_reader(BufReader::new(file)).context("неверный формат ocr_cache.json")?;

    let mut imported = 0;
    let base = Path::new(&folder);
    for path in search::collect_images(base) {
        let Ok(rel) = path.strip_prefix(base) else { continue };
        let mut py_path = folder.clone();
        for comp in rel.components() {
            py_path.push('\\');
            py_path.push_str(&comp.as_os_str().to_string_lossy());
        }
        let Some(mtime) = py_mtime(&path) else { continue };
        let key = format!("{:x}", Md5::digest(format!("{py_path}{}", py_float(mtime)).as_bytes()));
        let Some(data) = legacy.get(&key) else { continue };
        let Ok((new_key, size, mtime_ns)) = cache::file_key(&path) else { continue };
        cache.write().unwrap().insert(new_key, size, mtime_ns, sig, Arc::new(to_words(data)));
        imported += 1;
    }
    cache::save_shared(cache);
    Ok(ImportReport { imported, legacy_entries: legacy.len(), folder })
}

#[cfg(test)]
mod tests {
    #[test]
    fn float_repr() {
        assert_eq!(super::py_float(1768414556.5478878), "1768414556.5478878");
        assert_eq!(super::py_float(1768414556.0), "1768414556.0");
    }
}

