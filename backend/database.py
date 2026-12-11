from datetime import datetime, timezone
import os
from pathlib import Path
import sqlite3
from typing import Any

BASE_DIR = Path(__file__).resolve().parent

TIMESTAMP_COLUMNS = frozenset(
    {
        "created_at",
        "started_at",
        "completed_at",
        "checked_at",
        "updated_at",
    }
)


def _resolve_database_path() -> Path:
    configured = os.environ.get("DATABASE_PATH", "").strip()
    if configured:
        return Path(configured).expanduser().resolve()
    return BASE_DIR / "linkero.db"


DATABASE_PATH = _resolve_database_path()


def get_database_url() -> str:
    """Return the configured PostgreSQL connection URL, if present."""
    configured = os.environ.get("DATABASE_URL", "").strip()
    if configured.startswith("postgres://"):
        return "postgresql://" + configured[len("postgres://") :]
    return configured


def is_postgres() -> bool:
    """Return True when PostgreSQL (DATABASE_URL) is configured."""
    return bool(get_database_url())


def format_utc_timestamp(value: Any) -> Any:
    """Normalize SQLite and PostgreSQL timestamps to UTC ISO-8601 ('...Z')."""
    if value is None:
        return None

    if isinstance(value, datetime):
        dt = value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    if isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            return stripped
        try:
            normalized_input = (
                stripped[:-1] + "+00:00"
                if stripped.endswith("Z")
                else stripped
            )
            parsed = datetime.fromisoformat(normalized_input)
            dt = (
                parsed
                if parsed.tzinfo is not None
                else parsed.replace(tzinfo=timezone.utc)
            )
            return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        except ValueError:
            return stripped

    return value


def _serialize_row(row: Any) -> dict[str, Any] | None:
    if row is None:
        return None
    record = dict(row)
    for key, value in record.items():
        if isinstance(value, datetime) or (
            key in TIMESTAMP_COLUMNS and value is not None
        ):
            record[key] = format_utc_timestamp(value)
    return record


def _to_sqlite_placeholders(sql: str) -> str:
    """Convert psycopg '%s' placeholders outside SQL literals to SQLite '?'."""
    result: list[str] = []
    i = 0
    length = len(sql)
    in_single_quote = False
    in_double_quote = False

    while i < length:
        ch = sql[i]

        if ch == "'" and not in_double_quote:
            result.append(ch)
            if in_single_quote and i + 1 < length and sql[i + 1] == "'":
                result.append("'")
                i += 2
                continue
            in_single_quote = not in_single_quote
            i += 1
            continue

        if ch == '"' and not in_single_quote:
            in_double_quote = not in_double_quote
            result.append(ch)
            i += 1
            continue

        if not in_single_quote and not in_double_quote and ch == "%":
            if i + 1 < length and sql[i + 1] == "s":
                result.append("?")
                i += 2
                continue
            if i + 1 < length and sql[i + 1] == "%":
                result.append("%")
                i += 2
                continue

        result.append(ch)
        i += 1

    return "".join(result)


class DatabaseCursor:
    """Uniform cursor wrapper returning serialized dict rows for SQLite and PostgreSQL."""

    def __init__(self, cursor: Any):
        self._cursor = cursor

    @property
    def rowcount(self) -> int:
        return self._cursor.rowcount

    def fetchone(self) -> dict[str, Any] | None:
        return _serialize_row(self._cursor.fetchone())

    def fetchall(self) -> list[dict[str, Any]]:
        rows = self._cursor.fetchall()
        return [
            serialized
            for row in rows
            if (serialized := _serialize_row(row)) is not None
        ]


class DatabaseConnection:
    """Uniform connection wrapper supporting both SQLite and PostgreSQL (psycopg v3)."""

    def __init__(self, connection: Any, dialect: str):
        self._conn = connection
        self.dialect = dialect

    def execute(self, sql: str, params: Any = None) -> DatabaseCursor:
        if self.dialect == "postgresql":
            query_params = params if params else None
            cursor = self._conn.execute(sql, query_params)
            return DatabaseCursor(cursor)

        sqlite_sql = _to_sqlite_placeholders(sql)
        cursor = self._conn.execute(sqlite_sql, params or ())
        return DatabaseCursor(cursor)

    def executescript(self, script: str) -> None:
        self._conn.executescript(script)

    def commit(self) -> None:
        self._conn.commit()

    def rollback(self) -> None:
        self._conn.rollback()

    def close(self) -> None:
        self._conn.close()


