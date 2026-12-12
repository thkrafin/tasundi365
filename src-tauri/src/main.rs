#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
fn main() {
    #[cfg(target_os = "android")]
    tasundi365_lib::run();
    #[cfg(not(target_os = "android"))]
    eprintln!("Android app: use npm run tauri android build; for browser preview use npm run dev.");
}
