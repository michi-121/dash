//! A copy of the task list once a day, and before a new version changes it.
//!
//! `VACUUM INTO` writes a whole, consistent database while the app goes on
//! using the original. The copies are named by the local time they were made
//! (`dash-20261230-184500.db`); attached files are not in them.

use std::path::{Path, PathBuf};
use std::time::Duration;

use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection, Executor, Row};

/// Copies `db` into `dir`, then deletes all but the newest `keep` copies.
/// With `daily`, does nothing if there is one from today.
pub async fn run(db: &Path, dir: &Path, keep: u32, daily: bool) -> Result<Option<PathBuf>, String> {
    if !db.is_file() {
        return Ok(None); // nothing written yet
    }
    let failed = |e: sqlx::Error| format!("Couldn't write a backup: {e}");
    std::fs::create_dir_all(dir).map_err(|e| format!("Couldn't create {}: {e}", dir.display()))?;
    let mut conn = SqliteConnectOptions::new()
        .filename(db)
        .busy_timeout(Duration::from_secs(10))
        .connect()
        .await
        .map_err(failed)?;
    let stamp: String = conn
        .fetch_one("SELECT strftime('%Y%m%d-%H%M%S', 'now', 'localtime')")
        .await
        .and_then(|row| row.try_get(0))
        .map_err(failed)?;
    if daily && copies(dir).iter().any(|name| name.starts_with(&format!("dash-{}", &stamp[..8]))) {
        return Ok(None);
    }
    let to = dir.join(format!("dash-{stamp}.db"));
    // Under another name until it is whole.
    let part = dir.join("unfinished.tmp");
    let _ = std::fs::remove_file(&part);
    sqlx::query("VACUUM INTO $1")
        .bind(part.to_string_lossy().into_owned())
        .execute(&mut conn)
        .await
        .map_err(failed)?;
    let _ = conn.close().await;
    std::fs::rename(&part, &to).map_err(|e| format!("Couldn't write {}: {e}", to.display()))?;
    prune(dir, keep);
    Ok(Some(to))
}

/// The copies' names, oldest first.
fn copies(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| is_copy(n))
        .collect();
    names.sort();
    names
}

/// "dash-" and 8 digits, "-" and 6 digits, ".db": nothing else is ever deleted.
fn is_copy(name: &str) -> bool {
    name.strip_prefix("dash-")
        .and_then(|n| n.strip_suffix(".db"))
        .is_some_and(|n| {
            n.len() == 15 && n.bytes().enumerate().all(|(i, b)| if i == 8 { b == b'-' } else { b.is_ascii_digit() })
        })
}

fn prune(dir: &Path, keep: u32) {
    let names = copies(dir);
    let extra = names.len().saturating_sub(keep.max(1) as usize);
    for name in &names[..extra] {
        let _ = std::fs::remove_file(dir.join(name));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_copy_holds_the_tasks_and_old_ones_go() {
        let root = std::env::temp_dir().join(format!("dash-backup-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let (db, dir) = (root.join("dash.db"), root.join("backups"));
        tauri::async_runtime::block_on(async {
            assert_eq!(run(&db, &dir, 2, true).await, Ok(None));
            let open = |path: &Path| SqliteConnectOptions::new().filename(path).create_if_missing(true);
            let mut conn = open(&db).connect().await.unwrap();
            conn.execute("PRAGMA journal_mode = WAL; CREATE TABLE tasks (title TEXT); INSERT INTO tasks VALUES ('Milk')")
                .await
                .unwrap();

            std::fs::create_dir_all(&dir).unwrap();
            for name in ["dash-20200101-080000.db", "dash-20200102-080000.db", "dash-notes.db", "mine.db"] {
                std::fs::write(dir.join(name), "").unwrap();
            }
            // While the app still has it open.
            let made = run(&db, &dir, 2, true).await.unwrap().unwrap();
            let mut copy = open(&made).connect().await.unwrap();
            let title: String = copy.fetch_one("SELECT title FROM tasks").await.unwrap().get(0);
            assert_eq!(title, "Milk");
            copy.close().await.unwrap();
            let name = made.file_name().unwrap().to_string_lossy().into_owned();
            assert_eq!(copies(&dir), ["dash-20200102-080000.db".to_owned(), name]);
            assert!(dir.join("mine.db").exists() && dir.join("dash-notes.db").exists());
            // Once a day, unless asked for.
            assert_eq!(run(&db, &dir, 2, true).await, Ok(None));
            assert!(run(&db, &dir, 2, false).await.unwrap().is_some());
            conn.close().await.unwrap();
        });
        std::fs::remove_dir_all(&root).unwrap();
    }
}
