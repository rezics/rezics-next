use rusqlite::{Connection, OptionalExtension, Result};
use std::{path::Path, time::Duration};

pub struct Storage(Connection);

impl Storage {
    pub fn open(path: &Path) -> Result<Self> {
        let db = Connection::open(path)?;
        db.busy_timeout(Duration::from_secs(5))?;
        db.execute_batch(
            "PRAGMA synchronous=FULL;
             PRAGMA secure_delete=ON;
             CREATE TABLE IF NOT EXISTS vault_records (
                 slot TEXT PRIMARY KEY NOT NULL, record TEXT NOT NULL
             ) STRICT;",
        )?;
        Ok(Self(db))
    }

    pub fn read(&self, key: &str) -> Result<Option<String>> {
        self.0
            .query_row(
                "SELECT record FROM vault_records WHERE slot = ?1",
                [key],
                |row| row.get(0),
            )
            .optional()
    }

    // Each mutation compares and writes in one implicit transaction, including across processes.
    pub fn swap(&self, key: &str, expected: Option<&str>, value: Option<&str>) -> Result<bool> {
        let affected = match (expected, value) {
            (None, Some(next)) => self.0.execute(
                "INSERT INTO vault_records (slot,record) VALUES (?1,?2) ON CONFLICT(slot) DO NOTHING",
                [key, next],
            )?,
            (Some(old), Some(next)) => self.0.execute(
                "UPDATE vault_records SET record = ?3 WHERE slot = ?1 AND record = ?2",
                [key, old, next],
            )?,
            (Some(old), None) => self.0.execute(
                "DELETE FROM vault_records WHERE slot = ?1 AND record = ?2",
                [key, old],
            )?,
            (None, None) => return Ok(self.read(key)?.is_none()),
        };
        Ok(affected == 1)
    }
}
