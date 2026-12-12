# Tasundi 365 — Yearly Habit Tracker

**Track your days. Build your discipline.**

An Android-first Tauri 2 app. Svelte and TypeScript render the calendar; Rust, Chrono and bundled SQLite validate and persist local changes. No account, server, internet connection or subscription is required. Android package `com.tasundi.habit365` is independent of the older Tasundi diary app.

[Android downloads](https://github.com/thkrafin/tasundi365/releases) · [Backup guide](BACKUP.md)

<p><img src="tests/week.png" width="30%" alt="Seven-day light view"> <img src="tests/dark.png" width="30%" alt="AMOLED week"> <img src="tests/daily.png" width="30%" alt="Daily editor"></p>

## Using the app

- Launch into the seven-day window centered on your phone's local date. Tap another card to center it. Tap the center card to edit. Tap **Today** to return. The heading opens a native date picker.
- Use the bottom tabs, or pinch together to zoom out and spread to zoom in. The four levels retain the same date. Tap a monthly or yearly cell to center its week. Arrows move by day, seven days, month or year.
- Tap **…** on a habit for its daily heading, target, order, duplicate and removal controls. Tap its heading to collapse. Edit recurring defaults under **Recurring habits**; a change starts on the selected date and ends at the next scheduled revision. Existing daily overrides take precedence. Stopping recurrence keeps earlier history and logged exceptions. A duplicated habit is a new date-only task with no progress.
- Prayers each contribute one fifth. For exercises, enter actual repetitions or check the box to fill the set's target. Unchecking clears that set. The number on the right is its editable goal. Changing the total distributes it over the slots. Excess repetitions are stored; the score caps at 100%.
- Tap the timer duration to adjust it. Push-up timers support one to twenty minutes. Each runs independently. No timer marks exercise complete. Study uses seconds internally, shows minutes or hours for editing, and adds elapsed segments on pause, reset or expiry. Manual edits change the accumulated total, not the session history.
- Add checkbox, number or duration habits for a date, or repeat daily starting there. The limits are 20 simultaneous recurring habits including built-ins, and 24 visible habits per date. There is no calendar-wide date-only task count.
- Daily notes are multiline and autosaved with no application character limit. Device storage, memory and WebView transfer limits still apply.
- Tap the green summary or open **Settings → Progress & streaks**. Daily score is the average of applicable habit fractions. Periods use the centered week, selected month and selected year, excluding future dates. Unrecorded days count as zero. Consistency counts fully completed applicable dates. A streak is consecutive fully completed days through today, or through yesterday while today is unfinished.

## Files

- `src/` — app, calendar model, daily editor, timers, styles and unit tests.
- `src-tauri/src/` — production SQLite store, normalized schema and Tauri command.
- `src-tauri/gen/android/` — generated Gradle project plus native alarm, safe-area and document-picker integration. Do not regenerate over local modifications.
- `frontend/index.html` — original supplied browser prototype, preserved as reference. Its browser-only storage is separate. Legacy **SQLite** prototype databases are migrated on first open, not browser localStorage.
- [Build guide](BUILD_GUIDE.md) · [Backups](BACKUP.md) · [Test report](TEST_REPORT.md) · [Development tracker](DEVELOPMENT_TRACKER.md)
