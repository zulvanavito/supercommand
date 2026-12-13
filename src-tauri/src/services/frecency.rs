use std::collections::HashMap;

use crate::db::FrecencyRecord;
use crate::models::{AppEntry, SearchResultItem};

const HALF_LIFE_SECS: f64 = 3.0 * 24.0 * 3600.0;

pub fn default_alias_for(item_id: &str) -> Option<&'static str> {
    match item_id {
        "builtin:clipboard-history" => Some("cb"),
        "builtin:quick-notes" => Some("qn"),
        "builtin:snippets" => Some("sn"),
        "builtin:tasks" => Some("tk"),
        "builtin:focus-timer" => Some("ft"),
        "builtin:color-picker" => Some("cp"),
        "builtin:search-files" => Some("ff"),
        "builtin:search-emoji" => Some("em"),
        "builtin:kill-app" => Some("kill"),
        "builtin:switch-window" => Some("sw"),
        "builtin:system-info" => Some("sys"),
        "builtin:settings" => Some("set"),
        "builtin:help" => Some("help"),
        "builtin:sys-toggle-mute" => Some("mute"),
        "builtin:sys-toggle-theme" => Some("dark"),
        "builtin:win-left" => Some("wl"),
        "builtin:win-right" => Some("wr"),
        "builtin:win-maximize" => Some("wm"),
        "builtin:win-center" => Some("wc"),
        _ => None,
    }
}

pub fn effective_alias(
    item_id: &str,
    custom_aliases: &HashMap<String, String>,
) -> Option<String> {
    if let Some(val) = custom_aliases.get(item_id) {
        return if val.is_empty() {
            None
        } else {
            Some(val.clone())
        };
    }
    if let Some(def) = default_alias_for(item_id) {
        if custom_aliases.values().any(|v| v == def) {
            return None;
        }
        return Some(def.to_string());
    }
    None
}

fn alias_score(query: &str, alias: Option<&str>) -> Option<f64> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return None;
    }
    let a = alias?;
    if a == q {
        Some(1400.0)
    } else if a.starts_with(&q) {
        Some(850.0 - (a.len() as f64 * 2.0))
    } else {
        None
    }
}

pub fn decayed_score(old_score: f64, last_used_at: i64, now_ts: i64) -> f64 {
    let elapsed = (now_ts - last_used_at).max(0) as f64;
    let factor = (-std::f64::consts::LN_2 * (elapsed / HALF_LIFE_SECS)).exp();
    old_score * factor
}

/// Deterministic fuzzy text matcher optimized for app & command launcher names.
pub fn fuzzy_score(query: &str, name: &str, keywords: &str) -> Option<f64> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return Some(1.0);
    }

    let name_l = name.to_lowercase();
    if name_l == q {
        return Some(1000.0);
    }
    if name_l.starts_with(&q) {
        return Some(700.0 - (name_l.len() as f64 * 0.5));
    }
    if let Some(pos) = name_l.find(&q) {
        let word_bonus = if pos == 0 || !name_l.as_bytes()[pos - 1].is_ascii_alphanumeric() {
            150.0
        } else {
            0.0
        };
        return Some(450.0 + word_bonus - (pos as f64 * 2.0));
    }

    // Subsequence match on name
    if let Some(seq_score) = subsequence_score(&q, &name_l) {
        return Some(seq_score);
    }

    // Fallback to keyword match
    let kw_l = keywords.to_lowercase();
    if kw_l.contains(&q) {
        return Some(180.0);
    }

    None
}

fn subsequence_score(query: &str, target: &str) -> Option<f64> {
    let q_chars: Vec<char> = query.chars().collect();
    if q_chars.is_empty() {
        return Some(0.0);
    }
    let mut qi = 0usize;
    let mut score = 200.0;
    let mut prev_match: Option<usize> = None;
    let mut prev_ch = ' ';

    for (ti, ch) in target.chars().enumerate() {
        if qi < q_chars.len() && ch == q_chars[qi] {
            if let Some(prev) = prev_match {
                if ti == prev + 1 {
                    score += 18.0; // contiguous bonus
                } else {
                    score -= ((ti - prev) as f64).min(10.0) * 1.5;
                }
            } else if ti == 0 {
                score += 25.0;
            }
            if !prev_ch.is_ascii_alphanumeric() {
                score += 22.0; // word boundary bonus
            }
            prev_match = Some(ti);
            qi += 1;
        }
        prev_ch = ch;
    }

    if qi == q_chars.len() {
        Some(score.max(10.0))
    } else {
        None
    }
}

