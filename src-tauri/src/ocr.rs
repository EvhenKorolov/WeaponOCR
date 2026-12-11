//! Запуск Tesseract. Изображение подаётся через stdin, поэтому пути с кириллицей
//! не создают проблем, а временные файлы не нужны.

use crate::cache::Word;
use anyhow::{anyhow, Context, Result};
use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[derive(Debug)]
pub enum OcrError {
    /// Tesseract не найден — дальнейший поиск бессмысленен.
    NotFound(String),
    Other(anyhow::Error),
}

pub fn run(cmd: &str, langs: &str, args: &str, image: &Path) -> Result<Vec<Word>, OcrError> {
    let bytes = std::fs::read(image)
        .with_context(|| "не удалось прочитать файл")
        .map_err(OcrError::Other)?;

    let mut command = Command::new(cmd);
    command
        .arg("stdin")
        .arg("stdout")
        .arg("-l")
        .arg(langs)
        .args(args.split_whitespace())
        .arg("tsv")
        // Каждый процесс Tesseract — в один поток: параллелим сами, по файлам.
        // Без этого N процессов × N потоков OpenMP перегружают процессор.
        .env("OMP_THREAD_LIMIT", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW

    let mut child = command.spawn().map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            OcrError::NotFound(cmd.to_string())
        } else {
            OcrError::Other(anyhow!("не удалось запустить Tesseract: {e}"))
        }
    })?;

    // Пишем stdin в отдельном потоке, чтобы не зависнуть на заполненном stdout.
    let mut stdin = child.stdin.take().expect("stdin");
    let writer = std::thread::spawn(move || {
        let _ = stdin.write_all(&bytes);
    });
    let output = child.wait_with_output().map_err(|e| OcrError::Other(e.into()))?;
    let _ = writer.join();

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        let line = err.lines().find(|l| !l.trim().is_empty()).unwrap_or("неизвестная ошибка");
        return Err(OcrError::Other(anyhow!("Tesseract: {line}")));
    }
    Ok(parse_tsv(&String::from_utf8_lossy(&output.stdout)))
}

/// Разбирает TSV-вывод Tesseract, оставляя только слова (level = 5).
pub fn parse_tsv(tsv: &str) -> Vec<Word> {
    let mut words = Vec::new();
    let mut last_line: Option<(u32, u32, u32, u32)> = None;
    let mut line_id = 0u32;

    for row in tsv.lines().skip(1) {
        let f: Vec<&str> = row.splitn(12, '\t').collect();
        if f.len() < 12 || f[0] != "5" {
            continue;
        }
        let text = f[11].trim();
        if text.is_empty() {
            continue;
        }
        let n = |i: usize| f[i].trim().parse::<i64>().unwrap_or(0);
        let key = (n(1) as u32, n(2) as u32, n(3) as u32, n(4) as u32);
        if last_line != Some(key) {
            line_id += 1;
            last_line = Some(key);
        }
        words.push(Word {
            t: text.to_string(),
            x: n(6) as i32,
            y: n(7) as i32,
            w: n(8) as i32,
            h: n(9) as i32,
            l: line_id,
        });
    }
    words
}

pub fn version(cmd: &str) -> Result<String> {
    let mut command = Command::new(cmd);
    command.arg("--version");
    #[cfg(windows)]
    command.creation_flags(0x0800_0000);
    let out = command.output()?;
    let text = String::from_utf8_lossy(&out.stdout).to_string() + &String::from_utf8_lossy(&out.stderr);
    text.lines()
        .next()
        .map(|s| s.trim().to_string())
        .ok_or_else(|| anyhow!("пустой ответ"))
}
