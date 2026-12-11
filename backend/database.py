
import os
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent


def _resolve_database_path() -> Path:
    configured = os.environ.get("DATABASE_PATH", "").strip()
    if configured:
        return Path(configured).expanduser().resolve()
    return BASE_DIR / "linkero.db"


DATABASE_PATH = _resolve_database_path()


def get_connection():
    """Create and return a SQLite database connection."""
    Path(DATABASE_PATH).parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def _ensure_columns(
    connection: sqlite3.Connection,
    table_name: str,
    columns: dict[str, str],
) -> None:
    """Add missing nullable columns to an existing SQLite table."""
    existing = {
        row["name"]
        for row in connection.execute(f"PRAGMA table_info({table_name})").fetchall()
    }
    for column_name, column_def in columns.items():
        if column_name not in existing:
            connection.execute(
                f"ALTER TABLE {table_name} ADD COLUMN {column_name} {column_def}"
            )


def initialize_database():
    """Create all LinkerO database tables if they don't exist."""
    connection = get_connection()

    try:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS data_sources (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                source_type TEXT NOT NULL,
                endpoint TEXT,
                status TEXT NOT NULL DEFAULT 'Connected',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS pipeline_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Pending',
                records_processed INTEGER NOT NULL DEFAULT 0,
                transfer_id INTEGER,
                input_file_name TEXT,
                output_file_name TEXT,
                error_message TEXT,
                started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                completed_at TEXT,
                FOREIGN KEY (transfer_id)
                    REFERENCES transfers(id)
                    ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS transfers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                source_id INTEGER,
                destination TEXT NOT NULL,
                file_name TEXT NOT NULL,
                size_bytes INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'Pending',
                checksum TEXT,
                stored_file_name TEXT,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (source_id)
                    REFERENCES data_sources(id)
                    ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS integrity_checks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                transfer_id INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'Pending',
                algorithm TEXT NOT NULL DEFAULT 'SHA-256',
                expected_checksum TEXT,
                actual_checksum TEXT,
                checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (transfer_id)
                    REFERENCES transfers(id)
                    ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS conversations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL DEFAULT 'New Conversation',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS chat_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id INTEGER NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
                content TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (conversation_id)
                    REFERENCES conversations(id)
                    ON DELETE CASCADE
            );
            """
        )

        # Backward-compatible migrations for existing SQLite databases.
        _ensure_columns(
            connection,
            "transfers",
            {"stored_file_name": "TEXT"},
        )
        _ensure_columns(
            connection,
            "pipeline_runs",
            {
                "transfer_id": "INTEGER REFERENCES transfers(id) ON DELETE SET NULL",
                "input_file_name": "TEXT",
                "output_file_name": "TEXT",
                "error_message": "TEXT",
            },
        )

        connection.commit()

    finally:
        connection.close()