pub fn rank_search_results(
    query: &str,
    apps: &[AppEntry],
    builtins: &[SearchResultItem],
    frecency_map: &HashMap<String, FrecencyRecord>,
    aliases: &HashMap<String, String>,
    now_ts: i64,
    limit: usize,
) -> Vec<SearchResultItem> {
    let mut results = Vec::new();
    let empty_q = query.trim().is_empty();

    for cmd in builtins {
        let eff_alias = effective_alias(&cmd.id, aliases);
        let fuzzy = fuzzy_score(query, &cmd.name, &cmd.subtitle);
        let alias_m = alias_score(query, eff_alias.as_deref());
        let matched = match (fuzzy, alias_m) {
            (Some(a), Some(b)) => Some(a.max(b)),
            (Some(a), None) => Some(a),
            (None, Some(b)) => Some(b),
            (None, None) => None,
        };
        if let Some(m) = matched {
            let (f_score, hits) = frecency_map
                .get(&cmd.id)
                .map(|r| (decayed_score(r.score, r.last_used_at, now_ts), r.hit_count))
                .unwrap_or((0.0, 0));
            let pin_bonus = if cmd.is_pinned { 250.0 } else { 0.0 };
            let total = if empty_q {
                120.0 + pin_bonus + f_score * 5.0
            } else {
                m + f_score * 3.0 + 30.0 + pin_bonus
            };
            let mut item = cmd.clone();
            item.frecency_score = f_score;
            item.match_score = total;
            item.hit_count = hits;
            item.alias = eff_alias;
            results.push(item);
        }
    }

    for app in apps {
        let eff_alias = effective_alias(&app.id, aliases);
        let fuzzy = fuzzy_score(query, &app.name, &app.keywords);
        let alias_m = alias_score(query, eff_alias.as_deref());
        let matched = match (fuzzy, alias_m) {
            (Some(a), Some(b)) => Some(a.max(b)),
            (Some(a), None) => Some(a),
            (None, Some(b)) => Some(b),
            (None, None) => None,
        };
        if let Some(m) = matched {
            let (f_score, hits) = frecency_map
                .get(&app.id)
                .map(|r| (decayed_score(r.score, r.last_used_at, now_ts), r.hit_count))
                .unwrap_or((0.0, 0));
            let pin_bonus = if app.is_pinned { 250.0 } else { 0.0 };
            let total = if empty_q {
                pin_bonus + f_score * 8.0
            } else {
                m + f_score * 4.0 + pin_bonus
            };
            results.push(SearchResultItem {
                id: app.id.clone(),
                kind: "app".to_string(),
                name: app.name.clone(),
                subtitle: "Application".to_string(),
                exec_path: app.exec_path.clone(),
                launch_target: app.launch_target.clone(),
                source_kind: app.source_kind.clone(),
                is_pinned: app.is_pinned,
                frecency_score: f_score,
                match_score: total,
                hit_count: hits,
                alias: eff_alias,
            });
        }
    }

    results.sort_by(|a, b| {
        b.match_score
            .partial_cmp(&a.match_score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    results.truncate(limit);
    results
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_app(id: &str, name: &str) -> AppEntry {
        AppEntry {
            id: id.to_string(),
            name: name.to_string(),
            exec_path: format!("C:\\Apps\\{name}.exe"),
            launch_target: format!("C:\\Apps\\{name}.exe"),
            launch_args: None,
            working_dir: None,
            source_kind: "start_menu_lnk".to_string(),
            keywords: String::new(),
            is_pinned: false,
            updated_at: 1000,
        }
    }

    #[test]
    fn frecency_boosts_frequently_used_app_above_unused_prefix_tie() {
        let apps = vec![mk_app("a1", "Alpha Pad"), mk_app("a2", "Alpha Editor")];
        let mut fmap = HashMap::new();
        fmap.insert(
            "a2".to_string(),
            FrecencyRecord {
                item_id: "a2".to_string(),
                item_kind: "app".to_string(),
                hit_count: 5,
                score: 50.0,
                last_used_at: 2000,
            },
        );
        let ranked = rank_search_results("alpha", &apps, &[], &fmap, &HashMap::new(), 2000, 10);
        assert_eq!(ranked[0].id, "a2");
    }

    #[test]
    fn ranks_exact_and_custom_alias_matches_first() {
        let apps = vec![mk_app("a1", "Alpha Pad"), mk_app("a2", "Notes Viewer")];
        let builtin_cb = SearchResultItem {
            id: "builtin:clipboard-history".to_string(),
            kind: "command".to_string(),
            name: "Clipboard History".to_string(),
            subtitle: "Search and paste previously copied items".to_string(),
            exec_path: String::new(),
            launch_target: String::new(),
            source_kind: "builtin".to_string(),
            is_pinned: false,
            frecency_score: 0.0,
            match_score: 0.0,
            hit_count: 0,
            alias: None,
        };
        let mut custom = HashMap::new();
        custom.insert("a2".to_string(), "nv".to_string());

        let ranked_cb = rank_search_results(
            "cb",
            &apps,
            std::slice::from_ref(&builtin_cb),
            &HashMap::new(),
            &custom,
            2000,
            10,
        );
        assert_eq!(ranked_cb[0].id, "builtin:clipboard-history");
        assert_eq!(ranked_cb[0].alias.as_deref(), Some("cb"));

        let ranked_nv = rank_search_results(
            "nv",
            &apps,
            std::slice::from_ref(&builtin_cb),
            &HashMap::new(),
            &custom,
            2000,
            10,
        );
        assert_eq!(ranked_nv[0].id, "a2");
        assert_eq!(ranked_nv[0].alias.as_deref(), Some("nv"));

        // Overriding a default alias transfers ownership cleanly
        let mut reassigned = HashMap::new();
        reassigned.insert("a1".to_string(), "cb".to_string());
        let ranked_reassigned = rank_search_results(
            "cb",
            &apps,
            std::slice::from_ref(&builtin_cb),
            &HashMap::new(),
            &reassigned,
            2000,
            10,
        );
        assert_eq!(ranked_reassigned[0].id, "a1");
        assert_eq!(effective_alias("builtin:clipboard-history", &reassigned), None);
        assert_eq!(default_alias_for("builtin:help"), Some("help"));
        assert_eq!(default_alias_for("builtin:switch-window"), Some("sw"));
        assert_eq!(default_alias_for("builtin:snippets"), Some("sn"));
        assert_eq!(default_alias_for("builtin:system-info"), Some("sys"));
    }

    #[test]
    fn fuzzy_matches_word_initials() {
        assert!(fuzzy_score("vsc", "Visual Studio Code", "").is_some());
        assert!(fuzzy_score("zzz", "Visual Studio Code", "").is_none());
    }

    #[test]
    fn pinned_builtin_command_outranks_unpinned_items() {
        let apps = vec![mk_app("a1", "Notepad")];
        let builtins = vec![
            SearchResultItem {
                id: "builtin:settings".to_string(),
                kind: "command".to_string(),
                name: "Launcher Settings".to_string(),
                subtitle: "Configure settings".to_string(),
                exec_path: String::new(),
                launch_target: String::new(),
                source_kind: "builtin".to_string(),
                is_pinned: false,
                frecency_score: 0.0,
                match_score: 0.0,
                hit_count: 0,
                alias: None,
            },
            SearchResultItem {
                id: "builtin:clipboard-history".to_string(),
                kind: "command".to_string(),
                name: "Clipboard History".to_string(),
                subtitle: "Paste copied items".to_string(),
                exec_path: String::new(),
                launch_target: String::new(),
                source_kind: "builtin".to_string(),
                is_pinned: true,
                frecency_score: 0.0,
                match_score: 0.0,
                hit_count: 0,
                alias: None,
            },
        ];

        let ranked = rank_search_results(
            "",
            &apps,
            &builtins,
            &HashMap::new(),
            &HashMap::new(),
            2000,
            10,
        );
        assert_eq!(ranked[0].id, "builtin:clipboard-history");
        assert!(ranked[0].is_pinned);
    }
}
