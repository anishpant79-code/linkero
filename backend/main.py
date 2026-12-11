
import hmac
import os
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, BeforeValidator, Field

from checksum import SHA256_ALGORITHM, calculate_upload_sha256
from database import get_connection, initialize_database
from pipeline import CsvProcessingError, process_csv_file
import storage
from storage import (
    remove_stored_file,
    sanitize_display_filename,
    store_uploaded_transfer_file,
)


app = FastAPI(
    title="LinkerO API",
    description="Backend API for the LinkerO satellite data interoperability platform.",
    version="1.0.0",
)

DEFAULT_CORS_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]


def _get_cors_origins() -> list[str]:
    raw_origins = os.environ.get("CORS_ORIGINS", "").strip()
    if not raw_origins:
        return DEFAULT_CORS_ORIGINS
    origins = [
        origin.strip().rstrip("/")
        for origin in raw_origins.split(",")
        if origin.strip()
    ]
    return origins or DEFAULT_CORS_ORIGINS


cors_origins = _get_cors_origins()

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials="*" not in cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

initialize_database()


# -------------------------
# Request models
# -------------------------

class DataSourceCreate(BaseModel):
    name: str = Field(min_length=1)
    source_type: str = Field(min_length=1)
    endpoint: str | None = None


class DataSourceStatusUpdate(BaseModel):
    status: Literal["Connected", "Disconnected"]


class PipelineRunCreate(BaseModel):
    name: str = Field(min_length=1)


class PipelineRunUpdate(BaseModel):
    status: Literal["Pending", "Running", "Completed", "Failed"]
    records_processed: int = Field(default=0, ge=0)


class PipelineExecuteRequest(BaseModel):
    transfer_id: int
    name: str | None = None


class TransferCreate(BaseModel):
    source_id: int | None = None
    destination: str = Field(min_length=1)
    file_name: str = Field(min_length=1)
    size_bytes: int = Field(default=0, ge=0)
    checksum: str | None = None


class TransferStatusUpdate(BaseModel):
    status: Literal[
        "Pending",
        "Transferring",
        "Completed",
        "Failed",
        "Attention",
    ]
    checksum: str | None = None


class ConversationCreate(BaseModel):
    title: str = Field(default="New Conversation", min_length=1)


class ChatMessageCreate(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1)




# -------------------------
# Basic endpoints
# -------------------------

@app.get("/")
def root():
    return {
        "message": "Welcome to LinkerO API",
        "status": "running",
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "application": "LinkerO",
        "version": "1.0.0",
    }


# -------------------------
# Data Sources API
# -------------------------

@app.get("/api/data-sources")
def get_data_sources():
    connection = get_connection()

    try:
        rows = connection.execute(
            "SELECT * FROM data_sources ORDER BY id DESC"
        ).fetchall()

        return [dict(row) for row in rows]

    finally:
        connection.close()


@app.post("/api/data-sources", status_code=201)
def create_data_source(source: DataSourceCreate):
    name = source.name.strip()
    source_type = source.source_type.strip()

    if not name or not source_type:
        raise HTTPException(
            status_code=422,
            detail="Name and source type cannot be empty.",
        )

    connection = get_connection()

    try:
        existing = connection.execute(
            "SELECT id FROM data_sources WHERE lower(name) = lower(?)",
            (name,),
        ).fetchone()

        if existing:
            raise HTTPException(
                status_code=409,
                detail="A data source with this name already exists.",
            )

        cursor = connection.execute(
            """
            INSERT INTO data_sources (name, source_type, endpoint)
            VALUES (?, ?, ?)
            """,
            (name, source_type, source.endpoint),
        )

        connection.commit()

        row = connection.execute(
            "SELECT * FROM data_sources WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()

        return dict(row)

    finally:
        connection.close()


@app.patch("/api/data-sources/{source_id}/status")
def update_data_source_status(
    source_id: int,
    update: DataSourceStatusUpdate,
):
    connection = get_connection()

    try:
        cursor = connection.execute(
            "UPDATE data_sources SET status = ? WHERE id = ?",
            (update.status, source_id),
        )

        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=404,
                detail="Data source not found.",
            )

        connection.commit()

        row = connection.execute(
            "SELECT * FROM data_sources WHERE id = ?",
            (source_id,),
        ).fetchone()

        return dict(row)

    finally:
        connection.close()


