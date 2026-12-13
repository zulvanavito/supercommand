use std::collections::HashMap;

use base64::Engine as _;
use chrono::{DateTime, Datelike, NaiveDate, NaiveTime, TimeZone, Utc};
use chrono_tz::Tz;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::models::CalcResult;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FxRates {
    pub rates: HashMap<String, f64>,
    pub updated_at: Option<i64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NumberFormat {
    Id,
    Us,
}

impl NumberFormat {
    pub fn from_setting(s: &str) -> Self {
        if s.eq_ignore_ascii_case("us") {
            Self::Us
        } else {
            Self::Id
        }
    }
}

pub fn evaluate(query: &str, rem_to_px: f64, color_detection: bool) -> Option<CalcResult> {
    evaluate_with_options(query, rem_to_px, color_detection, None, NumberFormat::Id)
}

pub fn evaluate_with_fx(
    query: &str,
    rem_to_px: f64,
    color_detection: bool,
    fx: Option<&FxRates>,
) -> Option<CalcResult> {
    evaluate_with_options(query, rem_to_px, color_detection, fx, NumberFormat::Id)
}

pub fn evaluate_with_options(
    query: &str,
    rem_to_px: f64,
    color_detection: bool,
    fx: Option<&FxRates>,
    number_format: NumberFormat,
) -> Option<CalcResult> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return None;
    }

    if let Some(dev_res) = try_dev_utility(trimmed) {
        return Some(dev_res);
    }

    if color_detection {
        if let Some(color_res) = try_color_conversion(trimmed) {
            return Some(color_res);
        }
    }

    if let Some(time_res) = try_time_or_date_conversion(trimmed) {
        return Some(time_res);
    }

    if let Some(base_res) = try_base_conversion(trimmed, number_format) {
        return Some(base_res);
    }

    if let Some(unit_res) = try_unit_conversion(trimmed, rem_to_px, number_format) {
        return Some(unit_res);
    }

    if let Some(fx_res) = try_currency_conversion(trimmed, fx, number_format) {
        return Some(fx_res);
    }

    if let Some(pct_res) = try_natural_percentage(trimmed, number_format) {
        return Some(pct_res);
    }

    try_math_expression(trimmed, number_format)
}

fn is_valid_thousands(parts: &[&str]) -> bool {
    parts.len() >= 2
        && !parts[0].is_empty()
        && parts[0].len() <= 3
        && !parts[0].starts_with('0')
        && parts[1..].iter().all(|p| p.len() == 3)
}

fn parse_localized_number(raw: &str, fmt: NumberFormat) -> Option<f64> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let (sign, unsigned) = if let Some(rest) = trimmed.strip_prefix('-') {
        (-1.0, rest)
    } else if let Some(rest) = trimmed.strip_prefix('+') {
        (1.0, rest)
    } else {
        (1.0, trimmed)
    };
    if unsigned.is_empty()
        || !unsigned
            .chars()
            .all(|c| c.is_ascii_digit() || matches!(c, '.' | ',' | '_'))
    {
        return None;
    }
    let clean: String = unsigned.chars().filter(|&c| c != '_').collect();
    if !clean.chars().any(|c| c.is_ascii_digit()) {
        return None;
    }

    let dot_count = clean.chars().filter(|&c| c == '.').count();
    let comma_count = clean.chars().filter(|&c| c == ',').count();

    let canonical: String = match (dot_count, comma_count) {
        (0, 0) => clean,
        (d, c) if d > 0 && c > 0 => {
            let last_dot = clean.rfind('.')?;
            let last_comma = clean.rfind(',')?;
            if last_comma > last_dot {
                if c > 1 {
                    return None;
                }
                let (int_part, dec_part) = clean.split_once(',')?;
                if dec_part.is_empty() {
                    return None;
                }
                let groups: Vec<&str> = int_part.split('.').collect();
                if !is_valid_thousands(&groups) {
                    return None;
                }
                let int_clean: String = int_part.chars().filter(|&ch| ch != '.').collect();
                format!("{int_clean}.{dec_part}")
            } else {
                if d > 1 {
                    return None;
                }
                let (int_part, dec_part) = clean.split_once('.')?;
                if dec_part.is_empty() {
                    return None;
                }
                let groups: Vec<&str> = int_part.split(',').collect();
                if !is_valid_thousands(&groups) {
                    return None;
                }
                let int_clean: String = int_part.chars().filter(|&ch| ch != ',').collect();
                format!("{int_clean}.{dec_part}")
            }
        }
        (d, 0) if d > 1 => {
            let groups: Vec<&str> = clean.split('.').collect();
            if !is_valid_thousands(&groups) {
                return None;
            }
            clean.chars().filter(|&ch| ch != '.').collect()
        }
        (0, c) if c > 1 => {
            let groups: Vec<&str> = clean.split(',').collect();
            if !is_valid_thousands(&groups) {
                return None;
            }
            clean.chars().filter(|&ch| ch != ',').collect()
        }
        (1, 0) => {
            let (left, right) = clean.split_once('.')?;
            if right.is_empty() {
                return None;
            }
            if fmt == NumberFormat::Id && is_valid_thousands(&[left, right]) {
                format!("{left}{right}")
            } else {
                clean
            }
        }
        (0, 1) => {
            let (left, right) = clean.split_once(',')?;
            if right.is_empty() {
                return None;
            }
            if fmt == NumberFormat::Us && is_valid_thousands(&[left, right]) {
                format!("{left}{right}")
            } else {
                format!("{left}.{right}")
            }
        }
        _ => return None,
    };

    let val: f64 = canonical.parse().ok()?;
    let signed = val * sign;
    if signed.is_finite() {
        Some(signed)
    } else {
        None
    }
}

fn parse_magnitude_suffix(suffix: &str) -> Option<f64> {
    match suffix.trim().to_ascii_lowercase().as_str() {
        "k" | "rb" | "ribu" => Some(1_000.0),
        "jt" | "juta" | "m" => Some(1_000_000.0),
        "b" | "miliar" | "milyar" => Some(1_000_000_000.0),
        _ => None,
    }
}

fn parse_number_with_suffix(raw: &str, fmt: NumberFormat) -> Option<f64> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Some((alpha_idx, _)) = trimmed.char_indices().find(|&(_, c)| c.is_ascii_alphabetic()) {
        let num_part = trimmed[..alpha_idx].trim();
        let suffix_part = trimmed[alpha_idx..].trim();
        if num_part.is_empty() || !suffix_part.chars().all(|c| c.is_ascii_alphabetic()) {
            return None;
        }
        let mult = parse_magnitude_suffix(suffix_part)?;
        let val = parse_localized_number(num_part, fmt)?;
        let scaled = val * mult;
        if scaled.is_finite() {
            Some(scaled)
        } else {
            None
        }
    } else {
        parse_localized_number(trimmed, fmt)
    }
}

pub fn is_hex_color(s: &str) -> bool {
    parse_hex_color(s).is_some()
}

fn parse_hex_color(s: &str) -> Option<(u8, u8, u8)> {
    let hex = s.strip_prefix('#')?;
    if hex.len() == 3 && hex.chars().all(|c| c.is_ascii_hexdigit()) {
        let r = u8::from_str_radix(&hex[0..1].repeat(2), 16).ok()?;
        let g = u8::from_str_radix(&hex[1..2].repeat(2), 16).ok()?;
        let b = u8::from_str_radix(&hex[2..3].repeat(2), 16).ok()?;
        return Some((r, g, b));
    }
    if hex.len() == 6 && hex.chars().all(|c| c.is_ascii_hexdigit()) {
        let r = u8::from_str_radix(&hex[0..2], 16).ok()?;
        let g = u8::from_str_radix(&hex[2..4], 16).ok()?;
        let b = u8::from_str_radix(&hex[4..6], 16).ok()?;
        return Some((r, g, b));
    }
    None
}

fn rgb_to_hsl(r: u8, g: u8, b: u8) -> (u16, u8, u8) {
    let rf = r as f64 / 255.0;
    let gf = g as f64 / 255.0;
    let bf = b as f64 / 255.0;
    let max = rf.max(gf).max(bf);
    let min = rf.min(gf).min(bf);
    let l = (max + min) / 2.0;
    let d = max - min;

    if d.abs() < 1e-9 {
        return (0, 0, (l * 100.0).round() as u8);
    }

    let s = if l > 0.5 {
        d / (2.0 - max - min)
    } else {
        d / (max + min)
    };

    let mut h = if (max - rf).abs() < 1e-9 {
        (gf - bf) / d + if gf < bf { 6.0 } else { 0.0 }
    } else if (max - gf).abs() < 1e-9 {
        (bf - rf) / d + 2.0
    } else {
        (rf - gf) / d + 4.0
    };
    h /= 6.0;

    (
        (h * 360.0).round() as u16 % 360,
        (s * 100.0).round() as u8,
        (l * 100.0).round() as u8,
    )
}

