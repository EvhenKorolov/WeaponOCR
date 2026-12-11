//! Сопоставление номеров с распознанным текстом.
//!
//! Отличия от Python-версии:
//! * учитываются номера, которые OCR разбил на несколько слов («12 345»);
//! * для каждого номера сохраняется, какой именно номер найден (отчёт по списку);
//! * неточное сравнение — расстояние Дамерау–Левенштейна (OCR чаще всего путает
//!   или переставляет отдельные символы).

use crate::cache::Word;
use serde::Serialize;
use std::path::PathBuf;

pub const MIN_SCORE: f32 = 0.65;

#[derive(Clone, Debug, Serialize)]
pub struct Match {
    pub query: String,
    pub score: f32,
    pub text: String,
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

#[derive(Clone, Debug, Serialize)]
pub struct FileHit {
    pub path: PathBuf,
    pub best: f32,
    pub matches: Vec<Match>,
}


/// Исправляет типичные ошибки OCR в цифрах и оставляет только цифры.
pub fn ocr_digits(s: &str) -> String {
    s.chars()
        .map(|c| match c {
            'o' | 'о' | 'O' | 'О' => '0',
            'l' | 'i' | 'I' | '|' | '!' => '1',
            'z' | 'Z' => '2',
            's' | 'S' => '5',
            'b' | 'B' | 'в' | 'В' => '8',
            'g' | 'G' => '9',
            c => c,
        })
        .filter(char::is_ascii_digit)
        .collect()
}

fn score(candidate: &str, query: &str, single_word: bool) -> f32 {
    if candidate == query || (single_word && candidate.contains(query)) {
        return 1.0;
    }
    if candidate.len() < 3 {
        return 0.0;
    }
    let diff = candidate.len().abs_diff(query.len());
    if diff > 2 {
        return 0.0;
    }
    strsim::normalized_damerau_levenshtein(candidate, query) as f32 - diff as f32 * 0.05
}

/// Короткий токен без букв и цифр («-», «№», «/») — может стоять внутри номера.
fn is_separator(t: &str) -> bool {
    t.chars().count() <= 2 && t.chars().all(|c| !c.is_alphanumeric())
}

const MAX_PARTS: usize = 3;

pub fn find(words: &[Word], queries: &[String]) -> Vec<Match> {
    let mut out = Vec::new();
    for line in words.chunk_by(|a, b| a.l == b.l) {
        let digits: Vec<String> = line.iter().map(|w| ocr_digits(&w.t)).collect();
        for q in queries {
            let mut best: Option<Match> = None;
            for start in 0..line.len() {
                if digits[start].is_empty() {
                    continue;
                }
                let mut concat = String::new();
                let mut text = String::new();
                let (mut x0, mut y0, mut x1, mut y1) = (i32::MAX, i32::MAX, i32::MIN, i32::MIN);
                let mut parts = 0;
                for j in start..line.len() {
                    if parts == MAX_PARTS {
                        break;
                    }
                    let w = &line[j];
                    if digits[j].is_empty() {
                        if is_separator(&w.t) {
                            continue;
                        }
                        break;
                    }
                    concat.push_str(&digits[j]);
                    if !text.is_empty() {
                        text.push(' ');
                    }
                    text.push_str(&w.t);
                    x0 = x0.min(w.x);
                    y0 = y0.min(w.y);
                    x1 = x1.max(w.x + w.w);
                    y1 = y1.max(w.y + w.h);
                    parts += 1;

                    let s = score(&concat, q, parts == 1);
                    if s >= MIN_SCORE && best.as_ref().is_none_or(|b| s > b.score) {
                        best = Some(Match {
                            query: q.clone(),
                            score: s.min(1.0),
                            text: text.clone(),
                            x: x0,
                            y: y0,
                            w: x1 - x0,
                            h: y1 - y0,
                        });
                    }
                    if concat.len() > q.len() + 2 {
                        break;
                    }
                }
            }
            out.extend(best);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(tokens: &[&str]) -> Vec<Word> {
        tokens
            .iter()
            .enumerate()
            .map(|(i, t)| Word { t: t.to_string(), x: i as i32 * 50, y: 0, w: 40, h: 20, l: 1 })
            .collect()
    }

    fn q(s: &str) -> Vec<String> {
        vec![s.to_string()]
    }

    #[test]
    fn exact_and_ocr_errors() {
        assert_eq!(find(&line(&["№12345"]), &q("12345"))[0].score, 1.0);
        assert_eq!(find(&line(&["№1234S"]), &q("12345"))[0].score, 1.0);
        assert_eq!(find(&line(&["1O2З45"]), &q("102345")).len(), 1);
    }

    #[test]
    fn split_number() {
        let m = find(&line(&["АК-74", "№", "12", "345", "шт"]), &q("12345"));
        assert_eq!(m.len(), 1);
        assert_eq!(m[0].score, 1.0);
        assert_eq!(m[0].text, "12 345");
    }

    #[test]
    fn fuzzy() {
        let m = find(&line(&["12845"]), &q("12345"));
        assert!(m[0].score >= 0.75 && m[0].score < 1.0);
        assert!(find(&line(&["99999"]), &q("12345")).is_empty());
    }

    #[test]
    fn no_cross_line() {
        let mut w = line(&["12"]);
        w.extend(line(&["345"]).into_iter().map(|mut x| {
            x.l = 2;
            x
        }));
        assert!(find(&w, &q("12345")).iter().all(|m| m.score < 1.0));
    }
}