@app.delete("/api/data-sources/{source_id}")
def delete_data_source(source_id: int):
    connection = get_connection()

    try:
        cursor = connection.execute(
            "DELETE FROM data_sources WHERE id = ?",
            (source_id,),
        )

        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=404,
                detail="Data source not found.",
            )

        connection.commit()

        return {
            "message": "Data source removed successfully.",
            "id": source_id,
        }

    finally:
        connection.close()


# -------------------------
# Data Pipeline API
# -------------------------

@app.get("/api/pipeline-runs")
def get_pipeline_runs():
    connection = get_connection()

    try:
        rows = connection.execute(
            "SELECT * FROM pipeline_runs ORDER BY id DESC"
        ).fetchall()

        return [dict(row) for row in rows]

    finally:
        connection.close()


@app.post("/api/pipeline-runs", status_code=201)
def create_pipeline_run(run: PipelineRunCreate):
    name = run.name.strip()

    if not name:
        raise HTTPException(
            status_code=422,
            detail="Pipeline name cannot be empty.",
        )

    connection = get_connection()

    try:
        cursor = connection.execute(
            "INSERT INTO pipeline_runs (name) VALUES (?)",
            (name,),
        )

        connection.commit()

        row = connection.execute(
            "SELECT * FROM pipeline_runs WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()

        return dict(row)

    finally:
        connection.close()


@app.post("/api/pipeline-runs/execute", status_code=201)
def execute_csv_pipeline(request: PipelineExecuteRequest):
    if request.transfer_id <= 0:
        raise HTTPException(
            status_code=422,
            detail="Transfer ID must be a positive integer.",
        )

    connection = get_connection()

    try:
        transfer = _fetch_transfer(connection, request.transfer_id)
        if transfer is None:
            raise HTTPException(
                status_code=404,
                detail="Transfer not found.",
            )

        stored_file_name = transfer.get("stored_file_name")
        if not stored_file_name:
            raise HTTPException(
                status_code=400,
                detail="The selected transfer does not have an uploaded file in managed storage.",
            )

        if not transfer["file_name"].strip().lower().endswith(".csv"):
            raise HTTPException(
                status_code=400,
                detail="Only CSV transfers are supported by the CSV normalization pipeline.",
            )

        try:
            input_path = storage.resolve_managed_file(
                storage.TRANSFER_STORAGE_DIR,
                stored_file_name,
            )
        except ValueError as exc:
            raise HTTPException(
                status_code=400,
                detail="Invalid stored file reference for this transfer.",
            ) from exc

        if not input_path.is_file():
            raise HTTPException(
                status_code=404,
                detail="Stored input file for this transfer was not found on disk.",
            )

        run_name = (
            (request.name or "").strip()
            or f"{transfer['file_name']} → CSV Normalization"
        )

        cursor = connection.execute(
            """
            INSERT INTO pipeline_runs (
                name,
                status,
                records_processed,
                transfer_id,
                input_file_name
            )
            VALUES (?, 'Running', 0, ?, ?)
            """,
            (run_name, transfer["id"], transfer["file_name"]),
        )
        connection.commit()
        run_id = cursor.lastrowid

        try:
            result = process_csv_file(input_path)
        except CsvProcessingError as exc:
            connection.execute(
                """
                UPDATE pipeline_runs
                SET status = 'Failed',
                    records_processed = 0,
                    output_file_name = NULL,
                    error_message = ?,
                    completed_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (str(exc), run_id),
            )
            connection.commit()
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except Exception as exc:
            connection.execute(
                """
                UPDATE pipeline_runs
                SET status = 'Failed',
                    records_processed = 0,
                    output_file_name = NULL,
                    error_message = 'CSV processing failed due to an unexpected error.',
                    completed_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (run_id,),
            )
            connection.commit()
            raise HTTPException(
                status_code=500,
                detail="Failed to process the CSV file.",
            ) from exc

        try:
            connection.execute(
                """
                UPDATE pipeline_runs
                SET status = 'Completed',
                    records_processed = ?,
                    output_file_name = ?,
                    error_message = NULL,
                    completed_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (
                    result.records_processed,
                    result.output_file_name,
                    run_id,
                ),
            )
            connection.commit()
        except Exception as exc:
            connection.rollback()
            remove_stored_file(result.output_path)
            raise HTTPException(
                status_code=500,
                detail="Processed CSV output was generated, but saving the pipeline run failed.",
            ) from exc

        run_row = connection.execute(
            "SELECT * FROM pipeline_runs WHERE id = ?",
            (run_id,),
        ).fetchone()

        return {
            **dict(run_row),
            "normalized_headers": result.normalized_headers,
            "output_size_bytes": result.output_size_bytes,
        }

    finally:
        connection.close()


@app.patch("/api/pipeline-runs/{run_id}")
def update_pipeline_run(
    run_id: int,
    update: PipelineRunUpdate,
):
    connection = get_connection()

    try:
        existing = connection.execute(
            "SELECT id FROM pipeline_runs WHERE id = ?",
            (run_id,),
        ).fetchone()

        if existing is None:
            raise HTTPException(
                status_code=404,
                detail="Pipeline run not found.",
            )

        if update.status in ["Completed", "Failed"]:
            connection.execute(
                """
                UPDATE pipeline_runs
                SET status = ?,
                    records_processed = ?,
                    completed_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (update.status, update.records_processed, run_id),
            )
        else:
            connection.execute(
                """
                UPDATE pipeline_runs
                SET status = ?,
                    records_processed = ?,
                    completed_at = NULL
                WHERE id = ?
                """,
                (update.status, update.records_processed, run_id),
            )

        connection.commit()

        row = connection.execute(
            "SELECT * FROM pipeline_runs WHERE id = ?",
            (run_id,),
        ).fetchone()

        return dict(row)

    finally:
        connection.close()


# -------------------------
# Transfers API
# -------------------------

@app.get("/api/transfers")
def get_transfers():
    connection = get_connection()

    try:
        rows = connection.execute(
            """
            SELECT
                transfers.*,
                data_sources.name AS source_name
            FROM transfers
            LEFT JOIN data_sources
                ON transfers.source_id = data_sources.id
            ORDER BY transfers.id DESC
            """
        ).fetchall()

        return [dict(row) for row in rows]

    finally:
        connection.close()


@app.post("/api/transfers", status_code=201)
def create_transfer(transfer: TransferCreate):
    destination = transfer.destination.strip()
    file_name = transfer.file_name.strip()

    if not destination or not file_name:
        raise HTTPException(
            status_code=422,
            detail="Destination and file name cannot be empty.",
        )

    connection = get_connection()

    try:
        if transfer.source_id is not None:
            source = connection.execute(
                "SELECT id FROM data_sources WHERE id = ?",
                (transfer.source_id,),
            ).fetchone()

            if source is None:
                raise HTTPException(
                    status_code=404,
                    detail="Data source not found.",
                )

        cursor = connection.execute(
            """
            INSERT INTO transfers (
                source_id,
                destination,
                file_name,
                size_bytes,
                checksum
            )
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                transfer.source_id,
                destination,
                file_name,
                transfer.size_bytes,
                transfer.checksum,
            ),
        )

        connection.commit()

        row = connection.execute(
            "SELECT * FROM transfers WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()

        return dict(row)

    finally:
        connection.close()


def _empty_str_to_none(value: object) -> object:
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    return value


@app.post("/api/transfers/upload", status_code=201)
def upload_transfer(
    file: UploadFile = File(...),
    destination: str = Form(...),
    source_id: Annotated[
        int | None, BeforeValidator(_empty_str_to_none)
    ] = Form(default=None),
):
    cleaned_destination = destination.strip()
    if not cleaned_destination:
        raise HTTPException(
            status_code=422,
            detail="Destination label cannot be empty.",
        )

    if source_id is not None and source_id <= 0:
        raise HTTPException(
            status_code=422,
            detail="Data source ID must be a positive integer.",
        )

    raw_filename = (file.filename or "").strip()
    try:
        display_file_name = sanitize_display_filename(raw_filename)
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail="An uploaded file with a valid filename is required.",
        ) from exc

    connection = get_connection()
    stored_path: Path | None = None

    try:
        if source_id is not None:
            source = connection.execute(
                "SELECT id FROM data_sources WHERE id = ?",
                (source_id,),
            ).fetchone()

            if source is None:
                raise HTTPException(
                    status_code=404,
                    detail="Data source not found.",
                )

        try:
            stored_file_name, stored_path, size_bytes, checksum = (
                store_uploaded_transfer_file(file.file, display_file_name)
            )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=500,
                detail="Failed to store the uploaded file.",
            ) from exc

        try:
            cursor = connection.execute(
                """
                INSERT INTO transfers (
                    source_id,
                    destination,
                    file_name,
                    size_bytes,
                    checksum,
                    stored_file_name
                )
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    source_id,
                    cleaned_destination,
                    display_file_name,
                    size_bytes,
                    checksum,
                    stored_file_name,
                ),
            )
            connection.commit()
        except Exception as exc:
            connection.rollback()
            remove_stored_file(stored_path)
            raise HTTPException(
                status_code=500,
                detail="Failed to record the uploaded transfer.",
            ) from exc

        created_transfer = _fetch_transfer(connection, cursor.lastrowid)
        return created_transfer

    finally:
        try:
            file.file.close()
        except Exception:
            pass
        connection.close()