fn hsl_to_rgb(h: f64, s_pct: f64, l_pct: f64) -> (u8, u8, u8) {
    let h = (h % 360.0 + 360.0) % 360.0 / 360.0;
    let s = (s_pct / 100.0).clamp(0.0, 1.0);
    let l = (l_pct / 100.0).clamp(0.0, 1.0);
    if s == 0.0 {
        let v = (l * 255.0).round() as u8;
        return (v, v, v);
    }
    let q = if l < 0.5 { l * (1.0 + s) } else { l + s - l * s };
    let p = 2.0 * l - q;
    let hue_to_rgb = |t: f64| -> f64 {
        let mut t = t;
        if t < 0.0 { t += 1.0; }
        if t > 1.0 { t -= 1.0; }
        if t < 1.0 / 6.0 { return p + (q - p) * 6.0 * t; }
        if t < 1.0 / 2.0 { return q; }
        if t < 2.0 / 3.0 { return p + (q - p) * (2.0 / 3.0 - t) * 6.0; }
        p
    };
    (
        (hue_to_rgb(h + 1.0 / 3.0) * 255.0).round() as u8,
        (hue_to_rgb(h) * 255.0).round() as u8,
        (hue_to_rgb(h - 1.0 / 3.0) * 255.0).round() as u8,
    )
}

fn try_color_conversion(input: &str) -> Option<CalcResult> {
    if let Some((r, g, b)) = parse_hex_color(input) {
        let (h, s, l) = rgb_to_hsl(r, g, b);
        let rgb = format!("rgb({r}, {g}, {b})");
        let hsl = format!("hsl({h}, {s}%, {l}%)");
        return Some(CalcResult {
            input: input.to_uppercase(),
            result: rgb.clone(),
            secondary: Some(hsl),
            kind_label: "Color".to_string(),
            copy_value: rgb,
        });
    }

    let lower = input.to_lowercase();
    if let Some(inner) = lower.strip_prefix("rgb(").and_then(|s| s.strip_suffix(')')) {
        let parts: Vec<&str> = inner.split(',').map(str::trim).collect();
        if parts.len() == 3 {
            let r: u8 = parts[0].parse().ok()?;
            let g: u8 = parts[1].parse().ok()?;
            let b: u8 = parts[2].parse().ok()?;
            let hex = format!("#{r:02X}{g:02X}{b:02X}");
            let (h, s, l) = rgb_to_hsl(r, g, b);
            return Some(CalcResult {
                input: input.to_string(),
                result: hex.clone(),
                secondary: Some(format!("hsl({h}, {s}%, {l}%)")),
                kind_label: "Color".to_string(),
                copy_value: hex,
            });
        }
    }

    if let Some(inner) = lower.strip_prefix("hsl(").and_then(|s| s.strip_suffix(')')) {
        let parts: Vec<&str> = inner.split(',').map(|p| p.trim().trim_end_matches('%')).collect();
        if parts.len() == 3 {
            let h: f64 = parts[0].parse().ok()?;
            let s: f64 = parts[1].parse().ok()?;
            let l: f64 = parts[2].parse().ok()?;
            let (r, g, b) = hsl_to_rgb(h, s, l);
            let hex = format!("#{r:02X}{g:02X}{b:02X}");
            return Some(CalcResult {
                input: input.to_string(),
                result: hex.clone(),
                secondary: Some(format!("rgb({r}, {g}, {b})")),
                kind_label: "Color".to_string(),
                copy_value: hex,
            });
        }
    }

    None
}

fn resolve_timezone(token: &str) -> Option<(Tz, &'static str)> {
    let key = token.trim().to_lowercase();
    let mapped: Option<(Tz, &'static str)> = match key.as_str() {
        "utc" | "gmt" | "z" => Some((chrono_tz::UTC, "UTC")),
        "wib" | "jakarta" => Some((chrono_tz::Asia::Jakarta, "WIB")),
        "wita" | "makassar" | "bali" => Some((chrono_tz::Asia::Makassar, "WITA")),
        "wit" | "jayapura" => Some((chrono_tz::Asia::Jayapura, "WIT")),
        "sg" | "sgt" | "singapore" => Some((chrono_tz::Asia::Singapore, "SGT")),
        "jst" | "tokyo" | "japan" => Some((chrono_tz::Asia::Tokyo, "JST")),
        "kst" | "seoul" | "korea" => Some((chrono_tz::Asia::Seoul, "KST")),
        "london" | "uk" | "bst" => Some((chrono_tz::Europe::London, "London")),
        "berlin" | "paris" | "cet" => Some((chrono_tz::Europe::Berlin, "CET")),
        "ny" | "nyc" | "new york" | "est" | "edt" => Some((chrono_tz::America::New_York, "New York")),
        "sf" | "la" | "pst" | "pdt" | "los angeles" => Some((chrono_tz::America::Los_Angeles, "Los Angeles")),
        "sydney" | "aest" => Some((chrono_tz::Australia::Sydney, "Sydney")),
        _ => None,
    };
    if mapped.is_some() {
        return mapped;
    }
    if let Ok(tz) = token.trim().parse::<Tz>() {
        return Some((tz, "Local"));
    }
    None
}

