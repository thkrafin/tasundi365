use serde_json::{json, Value};
use std::path::Path;
use tasundi365_lib::store::Store;

fn task(id: &str) -> Value {
    json!({"id":id,"kind":"check","title":id,"single":true,"target":1,"actual":1,"position":4,"hidden":false,"values":[],"goals":[],"timers":[],"sessions":[]})
}
fn save(k: &str, logs: Vec<Value>) -> Value {
    json!({"op":"day","date":k,"day":{"notes":"A\nবাংলা","logs":logs}})
}
#[test]
fn restart_and_restore() {
    let path = std::env::temp_dir().join(format!("tasundi-test-{}.db", std::process::id()));
    let mut db = Store::open(&path).unwrap();
    assert!(db.request(save("2025-02-29", vec![])).is_err());
    assert!(db.request(save("2024-02-29", vec![task("abc")])).is_ok());
    let original = db.request(json!({"op":"load"})).unwrap();
    let backup = db.request(json!({"op":"backup"})).unwrap();
    drop(db);
    let mut db = Store::open(&path).unwrap();
    assert_eq!(original, db.request(json!({"op":"load"})).unwrap());
    db.request(save("2025-01-01", vec![])).unwrap();
    assert!(db.request(json!({"op":"restore","data":"{}"})).is_err());
    assert_eq!(
        original,
        db.request(json!({"op":"restore","data":backup})).unwrap()
    );
    assert!(db.request(json!({"op":"undo"})).unwrap()["days"]["2025-01-01"].is_object());
    drop(db);
    std::fs::remove_file(path).unwrap();
}
#[test]
fn limits_and_transactions() {
    let mut db = Store::open(Path::new(":memory:")).unwrap();
    let mut templates = db.request(json!({"op":"load"})).unwrap()["templates"]
        .as_array()
        .unwrap()
        .clone();
    for i in 0..16 {
        templates.push(json!({"id":format!("t{i}"),"kind":"number","target":3,"title":"Task","position":i+4,"start":"2026-01-01","stop":null}));
    }
    db.request(json!({"op":"templates","templates":templates}))
        .unwrap();
    let logs = (0..4).map(|i| task(&format!("d{i}"))).collect::<Vec<_>>();
    db.request(save("2026-01-02", logs.clone())).unwrap();
    let before = db.request(json!({"op":"backup"})).unwrap();
    let mut too_many = logs;
    too_many.push(task("fifth"));
    assert!(db.request(save("2026-01-02", too_many)).is_err());
    let mut extra = templates[4].clone();
    extra["id"] = json!("extra");
    templates.push(extra);
    assert!(db
        .request(json!({"op":"templates","templates":templates}))
        .is_err());
    assert_eq!(before, db.request(json!({"op":"backup"})).unwrap());
}
#[test]
fn migrate_prototype_and_score() {
    let path = std::env::temp_dir().join(format!("tasundi-legacy-{}.db", std::process::id()));
    let c = rusqlite::Connection::open(&path).unwrap();
    c.execute_batch("CREATE TABLE days(day TEXT PRIMARY KEY,data TEXT); CREATE TABLE settings(key TEXT PRIMARY KEY,data TEXT);").unwrap();
    let v = json!({"notes":"kept","prayer":[true,false,true,false,false],"squats":[20,10,0],"push":[{"done":true,"minutes":7,"end":12345}],"study":240,"studyTarget":120});
    c.execute("INSERT INTO days VALUES('2025-12-31',?)", [v.to_string()])
        .unwrap();
    drop(c);
    let mut db = Store::open(&path).unwrap();
    let old = db.request(json!({"op":"load"})).unwrap()["days"]["2025-12-31"].clone();
    assert_eq!(old["notes"], "kept");
    assert_eq!(old["logs"][1]["timers"][0]["deadline"], 12345);
    let out = db
        .request(json!({"op":"day","date":"2025-12-31","day":old}))
        .unwrap();
    assert!((out["score"].as_f64().unwrap() - 0.525).abs() < 1e-9);
    drop(db);
    std::fs::remove_file(path).unwrap();
}

#[test]
fn long_notes_sessions_and_deadlines_round_trip() {
    let path = std::env::temp_dir().join(format!("tasundi-timers-{}.db", std::process::id()));
    let mut db = Store::open(&path).unwrap();
    let mut study = task("study");
    study["kind"] = json!("study");
    study["single"] = json!(false);
    study["target"] = json!(7200);
    study["actual"] = json!(1555);
    study["sessions"] = json!([{"seconds":1500,"finished":1700000000000_i64},{"seconds":55,"finished":1700000100000_i64}]);
    study["timers"] =
        json!([{"minutes":25,"deadline":1700001545000_i64,"remaining":null,"credited":55}]);
    let mut push = task("push");
    push["kind"] = json!("push");
    push["single"] = json!(false);
    push["target"] = json!(52);
    push["goals"] = json!([11, 11, 10, 10, 10]);
    push["values"] = json!([13, 2, 0, 0, 0]);
    push["timers"] = json!((0..5)
        .map(|i| json!({"minutes":i+1,"deadline":0,"remaining":25001+i,"credited":0}))
        .collect::<Vec<_>>());
    db.request(save("2026-12-31", vec![push, study])).unwrap();
    let note = "দিন 365 🗓\n".repeat(12000);
    db.request(json!({"op":"notes","date":"2026-12-31","notes":note}))
        .unwrap();
    db.request(json!({"op":"notes","date":"2027-01-01","notes":"Next year"}))
        .unwrap();
    let before = db.request(json!({"op":"load"})).unwrap();
    drop(db);
    let mut reopened = Store::open(&path).unwrap();
    let after = reopened.request(json!({"op":"load"})).unwrap();
    assert_eq!(before, after);
    assert_eq!(after["days"]["2026-12-31"]["notes"], note);
    assert_eq!(after["days"]["2027-01-01"]["notes"], "Next year");
    let mut invalid = after.clone();
    invalid["days"]["2026-12-31"]["logs"][0]["timers"][0]["minutes"] = json!(21);
    assert!(reopened
        .request(json!({"op":"restore","data":invalid.to_string()}))
        .is_err());
    assert_eq!(after, reopened.request(json!({"op":"load"})).unwrap());
    drop(reopened);
    std::fs::remove_file(path).unwrap();
}
