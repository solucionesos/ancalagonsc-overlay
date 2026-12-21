use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionRecord {
    pub id: i64,
    pub started_at: String,
    pub last_updated: String,
    pub ship_name: String,
    pub location: String,
    pub flight_seconds: i64,
    pub dissolutions: i64,
}

pub struct LocalDb {
    conn: Mutex<Connection>,
}

fn db_path() -> PathBuf {
    let base = dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("AncalagonOverlay");
    let _ = fs::create_dir_all(&base);
    base.join("grimoire.sqlite3")
}

impl LocalDb {
    pub fn open() -> Result<Self, String> {
        let conn = Connection::open(db_path()).map_err(|e| e.to_string())?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            CREATE TABLE IF NOT EXISTS kv_store (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS flight_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                last_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
                ship_name TEXT NOT NULL DEFAULT 'Desconocida',
                location TEXT NOT NULL DEFAULT 'El Vacío',
                flight_seconds INTEGER NOT NULL DEFAULT 0,
                dissolutions INTEGER NOT NULL DEFAULT 0
            );
            ",
        )
        .map_err(|e| e.to_string())?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn kv_get(&self, key: &str) -> Result<Option<String>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT value FROM kv_store WHERE key = ?1")
            .map_err(|e| e.to_string())?;
        let mut rows = stmt.query(params![key]).map_err(|e| e.to_string())?;
        if let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let val: String = row.get(0).map_err(|e| e.to_string())?;
            Ok(Some(val))
        } else {
            Ok(None)
        }
    }

    pub fn kv_set(&self, key: &str, value: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO kv_store (key, value, updated_at) VALUES (?1, ?2, CURRENT_TIMESTAMP)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP",
            params![key, value],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn start_session(&self) -> Result<i64, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO flight_sessions (ship_name, location, flight_seconds, dissolutions)
             VALUES ('En Tierra', 'El Vacío', 0, 0)",
            [],
        )
        .map_err(|e| e.to_string())?;
        Ok(conn.last_insert_rowid())
    }

    pub fn record_session_tick(
        &self,
        session_id: i64,
        ship_name: Option<&str>,
        location: Option<&str>,
        add_seconds: i64,
        add_dissolutions: i64,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE flight_sessions
             SET ship_name = COALESCE(NULLIF(?2, ''), ship_name),
                 location = COALESCE(NULLIF(?3, ''), location),
                 flight_seconds = flight_seconds + ?4,
                 dissolutions = dissolutions + ?5,
                 last_updated = CURRENT_TIMESTAMP
             WHERE id = ?1",
            params![
                session_id,
                ship_name.unwrap_or(""),
                location.unwrap_or(""),
                add_seconds,
                add_dissolutions
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_sessions(&self, limit: i64) -> Result<Vec<SessionRecord>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, started_at, last_updated, ship_name, location, flight_seconds, dissolutions
                 FROM flight_sessions
                 ORDER BY id DESC
                 LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![limit], |row| {
                Ok(SessionRecord {
                    id: row.get(0)?,
                    started_at: row.get(1)?,
                    last_updated: row.get(2)?,
                    ship_name: row.get(3)?,
                    location: row.get(4)?,
                    flight_seconds: row.get(5)?,
                    dissolutions: row.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut out = Vec::new();
        for r in rows.flatten() {
            out.push(r);
        }
        Ok(out)
    }
}