fn try_time_or_date_conversion(input: &str) -> Option<CalcResult> {
    let lower = input.to_lowercase();
    if let Some(target) = lower.strip_prefix("now in ") {
        let (tz, label) = resolve_timezone(target)?;
        let now = Utc::now().with_timezone(&tz);
        let formatted = now.format("%H:%M:%S · %a, %d %b %Y").to_string();
        return Some(CalcResult {
            input: format!("Current time in {label}"),
            result: formatted.clone(),
            secondary: Some(tz.name().to_string()),
            kind_label: "Time Zone".to_string(),
            copy_value: now.format("%H:%M").to_string(),
        });
    }

    if let Some(date_str) = lower.strip_prefix("days until ") {
        let target = NaiveDate::parse_from_str(date_str.trim(), "%Y-%m-%d").ok()?;
        let today = Utc::now().date_naive();
        let diff = (target - today).num_days();
        let res = format!("{diff} days");
        return Some(CalcResult {
            input: format!("Days until {}", target.format("%Y-%m-%d")),
            result: res.clone(),
            secondary: Some(format!("Weekday: {}", target.weekday())),
            kind_label: "Date".to_string(),
            copy_value: diff.to_string(),
        });
    }

    // Pattern: "<HH:MM> <TZ1> to <TZ2>" or "<HH:MM> <TZ1> in <TZ2>"
    let sep = if lower.contains(" to ") {
        " to "
    } else if lower.contains(" in ") {
        " in "
    } else {
        return None;
    };
    let parts: Vec<&str> = lower.splitn(2, sep).collect();
    if parts.len() != 2 {
        return None;
    }
    let left_tokens: Vec<&str> = parts[0].split_whitespace().collect();
    if left_tokens.len() != 2 {
        return None;
    }
    let time = NaiveTime::parse_from_str(left_tokens[0], "%H:%M").ok()?;
    let (src_tz, src_label) = resolve_timezone(left_tokens[1])?;
    let (dst_tz, dst_label) = resolve_timezone(parts[1])?;

    let today_src = Utc::now().with_timezone(&src_tz).date_naive();
    let naive_dt = today_src.and_time(time);
    let src_dt: DateTime<Tz> = src_tz.from_local_datetime(&naive_dt).single()?;
    let dst_dt = src_dt.with_timezone(&dst_tz);
    let out = dst_dt.format("%H:%M (%d %b)").to_string();
    Some(CalcResult {
        input: format!("{} {src_label} → {dst_label}", time.format("%H:%M")),
        result: out.clone(),
        secondary: Some(dst_tz.name().to_string()),
        kind_label: "Time Conversion".to_string(),
        copy_value: dst_dt.format("%H:%M").to_string(),
    })
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum UnitGroup {
    Length(f64),   // factor to meters
    Mass(f64),     // factor to grams
    Data(f64),     // factor to bytes
    Duration(f64), // factor to seconds
    Area(f64),     // factor to m^2
    Volume(f64),   // factor to liters
    Speed(f64),    // factor to m/s
    Temp(TempUnit),
    CssRem,
    CssPx,
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum TempUnit {
    C,
    F,
    K,
}

fn parse_unit(u: &str) -> Option<(UnitGroup, &'static str)> {
    match u.trim().to_lowercase().as_str() {
        "mm" | "millimeter" | "millimeters" => Some((UnitGroup::Length(0.001), "mm")),
        "cm" | "centimeter" | "centimeters" => Some((UnitGroup::Length(0.01), "cm")),
        "m" | "meter" | "meters" => Some((UnitGroup::Length(1.0), "m")),
        "km" | "kilometer" | "kilometers" => Some((UnitGroup::Length(1000.0), "km")),
        "in" | "inch" | "inches" => Some((UnitGroup::Length(0.0254), "in")),
        "ft" | "foot" | "feet" => Some((UnitGroup::Length(0.3048), "ft")),
        "yd" | "yard" | "yards" => Some((UnitGroup::Length(0.9144), "yd")),
        "mi" | "mile" | "miles" => Some((UnitGroup::Length(1609.344), "mi")),

        "mg" => Some((UnitGroup::Mass(0.001), "mg")),
        "g" | "gram" | "grams" => Some((UnitGroup::Mass(1.0), "g")),
        "kg" | "kilogram" | "kilograms" => Some((UnitGroup::Mass(1000.0), "kg")),
        "lb" | "lbs" | "pound" | "pounds" => Some((UnitGroup::Mass(453.59237), "lb")),
        "oz" | "ounce" | "ounces" => Some((UnitGroup::Mass(28.349523125), "oz")),

        "b" | "byte" | "bytes" => Some((UnitGroup::Data(1.0), "B")),
        "kb" => Some((UnitGroup::Data(1_000.0), "KB")),
        "mb" => Some((UnitGroup::Data(1_000_000.0), "MB")),
        "gb" => Some((UnitGroup::Data(1_000_000_000.0), "GB")),
        "tb" => Some((UnitGroup::Data(1_000_000_000_000.0), "TB")),
        "kib" => Some((UnitGroup::Data(1024.0), "KiB")),
        "mib" => Some((UnitGroup::Data(1024.0 * 1024.0), "MiB")),
        "gib" => Some((UnitGroup::Data(1024.0 * 1024.0 * 1024.0), "GiB")),
        "tib" => Some((UnitGroup::Data(1024.0 * 1024.0 * 1024.0 * 1024.0), "TiB")),

        "ms" => Some((UnitGroup::Duration(0.001), "ms")),
        "s" | "sec" | "secs" | "second" | "seconds" => Some((UnitGroup::Duration(1.0), "s")),
        "min" | "mins" | "minute" | "minutes" => Some((UnitGroup::Duration(60.0), "min")),
        "h" | "hr" | "hrs" | "hour" | "hours" => Some((UnitGroup::Duration(3600.0), "h")),
        "d" | "day" | "days" => Some((UnitGroup::Duration(86400.0), "d")),
        "wk" | "week" | "weeks" => Some((UnitGroup::Duration(604800.0), "wk")),

        "mm2" => Some((UnitGroup::Area(0.000_001), "mm²")),
        "cm2" => Some((UnitGroup::Area(0.0001), "cm²")),
        "m2" | "sqm" => Some((UnitGroup::Area(1.0), "m²")),
        "km2" => Some((UnitGroup::Area(1_000_000.0), "km²")),
        "ha" | "hectare" | "hectares" => Some((UnitGroup::Area(10_000.0), "ha")),
        "sqft" | "ft2" => Some((UnitGroup::Area(0.092_903_04), "ft²")),
        "acre" | "acres" => Some((UnitGroup::Area(4_046.856_422_4), "acre")),

        "ml" | "milliliter" | "milliliters" => Some((UnitGroup::Volume(0.001), "mL")),
        "l" | "liter" | "liters" => Some((UnitGroup::Volume(1.0), "L")),
        "gal" | "gallon" | "gallons" => Some((UnitGroup::Volume(3.785_411_784), "gal")),
        "cup" | "cups" => Some((UnitGroup::Volume(0.236_588_236_5), "cup")),
        "floz" => Some((UnitGroup::Volume(0.029_573_529_562_5), "fl oz")),

        "m/s" | "mps" => Some((UnitGroup::Speed(1.0), "m/s")),
        "km/h" | "kmh" | "kph" => Some((UnitGroup::Speed(1000.0 / 3600.0), "km/h")),
        "mph" => Some((UnitGroup::Speed(1609.344 / 3600.0), "mph")),
        "kn" | "knot" | "knots" => Some((UnitGroup::Speed(1852.0 / 3600.0), "kn")),

        "c" | "celsius" => Some((UnitGroup::Temp(TempUnit::C), "°C")),
        "f" | "fahrenheit" => Some((UnitGroup::Temp(TempUnit::F), "°F")),
        "k" | "kelvin" => Some((UnitGroup::Temp(TempUnit::K), "K")),

        "rem" => Some((UnitGroup::CssRem, "rem")),
        "px" => Some((UnitGroup::CssPx, "px")),
        _ => None,
    }
}

fn split_value_and_unit(s: &str, fmt: NumberFormat) -> Option<(f64, &str)> {
    let s = s.trim();
    let idx = s.find(|c: char| !c.is_ascii_digit() && !matches!(c, '.' | ',' | '_' | '-' | '+'))?;
    if idx == 0 {
        return None;
    }
    let val = parse_localized_number(&s[..idx], fmt)?;
    let unit = s[idx..].trim();
    if unit.is_empty() {
        return None;
    }
    Some((val, unit))
}

fn try_base_conversion(input: &str, fmt: NumberFormat) -> Option<CalcResult> {
    let trimmed = input.trim();
    let lower = trimmed.to_lowercase();

    let parse_prefixed_int = |s: &str| -> Option<(u64, &'static str)> {
        let s = s.trim();
        let low = s.to_lowercase();
        if let Some(hex) = low.strip_prefix("0x") {
            let clean: String = hex.chars().filter(|&c| c != '_').collect();
            if !clean.is_empty() && clean.chars().all(|c| c.is_ascii_hexdigit()) {
                return u64::from_str_radix(&clean, 16).ok().map(|v| (v, "Hex"));
            }
            return None;
        }
        if let Some(bin) = low.strip_prefix("0b") {
            let clean: String = bin.chars().filter(|&c| c != '_').collect();
            if clean.len() >= 2 && clean.chars().all(|c| c == '0' || c == '1') {
                return u64::from_str_radix(&clean, 2).ok().map(|v| (v, "Binary"));
            }
            return None;
        }
        if let Some(oct) = low.strip_prefix("0o") {
            let clean: String = oct.chars().filter(|&c| c != '_').collect();
            if !clean.is_empty() && clean.chars().all(|c| matches!(c, '0'..='7')) {
                return u64::from_str_radix(&clean, 8).ok().map(|v| (v, "Octal"));
            }
            return None;
        }
        None
    };

    if let Some((sep_idx, sep_len)) = lower
        .find(" to ")
        .map(|idx| (idx, 4))
        .or_else(|| lower.find(" in ").map(|idx| (idx, 4)))
    {
        let left = trimmed[..sep_idx].trim();
        let right = lower[sep_idx + sep_len..].trim();
        let target_base = match right {
            "hex" | "hexadecimal" => Some("hex"),
            "bin" | "binary" => Some("bin"),
            "oct" | "octal" => Some("oct"),
            "dec" | "decimal" => Some("dec"),
            _ => None,
        }?;

        let (num, src_label) = if let Some((v, kind)) = parse_prefixed_int(left) {
            let pretty_src = match kind {
                "Hex" => format!("0x{v:X}"),
                "Binary" => format!("0b{v:b}"),
                "Octal" => format!("0o{v:o}"),
                _ => v.to_string(),
            };
            (v, pretty_src)
        } else {
            let fval = parse_localized_number(left, fmt)?;
            if fval < 0.0 || (fval - fval.round()).abs() > 1e-9 || fval > 9_007_199_254_740_991.0 {
                return None;
            }
            let u = fval.round() as u64;
            (u, format_number_display(u as f64, fmt))
        };

        let (result, copy_value, secondary) = match target_base {
            "hex" => {
                let hex = format!("0x{num:X}");
                let dec = format_number_display(num as f64, fmt);
                (hex.clone(), hex, Some(format!("Dec {dec} · Bin {num:b}")))
            }
            "bin" => {
                let bin = format!("0b{num:b}");
                (bin.clone(), bin, Some(format!("Hex 0x{num:X}")))
            }
            "oct" => {
                let oct = format!("0o{num:o}");
                (oct.clone(), oct, Some(format!("Hex 0x{num:X}")))
            }
            "dec" => {
                let dec = format_number_display(num as f64, fmt);
                (dec, num.to_string(), Some(format!("Hex 0x{num:X} · Bin {num:b}")))
            }
            _ => unreachable!(),
        };

        return Some(CalcResult {
            input: format!("{src_label} → {}", target_base.to_uppercase()),
            result,
            secondary,
            kind_label: "Base Conversion".to_string(),
            copy_value,
        });
    }

    if let Some((num, kind)) = parse_prefixed_int(trimmed) {
        let dec_display = format_number_display(num as f64, fmt);
        let secondary = match kind {
            "Hex" => Some(format!("Hexadecimal · Bin {num:b}")),
            "Binary" => Some(format!("Binary · Hex 0x{num:X}")),
            "Octal" => Some(format!("Octal · Hex 0x{num:X}")),
            _ => None,
        };
        return Some(CalcResult {
            input: trimmed.to_string(),
            result: dec_display,
            secondary,
            kind_label: "Base Conversion".to_string(),
            copy_value: num.to_string(),
        });
    }

    None
}

fn try_unit_conversion(input: &str, rem_to_px: f64, fmt: NumberFormat) -> Option<CalcResult> {
    let lower = input.to_lowercase();
    let sep = if lower.contains(" to ") {
        " to "
    } else if lower.contains(" in ") {
        " in "
    } else {
        return None;
    };
    let parts: Vec<&str> = lower.splitn(2, sep).collect();
    if parts.len() != 2 {
        return None;
    }
    let (val, src_u_raw) = split_value_and_unit(parts[0], fmt)?;
    let (src_u, src_label) = parse_unit(src_u_raw)?;
    let (dst_u, dst_label) = parse_unit(parts[1])?;

    let converted = match (src_u, dst_u) {
        (UnitGroup::Length(a), UnitGroup::Length(b))
        | (UnitGroup::Mass(a), UnitGroup::Mass(b))
        | (UnitGroup::Data(a), UnitGroup::Data(b))
        | (UnitGroup::Duration(a), UnitGroup::Duration(b))
        | (UnitGroup::Area(a), UnitGroup::Area(b))
        | (UnitGroup::Volume(a), UnitGroup::Volume(b))
        | (UnitGroup::Speed(a), UnitGroup::Speed(b)) => val * a / b,
        (UnitGroup::Temp(a), UnitGroup::Temp(b)) => {
            let celsius = match a {
                TempUnit::C => val,
                TempUnit::F => (val - 32.0) * 5.0 / 9.0,
                TempUnit::K => val - 273.15,
            };
            match b {
                TempUnit::C => celsius,
                TempUnit::F => celsius * 9.0 / 5.0 + 32.0,
                TempUnit::K => celsius + 273.15,
            }
        }
        (UnitGroup::CssRem, UnitGroup::CssPx) => val * rem_to_px,
        (UnitGroup::CssPx, UnitGroup::CssRem) => val / rem_to_px,
        _ => return None,
    };

    let display_num = format_number_display(converted, fmt);
    let raw_num = format_number_raw(converted);
    let formatted = format!("{display_num} {dst_label}");
    Some(CalcResult {
        input: format!("{} {src_label}", format_number_display(val, fmt)),
        result: formatted,
        secondary: None,
        kind_label: "Unit Conversion".to_string(),
        copy_value: raw_num,
    })
}

fn default_rate_per_usd(code: &str) -> Option<f64> {
    match code {
        "USD" => Some(1.0),
        "EUR" => Some(0.8682),
        "IDR" => Some(15850.0),
        "SGD" => Some(1.34),
        "JPY" => Some(154.5),
        "GBP" => Some(0.785),
        "AUD" => Some(1.53),
        "MYR" => Some(4.45),
        "CNY" => Some(7.24),
        "KRW" => Some(1400.0),
        _ => None,
    }
}

fn lookup_fx_rate(code: &str, fx: Option<&FxRates>) -> Option<(f64, bool)> {
    if let Some(fx_data) = fx {
        if let Some(&rate) = fx_data.rates.get(code) {
            if rate.is_finite() && rate > 0.0 {
                return Some((rate, true));
            }
        }
        if code == "USD" && !fx_data.rates.is_empty() {
            return Some((1.0, true));
        }
    }
    default_rate_per_usd(code).map(|r| (r, false))
}

fn split_amount_and_currency(s: &str, fmt: NumberFormat) -> Option<(f64, String)> {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        return None;
    }

    const PREFIX_CURRENCIES: &[(&str, &str)] = &[
        ("us$", "USD"),
        ("s$", "SGD"),
        ("a$", "AUD"),
        ("rp", "IDR"),
        ("rm", "MYR"),
        ("$", "USD"),
        ("€", "EUR"),
        ("£", "GBP"),
        ("¥", "JPY"),
        ("₩", "KRW"),
    ];

    let lower = trimmed.to_lowercase();
    for &(prefix, code) in PREFIX_CURRENCIES {
        if lower.starts_with(prefix) {
            let rest = trimmed[prefix.len()..].trim();
            if let Some(val) = parse_number_with_suffix(rest, fmt) {
                if val.is_finite() {
                    return Some((val, code.to_string()));
                }
            }
        }
    }

    if trimmed.len() >= 4 {
        let split_at = trimmed.len() - 3;
        if trimmed.is_char_boundary(split_at) {
            let code = &trimmed[split_at..];
            let num_part = trimmed[..split_at].trim();
            if code.chars().all(|c| c.is_ascii_alphabetic()) && !num_part.is_empty() {
                let last_ok = num_part
                    .chars()
                    .last()
                    .map(|c| c.is_ascii_digit() || c.is_ascii_alphabetic())
                    .unwrap_or(false);
                if last_ok {
                    if let Some(val) = parse_number_with_suffix(num_part, fmt) {
                        if val.is_finite() {
                            return Some((val, code.to_uppercase()));
                        }
                    }
                }
            }
        }
    }

    None
}

fn format_grouped_digits(digits: &str, sep: char) -> String {
    let mut out = String::with_capacity(digits.len() + digits.len() / 3);
    for (i, ch) in digits.chars().rev().enumerate() {
        if i > 0 && i % 3 == 0 {
            out.push(sep);
        }
        out.push(ch);
    }
    out.chars().rev().collect()
}

fn format_currency_amount(val: f64, code: &str) -> (String, String) {
    let sign = if val < 0.0 { "-" } else { "" };
    let abs = val.abs();
    if matches!(code, "IDR" | "JPY" | "KRW") {
        let rounded = abs.round() as u64;
        let raw = rounded.to_string();
        let copy_value = format!("{sign}{raw}");
        let display = match code {
            "IDR" => format!("{sign}Rp {}", format_grouped_digits(&raw, '.')),
            "JPY" => format!("{sign}¥{}", format_grouped_digits(&raw, ',')),
            "KRW" => format!("{sign}₩{}", format_grouped_digits(&raw, ',')),
            _ => unreachable!(),
        };
        return (display, copy_value);
    }

    let fixed = format!("{abs:.2}");
    let (int_part, dec_part) = fixed.split_once('.').unwrap_or((&fixed, "00"));
    let copy_value = format!("{sign}{fixed}");
    let grouped_int = format_grouped_digits(int_part, ',');
    let display = match code {
        "USD" => format!("{sign}${grouped_int}.{dec_part}"),
        "EUR" => format!("{sign}€{grouped_int}.{dec_part}"),
        "GBP" => format!("{sign}£{grouped_int}.{dec_part}"),
        "SGD" => format!("{sign}S${grouped_int}.{dec_part}"),
        "AUD" => format!("{sign}A${grouped_int}.{dec_part}"),
        "MYR" => format!("{sign}RM {grouped_int}.{dec_part}"),
        "CNY" => format!("{sign}¥{grouped_int}.{dec_part}"),
        _ => format!("{sign}{grouped_int}.{dec_part} {code}"),
    };
    (display, copy_value)
}

fn format_relative_age(updated_at: i64, now_ts: i64) -> String {
    let age = (now_ts - updated_at).max(0);
    if age < 60 {
        "Updated just now".to_string()
    } else if age < 3600 {
        format!("Updated about {}m ago", age / 60)
    } else if age < 86400 {
        format!("Updated about {}h ago", age / 3600)
    } else {
        format!("Updated about {}d ago", age / 86400)
    }
}

fn try_currency_conversion(
    input: &str,
    fx: Option<&FxRates>,
    fmt: NumberFormat,
) -> Option<CalcResult> {
    let lower = input.to_lowercase();
    let sep_idx = lower
        .find(" to ")
        .or_else(|| lower.find(" in "))?;
    let left_raw = &input.trim()[..sep_idx];
    let right_raw = &input.trim()[sep_idx + 4..];

    let (val, src_code) = split_amount_and_currency(left_raw, fmt)?;
    let dst_code = right_raw.trim().to_uppercase();
    if dst_code.len() != 3 || !dst_code.chars().all(|c| c.is_ascii_alphabetic()) {
        return None;
    }

    let (src_rate, src_live) = lookup_fx_rate(&src_code, fx)?;
    let (dst_rate, dst_live) = lookup_fx_rate(&dst_code, fx)?;
    let converted = val * (dst_rate / src_rate);
    if !converted.is_finite() {
        return None;
    }

    let (result, copy_value) = format_currency_amount(converted, &dst_code);
    let secondary = match (src_live && dst_live, fx.and_then(|f| f.updated_at)) {
        (true, Some(ts)) => Some(format_relative_age(ts, Utc::now().timestamp())),
        _ => Some("Offline default rates".to_string()),
    };

    Some(CalcResult {
        input: format!("{} {src_code} → {dst_code}", format_number_display(val, fmt)),
        result,
        secondary,
        kind_label: "Currency".to_string(),
        copy_value,
    })
}

fn try_natural_percentage(input: &str, fmt: NumberFormat) -> Option<CalcResult> {
    let lower = input.to_lowercase();
    if let Some((left, right)) = lower.split_once("% of ") {
        let pct = parse_number_with_suffix(left, fmt)?;
        let base = parse_number_with_suffix(right, fmt)?;
        let out = (pct / 100.0) * base;
        let display = format_number_display(out, fmt);
        let raw = format_number_raw(out);
        return Some(CalcResult {
            input: format!(
                "{}% of {}",
                format_number_display(pct, fmt),
                format_number_display(base, fmt)
            ),
            result: display,
            secondary: None,
            kind_label: "Percentage".to_string(),
            copy_value: raw,
        });
    }

    if let Some(stripped) = lower.strip_suffix('%') {
        for op in ['+', '-'] {
            if let Some((left, right)) = stripped.rsplit_once(op) {
                let base = parse_number_with_suffix(left, fmt)?;
                let pct = parse_number_with_suffix(right, fmt)?;
                let delta = base * (pct / 100.0);
                let out = if op == '+' { base + delta } else { base - delta };
                let display = format_number_display(out, fmt);
                let raw = format_number_raw(out);
                return Some(CalcResult {
                    input: format!(
                        "{} {op} {}%",
                        format_number_display(base, fmt),
                        format_number_display(pct, fmt)
                    ),
                    result: display,
                    secondary: Some(format!("Delta: {}", format_number_display(delta, fmt))),
                    kind_label: "Percentage".to_string(),
                    copy_value: raw,
                });
            }
        }
    }

    None
}

#[derive(Debug, Clone, PartialEq)]
enum Token {
    Num(f64),
    Ident(String),
    Op(char),
    Bang,
    LParen,
    RParen,
}

fn should_insert_implicit_mul(prev: Option<&Token>, next: &Token) -> bool {
    let prev_ok = matches!(prev, Some(Token::Num(_) | Token::RParen | Token::Bang));
    let next_ok = match next {
        Token::LParen | Token::Ident(_) => true,
        Token::Num(_) => matches!(prev, Some(Token::RParen | Token::Bang)),
        _ => false,
    };
    prev_ok && next_ok
}

fn tokenize_math(input: &str, fmt: NumberFormat) -> Option<(Vec<Token>, bool)> {
    let chars: Vec<char> = input.chars().collect();
    let mut tokens: Vec<Token> = Vec::new();
    let mut i = 0;
    let mut has_operator_or_func = false;

    while i < chars.len() {
        let c = chars[i];
        if c.is_whitespace() {
            i += 1;
            continue;
        }
        if c.is_ascii_digit() || c == '.' || c == ',' {
            let start = i;
            i += 1;
            while i < chars.len()
                && (chars[i].is_ascii_digit() || matches!(chars[i], '.' | ',' | '_'))
            {
                i += 1;
            }
            let num_str: String = chars[start..i].iter().collect();
            let mut val = parse_localized_number(&num_str, fmt)?;

            // Check optional magnitude suffix (k, rb, jt, m, b, ...) when directly attached
            if i < chars.len() && chars[i].is_ascii_alphabetic() {
                let alpha_start = i;
                let mut alpha_end = i;
                while alpha_end < chars.len() && chars[alpha_end].is_ascii_alphabetic() {
                    alpha_end += 1;
                }
                let alpha: String = chars[alpha_start..alpha_end].iter().collect();
                if let Some(mult) = parse_magnitude_suffix(&alpha) {
                    val *= mult;
                    if !val.is_finite() {
                        return None;
                    }
                    i = alpha_end;
                }
            }

            let tok = Token::Num(val);
            if should_insert_implicit_mul(tokens.last(), &tok) {
                has_operator_or_func = true;
                tokens.push(Token::Op('*'));
            }
            tokens.push(tok);
            continue;
        }
        if c.is_ascii_alphabetic() {
            let start = i;
            while i < chars.len() && chars[i].is_ascii_alphanumeric() {
                i += 1;
            }
            let ident: String = chars[start..i].iter().collect::<String>().to_lowercase();
            if ident == "x" && matches!(tokens.last(), Some(Token::Num(_) | Token::RParen | Token::Bang)) {
                has_operator_or_func = true;
                tokens.push(Token::Op('*'));
                continue;
            }
            match ident.as_str() {
                "pi" | "e" => {
                    let val = if ident == "pi" {
                        std::f64::consts::PI
                    } else {
                        std::f64::consts::E
                    };
                    let tok = Token::Num(val);
                    if should_insert_implicit_mul(tokens.last(), &tok)
                        || matches!(tokens.last(), Some(Token::Num(_)))
                    {
                        has_operator_or_func = true;
                        tokens.push(Token::Op('*'));
                    }
                    tokens.push(tok);
                }
                "sqrt" | "cbrt" | "abs" | "round" | "floor" | "ceil" | "sin" | "cos" | "tan"
                | "log" | "log2" | "ln" | "exp" => {
                    let tok = Token::Ident(ident);
                    if should_insert_implicit_mul(tokens.last(), &tok) {
                        tokens.push(Token::Op('*'));
                    }
                    has_operator_or_func = true;
                    tokens.push(tok);
                }
                _ => return None,
            }
            continue;
        }
        match c {
            '+' | '-' | '*' | '/' | '^' | '%' => {
                has_operator_or_func = true;
                tokens.push(Token::Op(c));
            }
            '−' => {
                has_operator_or_func = true;
                tokens.push(Token::Op('-'));
            }
            '×' => {
                has_operator_or_func = true;
                tokens.push(Token::Op('*'));
            }
            '÷' => {
                has_operator_or_func = true;
                tokens.push(Token::Op('/'));
            }
            '!' => {
                has_operator_or_func = true;
                tokens.push(Token::Bang);
            }
            '(' => {
                let tok = Token::LParen;
                if should_insert_implicit_mul(tokens.last(), &tok) {
                    has_operator_or_func = true;
                    tokens.push(Token::Op('*'));
                }
                tokens.push(tok);
            }
            ')' => tokens.push(Token::RParen),
            _ => return None,
        }
        i += 1;
    }

    Some((tokens, has_operator_or_func))
}

struct Parser {
    tokens: Vec<Token>,
    pos: usize,
}

impl Parser {
    fn peek(&self) -> Option<&Token> {
        self.tokens.get(self.pos)
    }

    fn next(&mut self) -> Option<Token> {
        let t = self.tokens.get(self.pos).cloned();
        if t.is_some() {
            self.pos += 1;
        }
        t
    }

    fn is_binary_modulo_at_current(&self) -> bool {
        matches!(self.peek(), Some(Token::Op('%')))
            && matches!(
                self.tokens.get(self.pos + 1),
                Some(Token::Num(_) | Token::LParen | Token::Ident(_))
            )
    }

    fn consume_postfix_pct(&mut self) -> bool {
        if matches!(self.peek(), Some(Token::Op('%'))) && !self.is_binary_modulo_at_current() {
            self.next();
            true
        } else {
            false
        }
    }

    fn parse_expr(&mut self) -> Option<f64> {
        let (mut lhs, mut lhs_is_pct) = self.parse_term_flagged()?;
        if lhs_is_pct {
            lhs /= 100.0;
        }
        while let Some(Token::Op(op @ ('+' | '-'))) = self.peek().cloned() {
            self.next();
            let (rhs, rhs_is_pct) = self.parse_term_flagged()?;
            let delta = if rhs_is_pct {
                if lhs_is_pct {
                    rhs / 100.0
                } else {
                    lhs * (rhs / 100.0)
                }
            } else {
                rhs
            };
            lhs = if op == '+' { lhs + delta } else { lhs - delta };
            if !rhs_is_pct {
                lhs_is_pct = false;
            }
        }
        Some(lhs)
    }

    fn parse_term_flagged(&mut self) -> Option<(f64, bool)> {
        let mut lhs = self.parse_power()?;
        let mut has_binary_op = false;
        let mut trailing_pct = false;
        loop {
            match self.peek().cloned() {
                Some(Token::Op('%')) => {
                    if self.is_binary_modulo_at_current() {
                        self.next();
                        let mut rhs = self.parse_power()?;
                        if self.consume_postfix_pct() {
                            rhs /= 100.0;
                        }
                        if rhs == 0.0 {
                            return None;
                        }
                        lhs %= rhs;
                        has_binary_op = true;
                        trailing_pct = false;
                    } else {
                        self.next();
                        if !has_binary_op
                            && !matches!(self.peek(), Some(Token::Op('*' | '/' | '%')))
                        {
                            trailing_pct = true;
                            break;
                        } else {
                            lhs /= 100.0;
                            trailing_pct = false;
                        }
                    }
                }
                Some(Token::Op(op @ ('*' | '/'))) => {
                    self.next();
                    let mut rhs = self.parse_power()?;
                    if self.consume_postfix_pct() {
                        rhs /= 100.0;
                    }
                    lhs = match op {
                        '*' => lhs * rhs,
                        '/' => {
                            if rhs == 0.0 {
                                return None;
                            }
                            lhs / rhs
                        }
                        _ => unreachable!(),
                    };
                    has_binary_op = true;
                    trailing_pct = false;
                }
                _ => break,
            }
        }
        Some((lhs, trailing_pct))
    }

    fn parse_power(&mut self) -> Option<f64> {
        let base = self.parse_unary()?;
        if matches!(self.peek(), Some(Token::Op('^'))) {
            self.next();
            let exp = self.parse_power()?;
            return Some(base.powf(exp));
        }
        Some(base)
    }

    fn parse_unary(&mut self) -> Option<f64> {
        match self.peek().cloned() {
            Some(Token::Op('-')) => {
                self.next();
                Some(-self.parse_unary()?)
            }
            Some(Token::Op('+')) => {
                self.next();
                self.parse_unary()
            }
            _ => self.parse_postfix(),
        }
    }

    fn parse_postfix(&mut self) -> Option<f64> {
        let mut val = self.parse_primary()?;
        while matches!(self.peek(), Some(Token::Bang)) {
            self.next();
            if val < 0.0 || (val - val.round()).abs() > 1e-9 || val > 170.0 {
                return None;
            }
            let n = val.round() as u64;
            let mut fact = 1.0_f64;
            for k in 2..=n {
                fact *= k as f64;
            }
            if !fact.is_finite() {
                return None;
            }
            val = fact;
        }
        Some(val)
    }

    fn parse_primary(&mut self) -> Option<f64> {
        match self.next()? {
            Token::Num(n) => Some(n),
            Token::LParen => {
                let v = self.parse_expr()?;
                if !matches!(self.next(), Some(Token::RParen)) {
                    return None;
                }
                Some(v)
            }
            Token::Ident(name) => {
                if !matches!(self.next(), Some(Token::LParen)) {
                    return None;
                }
                let arg = self.parse_expr()?;
                if !matches!(self.next(), Some(Token::RParen)) {
                    return None;
                }
                match name.as_str() {
                    "sqrt" => if arg >= 0.0 { Some(arg.sqrt()) } else { None },
                    "cbrt" => Some(arg.cbrt()),
                    "abs" => Some(arg.abs()),
                    "round" => Some(arg.round()),
                    "floor" => Some(arg.floor()),
                    "ceil" => Some(arg.ceil()),
                    "sin" => Some(arg.sin()),
                    "cos" => Some(arg.cos()),
                    "tan" => Some(arg.tan()),
                    "log" => if arg > 0.0 { Some(arg.log10()) } else { None },
                    "log2" => if arg > 0.0 { Some(arg.log2()) } else { None },
                    "ln" => if arg > 0.0 { Some(arg.ln()) } else { None },
                    "exp" => Some(arg.exp()),
                    _ => None,
                }
            }
            _ => None,
        }
    }
}

fn try_math_expression(input: &str, fmt: NumberFormat) -> Option<CalcResult> {
    let (tokens, has_op) = tokenize_math(input, fmt)?;
    if !has_op || tokens.is_empty() {
        return None;
    }
    let mut parser = Parser { tokens, pos: 0 };
    let val = parser.parse_expr()?;
    if parser.pos != parser.tokens.len() || !val.is_finite() {
        return None;
    }
    let display = format_number_display(val, fmt);
    let raw = format_number_raw(val);
    Some(CalcResult {
        input: input.to_string(),
        result: display,
        secondary: None,
        kind_label: "Calculator".to_string(),
        copy_value: raw,
    })
}

pub fn format_number_raw(v: f64) -> String {
    let v = if v == 0.0 { 0.0 } else { v };
    if (v - v.round()).abs() < 1e-9 && v.abs() < 1e15 {
        return format!("{}", v.round() as i64);
    }
    if v != 0.0 && (v.abs() >= 1e15 || v.abs() < 1e-6) {
        let sci = format!("{v:.6e}");
        if let Some((mantissa, exp)) = sci.split_once('e') {
            let trimmed = mantissa.trim_end_matches('0').trim_end_matches('.');
            return format!("{trimmed}e{exp}");
        }
        return sci;
    }
    let s = format!("{v:.6}");
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

pub fn format_number_display(v: f64, fmt: NumberFormat) -> String {
    let v = if v == 0.0 { 0.0 } else { v };
    if v != 0.0 && (v.abs() >= 1e15 || v.abs() < 1e-6) {
        return format_number_raw(v);
    }
    let raw = format_number_raw(v);
    let (sign, unsigned) = if let Some(rest) = raw.strip_prefix('-') {
        ("-", rest)
    } else {
        ("", raw.as_str())
    };
    let (thou_sep, dec_sep) = match fmt {
        NumberFormat::Id => ('.', ','),
        NumberFormat::Us => (',', '.'),
    };
    if let Some((int_part, dec_part)) = unsigned.split_once('.') {
        let grouped = format_grouped_digits(int_part, thou_sep);
        format!("{sign}{grouped}{dec_sep}{dec_part}")
    } else {
        let grouped = format_grouped_digits(unsigned, thou_sep);
        format!("{sign}{grouped}")
    }
}

pub fn format_number(v: f64) -> String {
    format_number_raw(v)
}

struct CsPrngBytes {
    buf: [u8; 16],
    pos: usize,
}

impl CsPrngBytes {
    fn new() -> Self {
        Self {
            buf: *uuid::Uuid::new_v4().as_bytes(),
            pos: 0,
        }
    }

    fn next_u8(&mut self) -> u8 {
        if self.pos >= self.buf.len() {
            self.buf = *uuid::Uuid::new_v4().as_bytes();
            self.pos = 0;
        }
        let b = self.buf[self.pos];
        self.pos += 1;
        b
    }

    fn next_usize(&mut self, bound: usize) -> usize {
        if bound <= 1 {
            return 0;
        }
        // Rejection sampling to avoid modulo bias on small pool lengths.
        let limit = 256 - (256 % bound);
        loop {
            let v = self.next_u8() as usize;
            if v < limit {
                return v % bound;
            }
        }
    }
}

fn try_dev_utility(input: &str) -> Option<CalcResult> {
    if input.eq_ignore_ascii_case("uuid") {
        let id = uuid::Uuid::new_v4().to_string();
        return Some(CalcResult {
            input: input.to_string(),
            result: id.clone(),
            secondary: Some("Random UUID v4".to_string()),
            kind_label: "UUID v4".to_string(),
            copy_value: id,
        });
    }

    if let Some(pw_res) = try_password_utility(input) {
        return Some(pw_res);
    }

    if let Some(payload) = strip_prefix_ci_space(input, "b64") {
        let encoded = base64::engine::general_purpose::STANDARD.encode(payload.as_bytes());
        return Some(CalcResult {
            input: input.to_string(),
            result: encoded.clone(),
            secondary: Some(format!("{} bytes → {} chars", payload.len(), encoded.len())),
            kind_label: "Base64 Encode".to_string(),
            copy_value: encoded,
        });
    }

    if let Some(payload) = strip_prefix_ci_space(input, "b64d") {
        let token = payload.trim();
        if token.is_empty() {
            return None;
        }
        let decoded_bytes = base64::engine::general_purpose::STANDARD
            .decode(token)
            .or_else(|_| base64::engine::general_purpose::STANDARD_NO_PAD.decode(token))
            .or_else(|_| base64::engine::general_purpose::URL_SAFE.decode(token))
            .or_else(|_| base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(token))
            .ok()?;
        let decoded = String::from_utf8(decoded_bytes).ok()?;
        return Some(CalcResult {
            input: input.to_string(),
            result: decoded.clone(),
            secondary: Some(format!("{} bytes", decoded.len())),
            kind_label: "Base64 Decode".to_string(),
            copy_value: decoded,
        });
    }

    if let Some(payload) = strip_prefix_ci_space(input, "urlenc") {
        let encoded = percent_encode_str(payload);
        return Some(CalcResult {
            input: input.to_string(),
            result: encoded.clone(),
            secondary: Some(format!("{} → {} chars", payload.len(), encoded.len())),
            kind_label: "URL Encode".to_string(),
            copy_value: encoded,
        });
    }

    if let Some(payload) = strip_prefix_ci_space(input, "urldec") {
        let decoded = percent_decode_str(payload)?;
        return Some(CalcResult {
            input: input.to_string(),
            result: decoded.clone(),
            secondary: Some(format!("{} bytes", decoded.len())),
            kind_label: "URL Decode".to_string(),
            copy_value: decoded,
        });
    }

    if let Some(payload) = strip_prefix_ci_space(input, "sha256") {
        let digest = Sha256::digest(payload.as_bytes());
        let hex: String = digest.iter().map(|b| format!("{b:02x}")).collect();
        return Some(CalcResult {
            input: input.to_string(),
            result: hex.clone(),
            secondary: Some(format!("64 hex chars · {} bytes input", payload.len())),
            kind_label: "SHA-256".to_string(),
            copy_value: hex,
        });
    }

    None
}

fn strip_prefix_ci_space<'a>(input: &'a str, cmd: &str) -> Option<&'a str> {
    if input.len() <= cmd.len() {
        return None;
    }
    let (head, rest) = input.split_at(cmd.len());
    if !head.eq_ignore_ascii_case(cmd) {
        return None;
    }
    let after_space = rest.strip_prefix(' ').or_else(|| rest.strip_prefix('\t'))?;
    if after_space.is_empty() {
        return None;
    }
    Some(after_space)
}