def _connect_postgres(database_url: str) -> DatabaseConnection:
    try:
        import psycopg
        from psycopg.rows import dict_row
    except ImportError as exc:
        raise RuntimeError(
            "PostgreSQL DATABASE_URL is configured, but psycopg[binary] could not be imported."
        ) from exc

    connection = psycopg.connect(
        database_url,
        row_factory=dict_row,
        prepare_threshold=None,
        connect_timeout=10,
    )
    return DatabaseConnection(connection, dialect="postgresql")


def _connect_sqlite() -> DatabaseConnection:
    Path(DATABASE_PATH).parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return DatabaseConnection(connection, dialect="sqlite")


def get_connection() -> DatabaseConnection:
    """Create and return a database connection for PostgreSQL or SQLite."""
    database_url = get_database_url()
    if database_url:
        return _connect_postgres(database_url)
    return _connect_sqlite()


def _ensure_sqlite_columns(
    connection: DatabaseConnection,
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


POSTGRES_SCHEMA_STATEMENTS = (
    """
    CREATE TABLE IF NOT EXISTS data_sources (
        id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        name TEXT NOT NULL,
        source_type TEXT NOT NULL,
        endpoint TEXT,
        status TEXT NOT NULL DEFAULT 'Connected',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS transfers (
        id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        source_id BIGINT REFERENCES data_sources(id) ON DELETE SET NULL,
        destination TEXT NOT NULL,
        file_name TEXT NOT NULL,
        size_bytes BIGINT NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'Pending',
        checksum TEXT,
        stored_file_name TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS pipeline_runs (
        id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Pending',
        records_processed INTEGER NOT NULL DEFAULT 0,
        transfer_id BIGINT REFERENCES transfers(id) ON DELETE SET NULL,
        input_file_name TEXT,
        output_file_name TEXT,
        error_message TEXT,
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        completed_at TIMESTAMPTZ
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS integrity_checks (
        id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        transfer_id BIGINT NOT NULL REFERENCES transfers(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'Pending',
        algorithm TEXT NOT NULL DEFAULT 'SHA-256',
        expected_checksum TEXT,
        actual_checksum TEXT,
        checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS conversations (
        id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        title TEXT NOT NULL DEFAULT 'New Conversation',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS chat_messages (
        id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        conversation_id BIGINT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
        content TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    """,
    "ALTER TABLE transfers ADD COLUMN IF NOT EXISTS stored_file_name TEXT",
    "ALTER TABLE pipeline_runs ADD COLUMN IF NOT EXISTS transfer_id BIGINT REFERENCES transfers(id) ON DELETE SET NULL",
    "ALTER TABLE pipeline_runs ADD COLUMN IF NOT EXISTS input_file_name TEXT",
    "ALTER TABLE pipeline_runs ADD COLUMN IF NOT EXISTS output_file_name TEXT",
    "ALTER TABLE pipeline_runs ADD COLUMN IF NOT EXISTS error_message TEXT",
)


def _initialize_postgres(connection: DatabaseConnection) -> None:
    for statement in POSTGRES_SCHEMA_STATEMENTS:
        connection.execute(statement)
    connection.commit()


def _initialize_sqlite(connection: DatabaseConnection) -> None:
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

    _ensure_sqlite_columns(
        connection,
        "transfers",
        {"stored_file_name": "TEXT"},
    )
    _ensure_sqlite_columns(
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


def initialize_database() -> None:
    """Create all LinkerO database tables and apply backward-compatible migrations."""
    connection = get_connection()

    try:
        if connection.dialect == "postgresql":
            _initialize_postgres(connection)
        else:
            _initialize_sqlite(connection)
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()
