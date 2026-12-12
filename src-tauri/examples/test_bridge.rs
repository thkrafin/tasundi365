// Test-only stdin harness to drive the production SQLite store from Playwright.
use serde_json::json;
use std::io::{self, BufRead};
use tasundi365_lib::store::Store;
fn main() {
    let mut store = Store::open(std::path::Path::new(&std::env::args().nth(1).unwrap())).unwrap();
    for line in io::stdin().lock().lines() {
        let req = serde_json::from_str(&line.unwrap()).unwrap();
        let response = match store.request(req) {
            Ok(v) => json!({"ok":v}),
            Err(e) => json!({"error":e.to_string()}),
        };
        println!("{response}");
    }
}