@app.patch("/api/transfers/{transfer_id}/status")
def update_transfer_status(
    transfer_id: int,
    update: TransferStatusUpdate,
):
    connection = get_connection()

    try:
        existing = connection.execute(
            "SELECT id FROM transfers WHERE id = ?",
            (transfer_id,),
        ).fetchone()

        if existing is None:
            raise HTTPException(
                status_code=404,
                detail="Transfer not found.",
            )

        connection.execute(
            """
            UPDATE transfers
            SET status = ?,
                checksum = COALESCE(?, checksum)
            WHERE id = ?
            """,
            (update.status, update.checksum, transfer_id),
        )

        connection.commit()

        row = connection.execute(
            "SELECT * FROM transfers WHERE id = ?",
            (transfer_id,),
        ).fetchone()

        return dict(row)

    finally:
        connection.close()


# -------------------------
# Integrity Verification API
# -------------------------

def _fetch_transfer(connection, transfer_id: int) -> dict | None:
    """Return a transfer record with its joined source name, or None if missing."""
    row = connection.execute(
        """
        SELECT
            transfers.*,
            data_sources.name AS source_name
        FROM transfers
        LEFT JOIN data_sources
            ON transfers.source_id = data_sources.id
        WHERE transfers.id = ?
        """,
        (transfer_id,),
    ).fetchone()
    return dict(row) if row is not None else None


