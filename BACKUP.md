# Offline backup and restore

1. In **Settings**, wait until the storage line shows SQLite rather than Saving. If a save fails, use Retry before leaving the app.
2. Choose **Export JSON**. Use Android's document picker to select a local folder, for example Downloads. A timestamped JSON file includes the theme, recurring versions, daily notes, dated exceptions, repetitions, prayers, study segments and persisted timer deadlines. It is unencrypted; store it privately.
3. To import, select **Restore a backup** and choose the exported JSON. Rust checks the version, dates, field types, set shapes, timer ranges, duplicate identities, interval overlaps, and daily and recurring limits. Confirm the replacement only after checking the number of stored dates.
4. Restore replaces the database contents rather than merging. The previous snapshot is stored in SQLite in the same transaction. **Undo last restore** swaps back to that snapshot. A new restore replaces that recovery slot. Undo cannot recover data after uninstalling or clearing app storage.

Keep more than one external copy. Android's automatic cloud backup is disabled. App updates must keep the same package name and signing certificate. A debug key from another computer cannot directly update this installation.

The backup format is `{"version":1,"theme":"light","templates":[...],"days":{"YYYY-MM-DD":{"notes":"...","logs":[...]}}}`. Each template has an inclusive start and exclusive optional stop. Durations for focus study are seconds; countdown deadlines are Unix milliseconds, not time-zone-dependent date strings. Restoring an expired countdown reconciles it on load. Date keys remain local calendar dates.
