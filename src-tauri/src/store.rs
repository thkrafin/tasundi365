use anyhow::{bail, ensure, Result};
use chrono::NaiveDate;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, HashSet},
    path::Path,
};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Template {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub target: i64,
    pub position: i64,
    pub start: String,
    pub stop: Option<String>,
}
#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Timer {
    pub minutes: i64,
    pub deadline: i64,
    pub remaining: Option<i64>,
    pub credited: i64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Session {
    pub seconds: i64,
    pub finished: i64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Log {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub target: i64,
    pub position: i64,
    pub actual: i64,
    pub hidden: bool,
    pub single: bool,
    pub values: Vec<i64>,
    pub goals: Vec<i64>,
    pub timers: Vec<Timer>,
    pub sessions: Vec<Session>,
}
#[derive(Default, Clone, Debug, Serialize, Deserialize)]
pub struct Day {
    pub notes: String,
    pub logs: Vec<Log>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct State {
    pub version: i32,
    pub theme: String,
    pub templates: Vec<Template>,
    pub days: BTreeMap<String, Day>,
}
fn date(key: &str) -> Result<NaiveDate> {
    let d = NaiveDate::parse_from_str(key, "%Y-%m-%d")?;
    ensure!(
        key.len() == 10 && d.to_string() == key && key >= "0001-01-01",
        "Invalid date"
    );
    Ok(d)
}
fn valid(id: &str, kind: &str, title: &str, target: i64) -> Result<()> {
    ensure!(
        !id.is_empty()
            && id.len() <= 128
            && !title.trim().is_empty()
            && title.chars().count() <= 180,
        "Enter a valid habit name"
    );
    ensure!(
        matches!(
            kind,
            "prayer" | "push" | "squat" | "study" | "check" | "number" | "duration"
        ),
        "Unknown habit"
    );
    ensure!((1..=100000000).contains(&target), "Invalid target");
    ensure!(
        (kind != "push" || target >= 5) && (kind != "squat" || target >= 3),
        "Each set requires a positive target"
    );
    ensure!(
        kind != "prayer" || target == 5,
        "Prayer target must be five"
    );
    ensure!(
        kind != "check" || target == 1,
        "Checkbox target must be one"
    );
    Ok(())
}
impl Template {
    fn active(&self, key: &str) -> bool {
        self.start.as_str() <= key && self.stop.as_ref().map_or(true, |s| key < s.as_str())
    }
    fn log(&self) -> Log {
        let count = match self.kind.as_str() {
            "prayer" | "push" => 5,
            "squat" => 3,
            _ => 0,
        };
        let n = match self.kind.as_str() {
            "push" => 5,
            "study" => 1,
            _ => 0,
        };
        Log {
            id: self.id.clone(),
            kind: self.kind.clone(),
            title: self.title.clone(),
            target: self.target,
            position: self.position,
            actual: 0,
            hidden: false,
            single: false,
            values: vec![0; count],
            goals: if matches!(self.kind.as_str(), "push" | "squat") {
                (0..count as i64)
                    .map(|i| self.target / count as i64 + i64::from(i < self.target % count as i64))
                    .collect()
            } else {
                vec![]
            },
            timers: vec![
                Timer {
                    minutes: if self.kind == "study" { 25 } else { 5 },
                    ..Default::default()
                };
                n
            ],
            sessions: vec![],
        }
    }
}
impl Log {
    fn verify(&self) -> Result<()> {
        valid(&self.id, &self.kind, &self.title, self.target)?;
        ensure!(
            (0..=1000000000).contains(&self.actual),
            "Invalid actual amount"
        );
        let (values, goals, timers) = match self.kind.as_str() {
            "prayer" => (5, 0, 0),
            "push" => (5, 5, 5),
            "squat" => (3, 3, 0),
            "study" => (0, 0, 1),
            _ => (0, 0, 0),
        };
        ensure!(
            (self.values.len(), self.goals.len(), self.timers.len()) == (values, goals, timers),
            "Invalid set count"
        );
        ensure!(
            self.values
                .iter()
                .all(|v| (0..=100000000).contains(v) && (self.kind != "prayer" || *v <= 1)),
            "Invalid repetition count"
        );
        ensure!(
            self.goals.iter().all(|g| (1..=100000000).contains(g))
                && (goals == 0 || self.goals.iter().sum::<i64>() == self.target),
            "Invalid set targets"
        );
        for t in &self.timers {
            ensure!(
                (1..=if self.kind == "push" { 20 } else { 1440 }).contains(&t.minutes)
                    && (0..=9007199254740991).contains(&t.deadline)
                    && (0..=t.minutes * 60000).contains(&t.remaining.unwrap_or(0))
                    && (0..=t.minutes * 60).contains(&t.credited),
                "Invalid timer"
            );
        }
        ensure!(
            (self.kind == "study" || self.sessions.is_empty())
                && self
                    .sessions
                    .iter()
                    .all(|s| s.seconds > 0 && s.seconds <= 86400 && s.finished >= 0),
            "Invalid study session"
        );
        Ok(())
    }
    fn fraction(&self) -> f64 {
        let value = if self.values.is_empty() {
            self.actual
        } else {
            self.values.iter().sum()
        };
        (value as f64 / self.target as f64).min(1.0)
    }
}
impl State {
    pub fn initial() -> Self {
        let mut templates = vec![];
        for (i, (kind, title, target)) in [
            ("prayer", "Daily prayer", 5),
            ("push", "Push-ups", 50),
            ("squat", "Squats", 60),
            ("study", "Focus study", 7200),
        ]
        .iter()
        .enumerate()
        {
            templates.push(Template {
                id: kind.to_string(),
                kind: kind.to_string(),
                title: title.to_string(),
                target: *target,
                position: i as i64,
                start: "0001-01-01".into(),
                stop: None,
            });
        }
        Self {
            version: 1,
            theme: "light".into(),
            templates,
            days: BTreeMap::new(),
        }
    }
    fn verify(&self) -> Result<()> {
        ensure!(
            self.version == 1 && matches!(self.theme.as_str(), "light" | "dark"),
            "Invalid backup version or theme"
        );
        let mut kinds = BTreeMap::new();
        let mut boundaries = BTreeMap::<String, i64>::new();
        let mut versions = BTreeMap::<&str, Vec<&Template>>::new();
        for t in &self.templates {
            valid(&t.id, &t.kind, &t.title, t.target)?;
            date(&t.start)?;
            if let Some(stop) = &t.stop {
                date(stop)?;
                ensure!(stop > &t.start, "Invalid recurring range");
                *boundaries.entry(stop.clone()).or_default() -= 1;
            }
            *boundaries.entry(t.start.clone()).or_default() += 1;
            versions.entry(&t.id).or_default().push(t);
            if let Some(kind) = kinds.insert(&t.id, &t.kind) {
                ensure!(kind == &t.kind, "Cannot change habit type");
            }
        }
        for group in versions.values_mut() {
            group.sort_by_key(|t| &t.start);
            for pair in group.windows(2) {
                ensure!(
                    pair[0].stop.as_ref().is_some_and(|s| s <= &pair[1].start),
                    "Overlapping versions"
                );
            }
        }
        let mut count = 0;
        for delta in boundaries.values() {
            count += delta;
            ensure!(
                count <= 20,
                "Maximum 20 recurring habits, including built-ins"
            );
        }
        for (key, day) in &self.days {
            date(key)?;
            let mut seen = HashSet::new();
            for l in &day.logs {
                l.verify()?;
                ensure!(seen.insert(&l.id), "Duplicate daily habit");
                if let Some(kind) = kinds.insert(&l.id, &l.kind) {
                    ensure!(kind == &l.kind, "Habit type mismatch");
                }
            }
            let n = day.logs.iter().filter(|l| !l.hidden).count()
                + self
                    .templates
                    .iter()
                    .filter(|t| t.active(key) && !seen.contains(&t.id))
                    .count();
            ensure!(n <= 24, "Maximum 24 habits on {key}");
        }
        Ok(())
    }
    pub fn score(&self, key: &str) -> f64 {
        let Some(day) = self.days.get(key) else {
            return 0.0;
        };
        let logs = day.logs.iter().filter(|l| !l.hidden);
        let count = logs.clone().count()
            + self
                .templates
                .iter()
                .filter(|t| t.active(key) && !day.logs.iter().any(|l| l.id == t.id))
                .count();
        if count == 0 {
            0.0
        } else {
            logs.map(Log::fraction).sum::<f64>() / count as f64
        }
    }
}
pub struct Store {
    conn: Connection,
    state: State,
}
impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        let mut conn = Connection::open(path)?;
        conn.busy_timeout(std::time::Duration::from_secs(5))?;
        conn.execute_batch(
            "PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;",
        )?;
        let version: i32 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
        ensure!(version <= 1, "Newer database version; update the app");
        if version == 0 {
            let tx = conn.transaction()?;
            tx.execute_batch(include_str!("schema.sql"))?;
            let mut initial = State::initial();
            if tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='days')",
                [],
                |r| r.get::<_, bool>(0),
            )? {
                migrate_legacy(&tx, &mut initial)?;
            }
            initial.verify()?;
            write_all(&tx, &initial)?;
            tx.execute_batch("PRAGMA user_version=1")?;
            tx.commit()?;
        }
        let state = read(&conn)?;
        state.verify()?;
        Ok(Self { conn, state })
    }
    pub fn request(&mut self, req: Value) -> Result<Value> {
        let op = req["op"].as_str().unwrap_or("");
        if op == "load" {
            return Ok(serde_json::to_value(&self.state)?);
        }
        if op == "backup" {
            return Ok(Value::String(serde_json::to_string(&self.state)?));
        }
        if op == "restore" || op == "validate" {
            let incoming: State = serde_json::from_str(
                req["data"]
                    .as_str()
                    .ok_or_else(|| anyhow::anyhow!("Missing backup"))?,
            )?;
            incoming.verify()?;
            if op == "validate" {
                return Ok(
                    json!({"days":incoming.days.len(),"templates":incoming.templates.len()}),
                );
            }
            let tx = self.conn.transaction()?;
            tx.execute(
                "INSERT OR REPLACE INTO settings VALUES('before_restore',?)",
                [serde_json::to_string(&self.state)?],
            )?;
            write_all(&tx, &incoming)?;
            tx.commit()?;
            self.state = incoming;
            return Ok(serde_json::to_value(&self.state)?);
        }
        if op == "undo" {
            let raw: String = self
                .conn
                .query_row(
                    "SELECT data FROM settings WHERE key='before_restore'",
                    [],
                    |r| r.get(0),
                )
                .map_err(|_| anyhow::anyhow!("No earlier restore found"))?;
            return self.request(json!({"op":"restore","data":raw}));
        }
        let tx = self.conn.transaction()?;
        if op == "theme" {
            let theme = req["theme"].as_str().unwrap_or("");
            ensure!(matches!(theme, "dark" | "light"), "Invalid theme");
            tx.execute("INSERT OR REPLACE INTO settings VALUES('theme',?)", [theme])?;
            tx.commit()?;
            self.state.theme = theme.into();
        } else if op == "notes" {
            let key = req["date"].as_str().unwrap_or("");
            date(key)?;
            let body = req["notes"]
                .as_str()
                .ok_or_else(|| anyhow::anyhow!("Invalid note"))?;
            tx.execute(
                "INSERT OR REPLACE INTO daily_notes VALUES(?,?)",
                params![key, body],
            )?;
            tx.commit()?;
            self.state.days.entry(key.to_string()).or_default().notes = body.to_owned();
        } else if op == "templates" {
            let mut next = self.state.clone();
            next.templates = serde_json::from_value(req["templates"].clone())?;
            next.verify()?;
            write_templates(&tx, &next.templates)?;
            tx.commit()?;
            self.state = next;
        } else if op == "day" {
            let key = req["date"].as_str().unwrap_or("");
            date(key)?;
            let day: Day = serde_json::from_value(req["day"].clone())?;
            let mut partial = State {
                version: 1,
                theme: "light".into(),
                templates: self.state.templates.clone(),
                days: BTreeMap::new(),
            };
            partial.days.insert(key.to_string(), day);
            partial.verify()?;
            let day = partial.days.remove(key).unwrap();
            write_day(&tx, key, &day)?;
            tx.commit()?;
            self.state.days.insert(key.into(), day);
            return Ok(json!({"score":self.state.score(key)}));
        } else {
            bail!("Unknown database request");
        }
        Ok(Value::Null)
    }
}
fn identity(c: &Connection, id: &str, kind: &str) -> Result<()> {
    c.execute(
        "INSERT OR IGNORE INTO habits VALUES(?,?)",
        params![id, kind],
    )?;
    ensure!(
        c.query_row("SELECT kind FROM habits WHERE id=?", [id], |r| r
            .get::<_, String>(0))?
            == kind,
        "Habit type mismatch"
    );
    Ok(())
}
fn write_templates(c: &Connection, templates: &[Template]) -> Result<()> {
    c.execute("DELETE FROM templates", [])?;
    for t in templates {
        identity(c, &t.id, &t.kind)?;
        c.execute(
            "INSERT INTO templates VALUES(?,?,?,?,?,?)",
            params![t.id, t.start, t.stop, t.title, t.target, t.position],
        )?;
    }
    Ok(())
}
fn write_day(c: &Connection, key: &str, day: &Day) -> Result<()> {
    c.execute(
        "INSERT OR REPLACE INTO daily_notes VALUES(?,?)",
        params![key, day.notes],
    )?;
    c.execute("DELETE FROM daily_logs WHERE day=?", [key])?;
    for l in &day.logs {
        identity(c, &l.id, &l.kind)?;
        c.execute(
            "INSERT INTO daily_logs VALUES(?,?,?,?,?,?,?,?)",
            params![key, l.id, l.title, l.target, l.position, l.actual, l.hidden, l.single],
        )?;
        for (i, v) in l.values.iter().enumerate() {
            if l.kind == "prayer" {
                c.execute(
                    "INSERT INTO prayers VALUES(?,?,?,?)",
                    params![key, l.id, i, v],
                )?;
            } else {
                c.execute(
                    "INSERT INTO exercise_sets VALUES(?,?,?,?,?)",
                    params![key, l.id, i, v, l.goals[i]],
                )?;
            }
        }
        for (i, t) in l.timers.iter().enumerate() {
            c.execute(
                "INSERT INTO timers VALUES(?,?,?,?,?,?,?)",
                params![key, l.id, i, t.minutes, t.deadline, t.remaining, t.credited],
            )?;
        }
        for (i, s) in l.sessions.iter().enumerate() {
            c.execute(
                "INSERT INTO sessions VALUES(?,?,?,?,?)",
                params![key, l.id, i, s.seconds, s.finished],
            )?;
        }
    }
    Ok(())
}
fn write_all(c: &Connection, state: &State) -> Result<()> {
    c.execute_batch("DELETE FROM daily_logs; DELETE FROM daily_notes; DELETE FROM templates; DELETE FROM habits;")?;
    c.execute(
        "INSERT OR REPLACE INTO settings VALUES('theme',?)",
        [&state.theme],
    )?;
    write_templates(c, &state.templates)?;
    for (key, day) in &state.days {
        write_day(c, key, day)?;
    }
    Ok(())
}
fn read(c: &Connection) -> Result<State> {
    let mut s = State {
        version: 1,
        theme: c.query_row("SELECT data FROM settings WHERE key='theme'", [], |r| {
            r.get(0)
        })?,
        templates: vec![],
        days: BTreeMap::new(),
    };
    let mut q=c.prepare("SELECT id,kind,title,target,position,start,stop FROM templates JOIN habits USING(id) ORDER BY position,start")?;
    for row in q.query_map([], |r| {
        Ok(Template {
            id: r.get(0)?,
            kind: r.get(1)?,
            title: r.get(2)?,
            target: r.get(3)?,
            position: r.get(4)?,
            start: r.get(5)?,
            stop: r.get(6)?,
        })
    })? {
        s.templates.push(row?);
    }
    let mut q = c.prepare("SELECT day,body FROM daily_notes")?;
    for row in q.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
        let (k, body) = row?;
        s.days.entry(k).or_default().notes = body;
    }
    let mut q=c.prepare("SELECT day,id,kind,title,target,position,actual,hidden,single FROM daily_logs JOIN habits USING(id) ORDER BY day,position")?;
    let mut sets =
        c.prepare("SELECT reps,goal FROM exercise_sets WHERE day=? AND id=? ORDER BY slot")?;
    let mut prayers = c.prepare("SELECT done FROM prayers WHERE day=? AND id=? ORDER BY slot")?;
    let mut timers = c.prepare(
        "SELECT minutes,deadline,remaining,credited FROM timers WHERE day=? AND id=? ORDER BY slot",
    )?;
    let mut sessions =
        c.prepare("SELECT seconds,finished FROM sessions WHERE day=? AND id=? ORDER BY ordinal")?;
    let mut rows = q.query([])?;
    while let Some(r) = rows.next()? {
        let key: String = r.get(0)?;
        let mut l = Log {
            id: r.get(1)?,
            kind: r.get(2)?,
            title: r.get(3)?,
            target: r.get(4)?,
            position: r.get(5)?,
            actual: r.get(6)?,
            hidden: r.get(7)?,
            single: r.get(8)?,
            values: vec![],
            goals: vec![],
            timers: vec![],
            sessions: vec![],
        };
        if l.kind == "prayer" {
            for v in prayers.query_map(params![key, l.id], |r| r.get(0))? {
                l.values.push(v?);
            }
        } else if matches!(l.kind.as_str(), "push" | "squat") {
            for row in sets.query_map(params![key, l.id], |r| Ok((r.get(0)?, r.get(1)?)))? {
                let (v, g) = row?;
                l.values.push(v);
                l.goals.push(g);
            }
        }
        if matches!(l.kind.as_str(), "study" | "push") {
            for row in timers.query_map(params![key, l.id], |r| {
                Ok(Timer {
                    minutes: r.get(0)?,
                    deadline: r.get(1)?,
                    remaining: r.get(2)?,
                    credited: r.get(3)?,
                })
            })? {
                l.timers.push(row?);
            }
        }
        if l.kind == "study" {
            for row in sessions.query_map(params![key, l.id], |r| {
                Ok(Session {
                    seconds: r.get(0)?,
                    finished: r.get(1)?,
                })
            })? {
                l.sessions.push(row?);
            }
        }
        s.days.entry(key).or_default().logs.push(l);
    }
    Ok(s)
}
fn migrate_legacy(c: &Connection, state: &mut State) -> Result<()> {
    let mut q = c.prepare("SELECT key,data FROM settings")?;
    let mut rows = q.query([])?;
    while let Some(row) = rows.next()? {
        let key: String = row.get(0)?;
        let data: Value = serde_json::from_str(&row.get::<_, String>(1)?)?;
        if key == "theme" && data == "dark" {
            state.theme = "dark".into();
        }
        if key == "regular" {
            for t in data.as_array().into_iter().flatten() {
                if t["from"] == t["until"] {
                    continue;
                }
                state.templates.push(Template {
                    id: t["id"].as_str().unwrap_or("").into(),
                    title: t["title"].as_str().unwrap_or("Task").into(),
                    kind: "check".into(),
                    target: 1,
                    position: state.templates.len() as i64,
                    start: t["from"].as_str().unwrap_or("").into(),
                    stop: t["until"].as_str().map(String::from),
                });
            }
        }
    }
    let mut q = c.prepare("SELECT day,data FROM days")?;
    let mut rows = q.query([])?;
    while let Some(row) = rows.next()? {
        let key: String = row.get(0)?;
        let old: Value = serde_json::from_str(&row.get::<_, String>(1)?)?;
        let mut d = Day {
            notes: old["notes"].as_str().unwrap_or("").into(),
            logs: vec![],
        };
        for t in state.templates.iter().filter(|t| t.active(&key)) {
            let mut l = t.log();
            match l.kind.as_str() {
                "prayer" => {
                    for i in 0..5 {
                        l.values[i] = (old["prayer"][i] == true) as i64;
                    }
                }
                "push" => {
                    for i in 0..5 {
                        let p = &old["push"][i];
                        l.values[i] = if p["done"] == true { 10 } else { 0 };
                        l.timers[i] = Timer {
                            minutes: p["minutes"].as_i64().unwrap_or(5),
                            deadline: p["end"].as_i64().unwrap_or(0),
                            remaining: p["remaining"].as_i64().map(|s| s * 1000),
                            credited: 0,
                        };
                    }
                }
                "squat" => {
                    for i in 0..3 {
                        l.values[i] = old["squats"][i].as_i64().unwrap_or(0);
                    }
                }
                "study" => {
                    l.actual = old["study"].as_i64().unwrap_or(0) * 60;
                    l.target = old["studyTarget"].as_i64().unwrap_or(120) * 60;
                }
                _ => {}
            }
            l.hidden = old["hidden"]
                .as_array()
                .is_some_and(|ids| ids.iter().any(|v| v == &l.id));
            d.logs.push(l);
        }
        for t in old["tasks"].as_array().into_iter().flatten() {
            let id = t["id"].as_str().unwrap_or("");
            let title = t["title"]
                .as_str()
                .filter(|v| !v.trim().is_empty())
                .unwrap_or("Task");
            let actual = (t["done"] == true) as i64;
            if let Some(l) = d.logs.iter_mut().find(|l| l.id == id) {
                l.title = title.into();
                l.actual = actual;
            } else {
                let mut l = Template {
                    id: id.into(),
                    kind: "check".into(),
                    title: title.into(),
                    target: 1,
                    position: d.logs.len() as i64,
                    start: key.clone(),
                    stop: None,
                }
                .log();
                l.single = true;
                l.actual = actual;
                d.logs.push(l);
            }
        }
        state.days.insert(key, d);
    }
    Ok(())
}