fn try_password_utility(input: &str) -> Option<CalcResult> {
    let mut parts = input.split_whitespace();
    let head = parts.next()?;
    if !head.eq_ignore_ascii_case("pw") {
        return None;
    }

    let mut length: usize = 16;
    let mut has_len = false;
    let mut include_symbols = true;
    let mut has_sym_flag = false;

    for tok in parts {
        if tok.eq_ignore_ascii_case("nosym")
            || tok.eq_ignore_ascii_case("no-sym")
            || tok.eq_ignore_ascii_case("alnum")
        {
            if has_sym_flag {
                return None;
            }
            include_symbols = false;
            has_sym_flag = true;
        } else if let Ok(n) = tok.parse::<usize>() {
            if has_len {
                return None;
            }
            length = n.clamp(6, 64);
            has_len = true;
        } else {
            return None;
        }
    }

    const UPPER: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ";
    const LOWER: &[u8] = b"abcdefghijkmnopqrstuvwxyz";
    const DIGITS: &[u8] = b"23456789";
    const SYMBOLS: &[u8] = b"!@#$%^&*()-_=+[]{}?";

    let mut rng = CsPrngBytes::new();
    let mut chars: Vec<u8> = Vec::with_capacity(length);
    chars.push(UPPER[rng.next_usize(UPPER.len())]);
    chars.push(LOWER[rng.next_usize(LOWER.len())]);
    chars.push(DIGITS[rng.next_usize(DIGITS.len())]);
    if include_symbols {
        chars.push(SYMBOLS[rng.next_usize(SYMBOLS.len())]);
    }

    let mut pool = Vec::with_capacity(UPPER.len() + LOWER.len() + DIGITS.len() + SYMBOLS.len());
    pool.extend_from_slice(UPPER);
    pool.extend_from_slice(LOWER);
    pool.extend_from_slice(DIGITS);
    if include_symbols {
        pool.extend_from_slice(SYMBOLS);
    }

    while chars.len() < length {
        chars.push(pool[rng.next_usize(pool.len())]);
    }

    // Fisher-Yates shuffle
    for i in (1..chars.len()).rev() {
        let j = rng.next_usize(i + 1);
        chars.swap(i, j);
    }

    let password = String::from_utf8(chars).ok()?;
    let strength = if length < 10 {
        "Fair"
    } else if length < 14 {
        "Good"
    } else if length < 18 {
        "Strong"
    } else {
        "Very Strong"
    };
    let mode_note = if include_symbols { "" } else { " · no symbols" };

    Some(CalcResult {
        input: input.to_string(),
        result: password.clone(),
        secondary: Some(format!("{length} chars · {strength}{mode_note}")),
        kind_label: "Password".to_string(),
        copy_value: password,
    })
}

