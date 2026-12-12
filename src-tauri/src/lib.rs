pub mod store;

#[cfg(target_os = "android")]
mod android {
    use super::store::Store;
    use serde_json::Value;
    use std::sync::Mutex;
    use tauri::Manager;

    #[tauri::command]
    fn database(
        app: tauri::AppHandle,
        state: tauri::State<'_, Mutex<Option<Store>>>,
        request: Value,
    ) -> Result<Value, String> {
        let mut guard = state.lock().map_err(|_| "Database lock unavailable")?;
        if guard.is_none() {
            let path = app.path().app_data_dir().map_err(|e| e.to_string())?;
            std::fs::create_dir_all(&path).map_err(|e| e.to_string())?;
            *guard =
                Some(Store::open(&path.join("tasundi365.sqlite3")).map_err(|e| e.to_string())?);
        }
        guard
            .as_mut()
            .unwrap()
            .request(request)
            .map_err(|e| e.to_string())
    }

    #[tauri::mobile_entry_point]
    pub fn run() {
        tauri::Builder::default()
            .manage(Mutex::new(None::<Store>))
            .invoke_handler(tauri::generate_handler![database])
            .run(tauri::generate_context!())
            .expect("error while running Tasundi 365");
    }
}
#[cfg(target_os = "android")]
pub use android::run;
