use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};

pub(crate) fn normalize_search(input: &str) -> String {
    input
        .nfd()
        .filter(|character| !is_combining_mark(*character))
        .flat_map(char::to_lowercase)
        .collect()
}

pub(crate) fn matches_fields(search: &str, fields: [&str; 5]) -> bool {
    let fields = fields.map(normalize_search);
    search
        .split_whitespace()
        .map(normalize_search)
        .all(|word| fields.iter().any(|field| field.contains(&word)))
}
