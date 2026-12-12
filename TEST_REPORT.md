# Tasundi 365 verification

## Executed

| Check | Result |
|---|---|
| Rust integration (`cargo test --test storage`) | 4 passed. File-backed close/reopen; leap-day validity; long Unicode notes across New Year; snapshot export/restore/undo; invalid restore refusal; limits and rollback; migration from the supplied SQLite schema; score cap; independent timer and study session round trip. |
| TypeScript / Svelte | `svelte-check`: 0 errors, 0 warnings. |
| Vitest | 7 passed. Year and month transitions, Gregorian century rules, pinch thresholds, prayer percentages, 30/40/60 squat examples, above-target reps, deadline pause/resume, independent sets, study accumulation, dated recurring history, future limits and streaks. |
| Vite production build | Passed. CSS, JS, icons and app shell bundled locally. |
| Playwright with actual Rust store | Passed using the browser test bridge and a temporary SQLite database. Four viewport sizes: 320×640, 360×740, 390×844, 430×932. All seven cards fit. Light and AMOLED views, simulated Asia/Dhaka midnight into leap day, touch-event pinch, year selection, offline edits, timer recovery across reload, push-up noncompletion, prayer, study, squat, Unicode notes, duplication, reordering, JSON export/restore and undo. |

Screenshots: `tests/week.png`, `tests/dark.png`, `tests/daily.png`. Browser clock and synthetic touches test UI semantics, not Android OS background scheduling. Browser offline mode was enabled after loading the test page. The debug test bridge is excluded by Vite in production.

## Android

ARM64 debug build passed APK v2 signature verification, ZIP alignment and package checks. `com.tasundi.habit365` targets SDK 37, minimum SDK 24, without INTERNET permission. GitHub's published APK SHA-256 matches `output/Tasundi365.apk`: `3b972adae3bdc0e10e04fceb418ed54757388ee98f5261927143cda7bbb34a6d`.

Separate x86_64 build compiled. The emulator smoke test stopped before installation on a Windows carriage-return mismatch in the AVD name. The comparison was fixed but not rerun. Android lifecycle, notification delivery, native document picker and physical phone behavior remain unverified.
