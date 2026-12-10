//! Yer adı işleri (10 Aralık 2026'da JS'ten taşındı; sonuçlar eski JS ile birebir aynı, bkz. testler):
//!  - `merge_key`   ← `services/nearbyPlaces.ts normalize` (kaynak birleştirmede ad anahtarı)
//!  - `name_tokens` ← `services/coordinateRefine.ts computeTokens` (ad benzerliği, ikiz ayıklama)
//!  - `place_name_key` ← `coordinateRefine.placeNameKey`
//!
//! JS'teki `toLocaleLowerCase('tr-TR')` yerine `I → ı`, `İ → i` ve ardından evrensel küçük harf (Android'de yerel
//! ayarlı dönüşüm çok yavaştı). Düzenli ifadeler UTF-16 birimleriyle çalışıyordu; tutulan karakterlerin hepsi BMP'de
//! olduğundan karakter bazlı işlem aynı sonucu verir.

/// Bir karakterin Türkçe küçük harfi (I → ı, İ → i), `f`'ye tek tek verilir. Bütün dizgiyi küçültmekle aynı sonuç:
/// bağlama bağlı tek dönüşüm (Yunanca son sigma) iki katlayıcıda da atılan bir harf üretir.
#[inline]
fn lower_char(c: char, mut f: impl FnMut(char)) {
    match c {
        'I' => f('ı'),
        'İ' => f('i'),
        'A'..='Z' => f(c.to_ascii_lowercase()),
        c if c.is_ascii() => f(c),
        c => c.to_lowercase().for_each(f),
    }
}

/// Birleştirme anahtarı: küçük harf, yalnız `a-z 0-9 çğıöşüâîû` kalır (JS `normalize`).
pub fn merge_key(name: &str) -> String {
    let mut key = String::with_capacity(name.len());
    for c in name.chars() {
        lower_char(c, |l| {
            if l.is_ascii_lowercase() || l.is_ascii_digit() || matches!(l, 'ç' | 'ğ' | 'ı' | 'ö' | 'ş' | 'ü' | 'â' | 'î' | 'û') {
                key.push(l);
            }
        });
    }
    key
}

/// Ayırt edici olmayan kelimeler (JS `generic` düzenli ifadesi). Ad katlandıktan sonra yalnız ASCII kelimeler
/// kalır; listedeki Türkçe harfli biçimler (müzesi, gölü…) hiç eşleşmediği için burada yok.
const GENERIC: &[&str] = &[
    "antik", "kenti", "kent", "harabeleri", "harabesi", "yeri", "muzesi", "museum", "kalesi", "castle", "camii", "cami",
    "mosque", "milli", "parki", "park", "national", "selalesi", "waterfall", "golu", "lake", "koprusu", "bridge", "otel",
    "hotel", "the", "of",
];

/// Ad kelimeleri: `all` bütün kelimeler, `core` tür kelimeleri çıkarılmış hâli (hiç kalmazsa `all`). İkisi de
/// ilk görülme sırasıyla tekil (JS'te Set).
pub struct Tokens {
    pub all: Vec<String>,
    pub core: Vec<String>,
}

fn unique<'a>(words: impl Iterator<Item = &'a str>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for word in words {
        if !out.iter().any(|known| known == word) { out.push(word.to_owned()); }
    }
    out
}

/// Adı katlar: Türkçe harfler Latin karşılığına, aksanlar atılır, harf/rakam dışı her dizi tek boşluk olur.
/// JS: küçük harf → Türkçe harf eşlemesi → NFD → U+0300–036F atılır → `[^a-z0-9 ]+` boşluk. Karakter karakter
/// ayrıştırmak bütün dizgiyi NFD'lemekle aynı: NFD yalnız birleşen işaretlerin sırasını değiştirir, onlar da atılır
/// ya da boşluğa dönüşür.
pub fn fold_name(name: &str) -> String {
    let mut plain = String::with_capacity(name.len());
    let mut gap = false;
    let mut emit = |c: char| {
        if ('\u{300}'..='\u{36f}').contains(&c) { return; }
        if c.is_ascii_lowercase() || c.is_ascii_digit() || c == ' ' {
            plain.push(c);
            gap = false;
        } else if !gap {
            plain.push(' ');
            gap = true;
        }
    };
    for c in name.chars() {
        lower_char(c, |l| {
            let l = match l {
                'ç' => 'c', 'ğ' => 'g', 'ı' => 'i', 'ö' => 'o', 'ş' => 's', 'ü' => 'u', 'â' => 'a', 'î' => 'i', 'û' => 'u', other => other,
            };
            if l.is_ascii() { emit(l) } else { unicode_normalization::char::decompose_canonical(l, &mut emit) }
        });
    }
    plain
}

pub fn name_tokens(name: &str) -> Tokens {
    let plain = fold_name(name);
    let words = || plain.split(' ').filter(|word| word.len() > 1);
    let all = unique(words());
    let core = unique(words().filter(|word| !GENERIC.contains(word)));
    Tokens { core: if core.is_empty() { all.clone() } else { core }, all }
}

/// İkiz ayıklama anahtarı: ayırt edici kelimeler, sıralı, boşlukla (JS `placeNameKey`).
pub fn place_name_key(name: &str) -> String {
    let mut core = name_tokens(name).core;
    core.sort();
    core.join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys() {
        assert_eq!(merge_key("İzmir Saat Kulesi"), "izmirsaatkulesi");
        assert_eq!(merge_key("ISPARTA Café"), "ısparta".to_owned() + "caf");
        assert_eq!(place_name_key("Bodrum Kalesi"), "bodrum");
        assert_eq!(place_name_key("Efes Antik Kenti"), "efes");
        assert_eq!(place_name_key("Milli Park"), "milli park");
        assert_eq!(place_name_key("Ayasofya-i Kebir Câmi-i Şerifi"), "ayasofya kebir serifi");
        let t = name_tokens("Ölüdeniz Tabiat Parkı");
        assert_eq!(t.all, ["oludeniz", "tabiat", "parki"]);
        assert_eq!(t.core, ["oludeniz", "tabiat"]);
        assert_eq!(fold_name("Église Saint-Étienne!"), "eglise saint etienne ");
    }
}
