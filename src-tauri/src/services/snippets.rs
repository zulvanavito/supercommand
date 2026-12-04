use chrono::{DateTime, Local};

pub fn expand_snippet_placeholders(
    template: &str,
    clipboard_text: &str,
    now: DateTime<Local>,
) -> String {
    let mut out = String::with_capacity(template.len() + 32);
    let mut rest = template;

    while let Some(open_idx) = rest.find('{') {
        out.push_str(&rest[..open_idx]);
        let after_open = &rest[open_idx..];
        if let Some(after) = after_open.strip_prefix("{date}") {
            out.push_str(&now.format("%Y-%m-%d").to_string());
            rest = after;
        } else if let Some(after) = after_open.strip_prefix("{time}") {
            out.push_str(&now.format("%H:%M").to_string());
            rest = after;
        } else if let Some(after) = after_open.strip_prefix("{datetime}") {
            out.push_str(&now.format("%Y-%m-%d %H:%M").to_string());
            rest = after;
        } else if let Some(after) = after_open.strip_prefix("{clipboard}") {
            out.push_str(clipboard_text);
            rest = after;
        } else {
            out.push('{');
            rest = &after_open[1..];
        }
    }

    out.push_str(rest);
    out
}

#[cfg(test)]
mod tests {
    use super::expand_snippet_placeholders;
    use chrono::{Local, TimeZone};

    #[test]
    fn expands_all_snippet_placeholders_accurately() {
        let now = Local.with_ymd_and_hms(2026, 12, 3, 14, 5, 42).unwrap();
        let tpl = "Date: {date} | Time: {time} | Full: {datetime} | Clip: {clipboard} | Unknown: {unknown}";
        let expanded = expand_snippet_placeholders(tpl, "hello {date}", now);
        assert_eq!(
            expanded,
            "Date: 2026-12-03 | Time: 14:05 | Full: 2026-12-03 14:05 | Clip: hello {date} | Unknown: {unknown}"
        );

        assert_eq!(
            expand_snippet_placeholders("Empty:[{clipboard}]", "", now),
            "Empty:[]"
        );
    }
}
