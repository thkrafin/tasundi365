# Tasundi 365 development tracker

1. Environment audit — Node 26, npm 11, Temurin 21, Android 36 SDK/build-tools, x64 MinGW present. Rust GNU host and NDK setup started; project-local environment avoids system changes. Checked [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/#android).
2. Source audit — extracted archive into its own folder; prototype SHA-256 matches `frontend/index.html`. Retain prototype for reference, package ID, SQLite filename, bundled SQLite, icons, UI palette, calendar behavior and independent timers. Replace whole-state writes, unchecked date strings, mutable historical templates and missing background alert/backup. The original prototype has no Android host or Svelte frontend.
3. Rust and SQLite — normalized schema, transactional dated writes, legacy migration, validated JSON restore with rollback, limits and scoring implemented. Host compilation started.
4. Calendar — local-noon date arithmetic, clamped month shifts, seven-day anchor, year/month grids and thresholded single-pinch handler ported to TypeScript. Rust targets installed. Initial Android init raced the NDK download; retry after installation.
5. Editors — Svelte prayer, exercise, study, custom habits, dated overrides, recurring versions, ordering and daily notes implemented. Push-ups and squats count actual reps; checkbox fills the target rather than adding another set.
6. Timers — absolute deadlines, millisecond pause state, study credit, expiry handling, Android AlarmManager and notification channel implemented. Android may defer inexact alarms in Doze. No exercise auto-completion.
7. Analytics — weekly, monthly, yearly, streaks, per-habit consistency and heatmap implemented. Totals exclude future days; logged progress capped only for scoring.
8. UI — responsive seven-card layout, anchored calendar, AMOLED/light modes, Android safe areas and SAF document picker implemented; visual verification in progress.
9. Integration tests — 3 Rust integration tests, 7 frontend unit tests, Svelte check and production bundle passed. Playwright connected to real Rust SQLite over a test-only pipe; exercised offline edits, midnight, simulated pinch and reload on 4 viewport sizes. Fixed strict selector collision between Noon/Afternoon. Device validation pending.
10. APK — pending
