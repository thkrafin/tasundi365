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

See the build verification below. Physical phone testing is separate from browser testing. No user phone was connected at initial inspection. Battery restrictions, Doze, notification policy, document providers and vendor-specific keyboard behavior vary by device.