fn percent_encode_str(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for &b in input.as_bytes() {
        if matches!(
            b,
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~'
        ) {
            out.push(b as char);
        } else {
            out.push('%');
            out.push(char::from_digit((b >> 4) as u32, 16).unwrap().to_ascii_uppercase());
            out.push(char::from_digit((b & 0x0f) as u32, 16).unwrap().to_ascii_uppercase());
        }
    }
    out
}

fn percent_decode_str(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'%' => {
                if i + 2 >= bytes.len() {
                    return None;
                }
                let hi = (bytes[i + 1] as char).to_digit(16)?;
                let lo = (bytes[i + 2] as char).to_digit(16)?;
                out.push(((hi << 4) | lo) as u8);
                i += 3;
            }
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8(out).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evaluates_arithmetic_and_percentages() {
        assert_eq!(evaluate("2 + 3 * 4", 16.0, true).unwrap().result, "14");
        assert_eq!(evaluate("15% of 240", 16.0, true).unwrap().result, "36");
        assert_eq!(evaluate("200 + 10%", 16.0, true).unwrap().result, "220");
        assert_eq!(evaluate("sqrt(81) + 2^3", 16.0, true).unwrap().result, "17");
    }

    #[test]
    fn evaluates_unit_and_css_conversions() {
        let temp = evaluate("100 F in C", 16.0, true).unwrap();
        assert_eq!(temp.result, "37,777778 °C");
        assert_eq!(temp.copy_value, "37.777778");

        let css = evaluate("2 rem to px", 16.0, true).unwrap();
        assert_eq!(css.result, "32 px");
        assert_eq!(css.copy_value, "32");

        let data = evaluate("2.5 gb to mb", 16.0, true).unwrap();
        assert_eq!(data.result, "2.500 MB");
        assert_eq!(data.copy_value, "2500");

        let len_id = evaluate("1.500 m to km", 16.0, true).unwrap();
        assert_eq!(len_id.result, "1,5 km");
        assert_eq!(len_id.copy_value, "1.5");

        let speed = evaluate("100 km/h to mph", 16.0, true).unwrap();
        assert_eq!(speed.result, "62,137119 mph");

        let vol = evaluate("2 l to ml", 16.0, true).unwrap();
        assert_eq!(vol.result, "2.000 mL");
        assert_eq!(vol.copy_value, "2000");

        let area = evaluate("1 ha to m2", 16.0, true).unwrap();
        assert_eq!(area.result, "10.000 m²");
        assert_eq!(area.copy_value, "10000");
    }

    #[test]
    fn evaluates_localized_dot_thousands_and_decimals_in_id_and_us_modes() {
        // Default ID mode: dot-thousands
        let r1 = evaluate_with_options("69.000 * 5", 16.0, true, None, NumberFormat::Id).unwrap();
        assert_eq!(r1.result, "345.000");
        assert_eq!(r1.copy_value, "345000");

        // US mode treats single-dot 69.000 as decimal 69
        let r1_us = evaluate_with_options("69.000 * 5", 16.0, true, None, NumberFormat::Us).unwrap();
        assert_eq!(r1_us.result, "345");
        assert_eq!(r1_us.copy_value, "345");

        // Multi-dot thousands
        let r2 = evaluate("1.500.000 * 2", 16.0, true).unwrap();
        assert_eq!(r2.result, "3.000.000");
        assert_eq!(r2.copy_value, "3000000");

        // Mixed thousands dot + comma decimal
        let r3 = evaluate("1.500,50 * 2", 16.0, true).unwrap();
        assert_eq!(r3.result, "3.001");
        assert_eq!(r3.copy_value, "3001");

        // Comma decimal
        let r4 = evaluate("12,5 * 2", 16.0, true).unwrap();
        assert_eq!(r4.result, "25");

        // Hybrid decimals with dot remain safe
        assert_eq!(evaluate("2.5 * 4", 16.0, true).unwrap().result, "10");
        assert_eq!(evaluate("1.15 * 200", 16.0, true).unwrap().result, "230");

        let small_id = evaluate_with_options("0.005 * 100", 16.0, true, None, NumberFormat::Id).unwrap();
        assert_eq!(small_id.result, "0,5");
        assert_eq!(small_id.copy_value, "0.5");

        let small_us = evaluate_with_options("0.005 * 100", 16.0, true, None, NumberFormat::Us).unwrap();
        assert_eq!(small_us.result, "0.5");
        assert_eq!(small_us.copy_value, "0.5");

        // Reject invalid grouping such as version strings
        assert!(evaluate("1.2.3 + 1", 16.0, true).is_none());

        // Extreme tiny values preserve precision in scientific notation instead of rounding to 0
        let tiny = evaluate("1 / 10000000", 16.0, true).unwrap();
        assert_eq!(tiny.result, "1e-7");
        assert_eq!(tiny.copy_value, "1e-7");
    }

    #[test]
    fn evaluates_natural_math_shorthands_percentages_currency_and_bases() {
        assert_eq!(evaluate("69.000 x 5", 16.0, true).unwrap().result, "345.000");
        assert_eq!(evaluate("100 × 4", 16.0, true).unwrap().result, "400");
        assert_eq!(evaluate("500 ÷ 2", 16.0, true).unwrap().result, "250");
        assert_eq!(evaluate("69k * 5", 16.0, true).unwrap().result, "345.000");
        assert_eq!(evaluate("1,5jt * 2", 16.0, true).unwrap().result, "3.000.000");
        assert_eq!(evaluate("2(3+4)", 16.0, true).unwrap().result, "14");
        assert_eq!(evaluate("(2+3)(4+5)", 16.0, true).unwrap().result, "45");
        assert_eq!(evaluate("5!", 16.0, true).unwrap().result, "120");
        assert_eq!(evaluate("log2(8) + cbrt(27)", 16.0, true).unwrap().result, "6");

        // Relative percentages and modulo
        let tax = evaluate("69.000 * 5 + 11%", 16.0, true).unwrap();
        assert_eq!(tax.result, "382.950");
        assert_eq!(tax.copy_value, "382950");

        let disc = evaluate("(100.000 + 50.000) - 20%", 16.0, true).unwrap();
        assert_eq!(disc.result, "120.000");

        assert_eq!(evaluate("15% of 200.000", 16.0, true).unwrap().result, "30.000");
        assert_eq!(evaluate("200 * 15%", 16.0, true).unwrap().result, "30");
        assert_eq!(evaluate("10 % 3", 16.0, true).unwrap().result, "1");

        // Currency with dot-thousands and prefix symbols
        let idr_to_usd = evaluate("100.000 idr to usd", 16.0, true).unwrap();
        assert_eq!(idr_to_usd.result, "$6.31");
        assert_eq!(idr_to_usd.copy_value, "6.31");

        let rp_to_usd = evaluate("Rp 100.000 to usd", 16.0, true).unwrap();
        assert_eq!(rp_to_usd.result, "$6.31");

        let rp_jt = evaluate("Rp 1,5jt to usd", 16.0, true).unwrap();
        assert_eq!(rp_jt.copy_value, "94.64");

        let usd_to_idr = evaluate("$50 to idr", 16.0, true).unwrap();
        assert_eq!(usd_to_idr.result, "Rp 792.500");

        // Number base conversions
        let hex = evaluate("255 to hex", 16.0, true).unwrap();
        assert_eq!(hex.result, "0xFF");
        assert_eq!(hex.kind_label, "Base Conversion");

        let dec = evaluate("0xff to dec", 16.0, true).unwrap();
        assert_eq!(dec.result, "255");

        let bin = evaluate("42 to bin", 16.0, true).unwrap();
        assert_eq!(bin.result, "0b101010");

        let standalone_hex = evaluate("0x10", 16.0, true).unwrap();
        assert_eq!(standalone_hex.result, "16");
        assert_eq!(standalone_hex.copy_value, "16");
    }

    #[test]
    fn evaluates_colors_and_timezones() {
        let c = evaluate("#ff0000", 16.0, true).unwrap();
        assert_eq!(c.result, "rgb(255, 0, 0)");
        assert_eq!(c.secondary.as_deref(), Some("hsl(0, 100%, 50%)"));

        let t = evaluate("15:00 WIB to UTC", 16.0, true).unwrap();
        assert!(t.result.starts_with("08:00"));
    }

    #[test]
    fn ignores_ordinary_app_queries() {
        assert!(evaluate("notepad", 16.0, true).is_none());
        assert!(evaluate("7zip", 16.0, true).is_none());
        assert!(evaluate("2026", 16.0, true).is_none());
    }

    #[test]
    fn evaluates_currency_conversions_with_default_and_custom_rates() {
        let eur = evaluate("500 usd in eur", 16.0, true).unwrap();
        assert_eq!(eur.result, "€434.10");
        assert_eq!(eur.copy_value, "434.10");
        assert_eq!(eur.kind_label, "Currency");
        assert_eq!(eur.secondary.as_deref(), Some("Offline default rates"));

        let idr = evaluate("10 usd to idr", 16.0, true).unwrap();
        assert_eq!(idr.result, "Rp 158.500");
        assert_eq!(idr.copy_value, "158500");

        let mut custom_rates = HashMap::new();
        custom_rates.insert("USD".to_string(), 1.0);
        custom_rates.insert("EUR".to_string(), 0.9);
        custom_rates.insert("IDR".to_string(), 16000.0);
        let fx = FxRates {
            rates: custom_rates,
            updated_at: Some(Utc::now().timestamp() - 7200),
        };
        let live = evaluate_with_fx("100 eur to idr", 16.0, true, Some(&fx)).unwrap();
        // 100 EUR -> (16000 / 0.9) * 100 = 1,777,777.77... -> Rp 1.777.778
        assert_eq!(live.result, "Rp 1.777.778");
        assert_eq!(live.secondary.as_deref(), Some("Updated about 2h ago"));
    }

    #[test]
    fn evaluates_password_uuid_base64_url_and_sha256_utilities() {
        let pw_default = evaluate("pw", 16.0, true).unwrap();
        assert_eq!(pw_default.kind_label, "Password");
        assert_eq!(pw_default.result.len(), 16);
        assert!(pw_default
            .secondary
            .as_deref()
            .unwrap()
            .contains("16 chars · Strong"));

        let pw_custom = evaluate("pw 24 nosym", 16.0, true).unwrap();
        assert_eq!(pw_custom.result.len(), 24);
        assert!(pw_custom.result.chars().all(|c| c.is_ascii_alphanumeric()));
        assert!(pw_custom
            .secondary
            .as_deref()
            .unwrap()
            .contains("Very Strong · no symbols"));

        assert!(evaluate("pwd", 16.0, true).is_none());

        let uid = evaluate("uuid", 16.0, true).unwrap();
        assert_eq!(uid.kind_label, "UUID v4");
        assert_eq!(uid.result.len(), 36);
        assert!(uuid::Uuid::parse_str(&uid.result).is_ok());
        assert!(evaluate("uuidgen", 16.0, true).is_none());

        let b64e = evaluate("b64 hello world", 16.0, true).unwrap();
        assert_eq!(b64e.result, "aGVsbG8gd29ybGQ=");
        assert_eq!(b64e.kind_label, "Base64 Encode");

        let b64d = evaluate("b64d aGVsbG8gd29ybGQ=", 16.0, true).unwrap();
        assert_eq!(b64d.result, "hello world");
        assert_eq!(b64d.kind_label, "Base64 Decode");
        assert!(evaluate("b64d !!!", 16.0, true).is_none());

        let ue = evaluate("urlenc hello world & a=1", 16.0, true).unwrap();
        assert_eq!(ue.result, "hello%20world%20%26%20a%3D1");
        let ud = evaluate("urldec hello%20world%20%26%20a%3D1", 16.0, true).unwrap();
        assert_eq!(ud.result, "hello world & a=1");

        let hash = evaluate("sha256 hello", 16.0, true).unwrap();
        assert_eq!(hash.kind_label, "SHA-256");
        assert_eq!(
            hash.result,
            "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
        );
    }
}