@app.get("/api/integrity-checks")
def get_integrity_checks():
    connection = get_connection()

    try:
        rows = connection.execute(
            """
            SELECT
                integrity_checks.*,
                transfers.file_name
            FROM integrity_checks
            JOIN transfers
                ON integrity_checks.transfer_id = transfers.id
            ORDER BY integrity_checks.id DESC
            """
        ).fetchall()

        return [dict(row) for row in rows]

    finally:
        connection.close()


@app.post("/api/integrity-checks", status_code=400)
def reject_client_integrity_check():
    raise HTTPException(
        status_code=400,
        detail=(
            "Client-supplied checksums are not accepted as proof of integrity. "
            "Upload the file to POST /api/integrity-checks/verify for server-side SHA-256 verification."
        ),
    )


@app.post("/api/integrity-checks/verify", status_code=201)
def verify_integrity_check(
    transfer_id: int = Form(...),
    file: UploadFile = File(...),
):
    if transfer_id <= 0:
        raise HTTPException(
            status_code=422,
            detail="Transfer ID must be a positive integer.",
        )

    raw_filename = (file.filename or "").strip()
    if not raw_filename:
        raise HTTPException(
            status_code=422,
            detail="An uploaded file with a valid filename is required.",
        )

    uploaded_file_name = Path(raw_filename).name or raw_filename
    connection = get_connection()

    try:
        transfer = _fetch_transfer(connection, transfer_id)

        if transfer is None:
            raise HTTPException(
                status_code=404,
                detail="Transfer not found.",
            )

        expected_checksum = transfer["checksum"]
        if expected_checksum is None or not expected_checksum.strip():
            raise HTTPException(
                status_code=400,
                detail="The transfer does not have an expected checksum.",
            )

        normalized_expected = expected_checksum.strip().lower()

        try:
            actual_checksum, uploaded_size_bytes = calculate_upload_sha256(
                file.file
            )
        except Exception as exc:
            raise HTTPException(
                status_code=500,
                detail="Failed to process the uploaded file for integrity verification.",
            ) from exc

        is_verified = hmac.compare_digest(normalized_expected, actual_checksum)
        check_status = "Verified" if is_verified else "Failed"
        transfer_status = "Completed" if is_verified else "Attention"

        try:
            cursor = connection.execute(
                """
                INSERT INTO integrity_checks (
                    transfer_id,
                    status,
                    algorithm,
                    expected_checksum,
                    actual_checksum
                )
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    transfer_id,
                    check_status,
                    SHA256_ALGORITHM,
                    normalized_expected,
                    actual_checksum,
                ),
            )

            connection.execute(
                """
                UPDATE transfers
                SET status = ?
                WHERE id = ?
                """,
                (transfer_status, transfer_id),
            )

            connection.commit()
        except Exception:
            connection.rollback()
            raise

        check_row = connection.execute(
            """
            SELECT
                integrity_checks.*,
                transfers.file_name
            FROM integrity_checks
            JOIN transfers
                ON integrity_checks.transfer_id = transfers.id
            WHERE integrity_checks.id = ?
            """,
            (cursor.lastrowid,),
        ).fetchone()

        updated_transfer = _fetch_transfer(connection, transfer_id)

        return {
            **dict(check_row),
            "uploaded_file_name": uploaded_file_name,
            "uploaded_size_bytes": uploaded_size_bytes,
            "transfer": updated_transfer,
        }

    finally:
        try:
            file.file.close()
        except Exception:
            pass
        connection.close()


# -------------------------
# Agnes AI Conversation API
# -------------------------

@app.get("/api/conversations")
def get_conversations():
    connection = get_connection()

    try:
        rows = connection.execute(
            """
            SELECT
                conversations.*,
                COUNT(chat_messages.id) AS message_count
            FROM conversations
            LEFT JOIN chat_messages
                ON conversations.id = chat_messages.conversation_id
            GROUP BY conversations.id
            ORDER BY conversations.updated_at DESC
            """
        ).fetchall()

        return [dict(row) for row in rows]

    finally:
        connection.close()


@app.post("/api/conversations", status_code=201)
def create_conversation(conversation: ConversationCreate):
    title = conversation.title.strip()

    if not title:
        title = "New Conversation"

    connection = get_connection()

    try:
        cursor = connection.execute(
            "INSERT INTO conversations (title) VALUES (?)",
            (title,),
        )

        connection.commit()

        row = connection.execute(
            "SELECT * FROM conversations WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()

        return dict(row)

    finally:
        connection.close()


@app.get("/api/conversations/{conversation_id}/messages")
def get_conversation_messages(conversation_id: int):
    connection = get_connection()

    try:
        conversation = connection.execute(
            "SELECT id FROM conversations WHERE id = ?",
            (conversation_id,),
        ).fetchone()

        if conversation is None:
            raise HTTPException(
                status_code=404,
                detail="Conversation not found.",
            )

        rows = connection.execute(
            """
            SELECT * FROM chat_messages
            WHERE conversation_id = ?
            ORDER BY id ASC
            """,
            (conversation_id,),
        ).fetchall()

        return [dict(row) for row in rows]

    finally:
        connection.close()


@app.post(
    "/api/conversations/{conversation_id}/messages",
    status_code=201,
)
def create_chat_message(
    conversation_id: int,
    message: ChatMessageCreate,
):
    content = message.content.strip()

    if not content:
        raise HTTPException(
            status_code=422,
            detail="Message content cannot be empty.",
        )

    connection = get_connection()

    try:
        conversation = connection.execute(
            "SELECT id FROM conversations WHERE id = ?",
            (conversation_id,),
        ).fetchone()

        if conversation is None:
            raise HTTPException(
                status_code=404,
                detail="Conversation not found.",
            )

        cursor = connection.execute(
            """
            INSERT INTO chat_messages (
                conversation_id,
                role,
                content
            )
            VALUES (?, ?, ?)
            """,
            (conversation_id, message.role, content),
        )

        connection.execute(
            """
            UPDATE conversations
            SET updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """,
            (conversation_id,),
        )

        connection.commit()

        row = connection.execute(
            "SELECT * FROM chat_messages WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()

        return dict(row)

    finally:
        connection.close()
