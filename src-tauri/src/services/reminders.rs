use crate::models::{QuickReminder, ReminderDraft, ReminderFiredEvent};

pub fn format_reminder_duration(secs: u64) -> String {
    let safe = secs.max(1);
    let h = safe / 3600;
    let m = (safe % 3600) / 60;
    let s = safe % 60;
    if h > 0 {
        format!("{h}h {m:02}m {s:02}s")
    } else if m > 0 {
        format!("{m}m {s:02}s")
    } else {
        format!("{s}s")
    }
}

pub fn parse_reminder_query(input: &str) -> Option<ReminderDraft> {
    let tokens: Vec<&str> = input.split_whitespace().collect();
    if tokens.len() < 2 {
        return None;
    }
    let head = tokens[0].to_ascii_lowercase();
    if head != "timer" && head != "remind" {
        return None;
    }

    let mut idx = 1usize;
    while idx < tokens.len()
        && (tokens[idx].eq_ignore_ascii_case("me") || tokens[idx].eq_ignore_ascii_case("in"))
    {
        idx += 1;
    }

    let mut total_secs: u64 = 0;
    let mut parsed_any = false;

    while idx < tokens.len() {
        let tok = tokens[idx];
        if let Some((secs, consumed_next)) = parse_duration_segment(tok, tokens.get(idx + 1).copied())
        {
            total_secs = total_secs.saturating_add(secs);
            parsed_any = true;
            idx += if consumed_next { 2 } else { 1 };
        } else {
            break;
        }
    }

    if !parsed_any || total_secs == 0 {
        return None;
    }

    let clamped = total_secs.clamp(1, 86_400);
    let rest = tokens[idx..].join(" ");
    let title = if rest.trim().is_empty() {
        "Reminder".to_string()
    } else {
        rest.trim().chars().take(120).collect()
    };

    Some(ReminderDraft {
        title,
        duration_secs: clamped,
        formatted_duration: format_reminder_duration(clamped),
    })
}

fn parse_duration_segment(curr: &str, next: Option<&str>) -> Option<(u64, bool)> {
    let clean = curr.trim();
    if clean.is_empty() {
        return None;
    }
    // Check if token contains digits + unit, possibly compound like `1h30m`
    if let Some(secs) = parse_attached_duration(clean) {
        return Some((secs, false));
    }

    // Check bare integer followed by unit token (`10 menit`, `15 min`, `30 detik`, `2 jam`)
    if clean.chars().all(|c| c.is_ascii_digit()) {
        let val = clean.parse::<u64>().ok()?;
        let unit = next?.trim().trim_end_matches(|c: char| c == ',' || c == '.');
        let mult = unit_multiplier(unit)?;
        return Some((val.saturating_mul(mult), true));
    }

    None
}

fn parse_attached_duration(token: &str) -> Option<u64> {
    let bytes = token.as_bytes();
    let mut i = 0usize;
    let mut sum = 0u64;
    let mut count = 0usize;

    while i < bytes.len() {
        let num_start = i;
        while i < bytes.len() && bytes[i].is_ascii_digit() {
            i += 1;
        }
        if i == num_start || i >= bytes.len() {
            return None;
        }
        let num = token[num_start..i].parse::<u64>().ok()?;
        let unit_start = i;
        while i < bytes.len() && bytes[i].is_ascii_alphabetic() {
            i += 1;
        }
        if i == unit_start {
            return None;
        }
        let mult = unit_multiplier(&token[unit_start..i])?;
        sum = sum.saturating_add(num.saturating_mul(mult));
        count += 1;
    }

    if count > 0 {
        Some(sum)
    } else {
        None
    }
}

fn unit_multiplier(unit: &str) -> Option<u64> {
    match unit.to_ascii_lowercase().as_str() {
        "s" | "sec" | "secs" | "second" | "seconds" | "detik" | "dtk" => Some(1),
        "m" | "min" | "mins" | "minute" | "minutes" | "menit" | "mnt" => Some(60),
        "h" | "hr" | "hrs" | "hour" | "hours" | "jam" => Some(3600),
        _ => None,
    }
}

pub fn collect_due_reminders(
    list: &mut Vec<QuickReminder>,
    now_ts: i64,
) -> Vec<ReminderFiredEvent> {
    let mut fired = Vec::new();
    let mut remaining = Vec::with_capacity(list.len());
    for item in list.drain(..) {
        if item.ends_at <= now_ts {
            fired.push(ReminderFiredEvent {
                id: item.id,
                title: item.title,
                duration_secs: item.duration_secs,
            });
        } else {
            remaining.push(item);
        }
    }
    remaining.sort_by_key(|r| r.ends_at);
    *list = remaining;
    fired
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_flexible_reminder_durations_and_messages() {
        let d1 = parse_reminder_query("timer 10m matikan kompor").unwrap();
        assert_eq!(d1.duration_secs, 600);
        assert_eq!(d1.formatted_duration, "10m 00s");
        assert_eq!(d1.title, "matikan kompor");

        let d2 = parse_reminder_query("remind 15m standup").unwrap();
        assert_eq!(d2.duration_secs, 900);
        assert_eq!(d2.title, "standup");

        let d3 = parse_reminder_query("timer 45s").unwrap();
        assert_eq!(d3.duration_secs, 45);
        assert_eq!(d3.formatted_duration, "45s");
        assert_eq!(d3.title, "Reminder");

        let d4 = parse_reminder_query("timer 1h 30m deploy").unwrap();
        assert_eq!(d4.duration_secs, 5400);
        assert_eq!(d4.formatted_duration, "1h 30m 00s");
        assert_eq!(d4.title, "deploy");

        let d5 = parse_reminder_query("remind me in 20 detik cek kopi").unwrap();
        assert_eq!(d5.duration_secs, 20);
        assert_eq!(d5.title, "cek kopi");

        let d6 = parse_reminder_query("timer 1h5m review PR").unwrap();
        assert_eq!(d6.duration_secs, 3900);
        assert_eq!(d6.title, "review PR");

        assert!(parse_reminder_query("timer").is_none());
        assert!(parse_reminder_query("remind me").is_none());
        assert!(parse_reminder_query("timer abc test").is_none());
        assert!(parse_reminder_query("10m timer").is_none());
    }

    #[test]
    fn collects_due_reminders_without_touching_future_ones() {
        let mut active = vec![
            QuickReminder {
                id: "r2".to_string(),
                title: "Later".to_string(),
                duration_secs: 600,
                ends_at: 2000,
            },
            QuickReminder {
                id: "r1".to_string(),
                title: "Now".to_string(),
                duration_secs: 60,
                ends_at: 1000,
            },
        ];

        let fired = collect_due_reminders(&mut active, 1000);
        assert_eq!(fired.len(), 1);
        assert_eq!(fired[0].id, "r1");
        assert_eq!(fired[0].title, "Now");
        assert_eq!(active.len(), 1);
        assert_eq!(active[0].id, "r2");
    }
}
