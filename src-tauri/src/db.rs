use crate::showlocation::LocationFix;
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
    pub shard: String,
    pub flight_seconds: i64,
    pub dissolutions: i64,
    pub uec_delta: i64,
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
                shard TEXT NOT NULL DEFAULT '',
                flight_seconds INTEGER NOT NULL DEFAULT 0,
                dissolutions INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS location_fixes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                timestamp_ms INTEGER NOT NULL,
                system TEXT NOT NULL,
                body_name TEXT NOT NULL,
                scar TEXT NOT NULL,
                payload_json TEXT NOT NULL
            );
            ",
        )
        .map_err(|e| e.to_string())?;
        // Migración segura para bases existentes sin columnas `shard`, `uec_start`, `uec_delta`
        let _ = conn.execute(
            "ALTER TABLE flight_sessions ADD COLUMN shard TEXT NOT NULL DEFAULT ''",
            [],
        );
        let _ = conn.execute(
            "ALTER TABLE flight_sessions ADD COLUMN uec_start INTEGER",
            [],
        );
        let _ = conn.execute(
            "ALTER TABLE flight_sessions ADD COLUMN uec_delta INTEGER NOT NULL DEFAULT 0",
            [],
        );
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
        shard: Option<&str>,
        uec_balance: Option<i64>,
        add_seconds: i64,
        add_dissolutions: i64,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE flight_sessions
             SET ship_name = COALESCE(NULLIF(?2, ''), ship_name),
                 location = COALESCE(NULLIF(?3, ''), location),
                 shard = COALESCE(NULLIF(?4, ''), shard),
                 uec_start = CASE WHEN uec_start IS NULL AND ?5 IS NOT NULL THEN ?5 ELSE uec_start END,
                 uec_delta = CASE WHEN ?5 IS NOT NULL THEN ?5 - COALESCE(uec_start, ?5) ELSE uec_delta END,
                 flight_seconds = flight_seconds + ?6,
                 dissolutions = dissolutions + ?7,
                 last_updated = CURRENT_TIMESTAMP
             WHERE id = ?1",
            params![
                session_id,
                ship_name.unwrap_or(""),
                location.unwrap_or(""),
                shard.unwrap_or(""),
                uec_balance,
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
                "SELECT id, started_at, last_updated, ship_name, location, shard, flight_seconds, dissolutions, COALESCE(uec_delta, 0)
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
                    shard: row.get(5)?,
                    flight_seconds: row.get(6)?,
                    dissolutions: row.get(7)?,
                    uec_delta: row.get(8)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut out = Vec::new();
        for r in rows.flatten() {
            out.push(r);
        }
        Ok(out)
    }

    pub fn save_location_fix(&self, fix: &LocationFix) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let json = serde_json::to_string(fix).map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO location_fixes (timestamp_ms, system, body_name, scar, payload_json)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                fix.timestamp_ms,
                fix.system,
                fix.body_name,
                fix.scar,
                json
            ],
        )
        .map_err(|e| e.to_string())?;
        // Mantener los últimos 50 registros para mantener liviana la BD local
        let _ = conn.execute(
            "DELETE FROM location_fixes WHERE id NOT IN (SELECT id FROM location_fixes ORDER BY id DESC LIMIT 50)",
            [],
        );
        Ok(())
    }

    pub fn list_location_fixes(&self, limit: i64) -> Result<Vec<LocationFix>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT payload_json FROM location_fixes ORDER BY id DESC LIMIT ?1")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![limit], |row| {
                let raw: String = row.get(0)?;
                Ok(raw)
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for raw in rows.flatten() {
            if let Ok(fix) = serde_json::from_str::<LocationFix>(&raw) {
                out.push(fix);
            }
        }
        Ok(out)
    }
}
