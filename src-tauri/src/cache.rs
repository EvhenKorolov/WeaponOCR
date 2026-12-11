//! Кэш результатов OCR. В отличие от Python-версии хранит только слова и их
//! координаты, а ключ учитывает размер файла, время изменения
//! и настройки OCR — смена языков не даёт устаревших результатов.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{BufReader, BufWriter};
use std::path::{Path, PathBuf};
use std::sync::Arc;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Word {
    pub t: String,
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
    /// Номер строки текста (слова одной строки идут подряд).
    pub l: u32,
}

#[derive(Serialize, Deserialize)]
pub struct Entry {
    pub size: u64,
    pub mtime: u64,
    pub sig: u64,
    pub words: Arc<Vec<Word>>,
}

#[derive(Serialize, Deserialize, Default)]
struct CacheFile {
    version: u32,
    entries: HashMap<String, Arc<Entry>>,
}

/// Имя файла + размер + время изменения + настройки OCR. При копировании папки
/// Windows сохраняет размер и время изменения, поэтому по этому ключу
/// копия находит результаты оригинала и не распознаётся заново.
type CopyKey = (String, u64, u64, u64);

pub struct Cache {
    path: PathBuf,
    entries: HashMap<String, Arc<Entry>>,
    by_copy: HashMap<CopyKey, Arc<Entry>>,
    dirty: bool,
}

fn copy_key(path_key: &str, e: &Entry) -> CopyKey {
    let name = Path::new(path_key).file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
    (name, e.size, e.mtime, e.sig)
}

impl Cache {
    pub fn load(path: PathBuf) -> Self {
        let entries = std::fs::File::open(&path)
            .ok()
            .and_then(|f| serde_json::from_reader::<_, CacheFile>(BufReader::new(f)).ok())
            .map(|c| c.entries)
            .unwrap_or_default();
        let by_copy = entries.iter().map(|(k, e)| (copy_key(k, e), e.clone())).collect();
        Self { path, entries, by_copy, dirty: false }
    }

    pub fn exists_on_disk(&self) -> bool {
        self.path.is_file()
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn disk_size(&self) -> u64 {
        std::fs::metadata(&self.path).map(|m| m.len()).unwrap_or(0)
    }

    pub fn is_dirty(&self) -> bool {
        self.dirty
    }

    pub fn get(&self, key: &str, size: u64, mtime: u64, sig: u64) -> Option<Arc<Vec<Word>>> {
        self.entries
            .get(key)
            .filter(|e| e.size == size && e.mtime == mtime && e.sig == sig)
            .map(|e| e.words.clone())
    }

    /// Результат для копии того же файла из другой папки (см. [`CopyKey`]).
    pub fn get_copy(&self, key: &str, size: u64, mtime: u64, sig: u64) -> Option<Arc<Vec<Word>>> {
        let probe = Entry { size, mtime, sig, words: Arc::default() };
        self.by_copy.get(&copy_key(key, &probe)).map(|e| e.words.clone())
    }

    pub fn insert(&mut self, key: String, size: u64, mtime: u64, sig: u64, words: Arc<Vec<Word>>) {
        let entry = Arc::new(Entry { size, mtime, sig, words });
        self.by_copy.insert(copy_key(&key, &entry), entry.clone());
        self.entries.insert(key, entry);
        self.dirty = true;
    }

    pub fn clear(&mut self) {
        self.entries.clear();
        self.by_copy.clear();
        let _ = std::fs::remove_file(&self.path);
        self.dirty = false;
    }

    /// Атомарное сохранение: пишем во временный файл и переименовываем,
    /// чтобы сбой во время записи не уничтожил кэш.
    pub fn snapshot(&self) -> (PathBuf, Vec<u8>) {
        let file = CacheFile { version: 2, entries: self.entries.clone() };
        (self.path.clone(), serde_json::to_vec(&file).unwrap_or_default())
    }

    pub fn mark_saved(&mut self) {
        self.dirty = false;
    }
}

pub fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    let tmp = path.with_extension("json.tmp");
    {
        let mut w = BufWriter::new(std::fs::File::create(&tmp)?);
        w.write_all(bytes)?;
        w.flush()?;
    }
    std::fs::rename(&tmp, path)
}

/// Сохраняет кэш, если есть изменения. Сериализация под блокировкой чтения,
/// запись на диск — уже без блокировки.
pub fn save_shared(cache: &std::sync::RwLock<Cache>) {
    let (path, bytes) = {
        let c = cache.read().unwrap();
        if !c.is_dirty() {
            return;
        }
        c.snapshot()
    };
    if write_atomic(&path, &bytes).is_ok() {
        cache.write().unwrap().mark_saved();
    }
}

/// Ключ файла и его метаданные: (путь, размер, mtime в наносекундах).
pub fn file_key(path: &Path) -> std::io::Result<(String, u64, u64)> {
    let meta = std::fs::metadata(path)?;
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0);
    Ok((path.to_string_lossy().into_owned(), meta.len(), mtime))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copied_file_found_by_name_size_mtime() {
        let mut c = Cache { path: PathBuf::new(), entries: HashMap::new(), by_copy: HashMap::new(), dirty: false };
        let words = Arc::new(vec![Word { t: "748091".into(), x: 1, y: 2, w: 3, h: 4, l: 1 }]);
        c.insert(r"C:\old\1\Довідка_01.jpg".into(), 100, 555, 7, words);
        assert!(c.get(r"C:\new\1\Довідка_01.jpg", 100, 555, 7).is_none());
        assert_eq!(c.get_copy(r"C:\new\1\довідка_01.JPG", 100, 555, 7).unwrap()[0].t, "748091");
        assert!(c.get_copy(r"C:\new\1\Довідка_01.jpg", 101, 555, 7).is_none(), "другой размер");
        assert!(c.get_copy(r"C:\new\1\Довідка_01.jpg", 100, 555, 8).is_none(), "другие настройки OCR");
    }
}
