//! Извлечение номеров для поиска из введённого текста.

use regex::Regex;
use std::collections::HashSet;
use std::sync::LazyLock;

/// Граница номера после «№» — как в Python-версии.
static CHUNK_SPLIT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"\(|\)|,|;|/|\bшт\b|\bод\b|\bк-т\b|\bз\b|\bв\b|\bна\b|\.").unwrap()
});

#[derive(Clone, Debug, serde::Serialize)]
pub struct Query {
    pub number: String,
    /// Строка, из которой взят номер (для отчёта в пакетном режиме).
    pub source: String,
}

pub fn digits_only(s: &str) -> String {
    s.chars().filter(|c| c.is_ascii_digit()).collect()
}

fn after_numero(line: &str) -> Vec<String> {
    line.split('№')
        .skip(1)
        .filter_map(|part| {
            let lower = part.to_lowercase();
            let chunk = CHUNK_SPLIT.split(&lower).next().unwrap_or("");
            let d = digits_only(chunk);
            (d.len() >= 3).then_some(d)
        })
        .collect()
}

/// Если знака «№» нет — берём «числовые» токены (≥3 цифр и цифры составляют
/// не меньше половины токена), чтобы можно было просто вставить номер или
/// столбец номеров из Excel.
fn plain_numbers(line: &str) -> Vec<String> {
    line.split(|c: char| c.is_whitespace() || c == ',' || c == ';')
        .filter_map(|tok| {
            let d = digits_only(tok);
            let alnum = tok.chars().filter(|c| c.is_alphanumeric()).count();
            (d.len() >= 3 && d.len() * 2 >= alnum).then_some(d)
        })
        .collect()
}

pub fn parse(text: &str, batch: bool) -> Vec<Query> {
    let lines: Vec<&str> = if batch { text.lines().collect() } else { vec![text] };
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for line in lines {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let nums = if line.contains('№') { after_numero(line) } else { plain_numbers(line) };
        for n in nums {
            if seen.insert(n.clone()) {
                out.push(Query { number: n, source: line.to_string() });
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn nums(t: &str, batch: bool) -> Vec<String> {
        parse(t, batch).into_iter().map(|q| q.number).collect()
    }

    #[test]
    fn numero_sign() {
        assert_eq!(nums("РПГ-7 № 12345 (1 шт)", false), vec!["12345"]);
        assert_eq!(nums("АК-74 №АА 1234, магазин №56789", false), vec!["1234", "56789"]);
        assert_eq!(nums("ПМ №12 в кобурі", false), Vec::<String>::new());
        assert_eq!(nums("АК № 777.5", false), vec!["777"]);
    }

    #[test]
    fn plain_and_batch() {
        assert_eq!(nums("12345", false), vec!["12345"]);
        assert_eq!(nums("12345\n67890\n\n12345", true), vec!["12345", "67890"]);
        assert_eq!(nums("РПГ-7 серія", false), Vec::<String>::new());
    }
}
