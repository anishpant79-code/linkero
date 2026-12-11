import hashlib
import tempfile
from pathlib import Path
from typing import BinaryIO

SHA256_ALGORITHM = "SHA-256"
DEFAULT_CHUNK_SIZE = 64 * 1024  # 64 KiB


def calculate_file_sha256(
    file_path: str | Path,
    chunk_size: int = DEFAULT_CHUNK_SIZE,
) -> str:
    """Calculate the lowercase hexadecimal SHA-256 checksum of a file in chunks."""
    if chunk_size <= 0:
        raise ValueError("chunk_size must be a positive integer.")

    path = Path(file_path)
    sha256_hash = hashlib.sha256()

    with path.open("rb") as file_handle:
        while chunk := file_handle.read(chunk_size):
            sha256_hash.update(chunk)

    return sha256_hash.hexdigest()


def calculate_upload_sha256(
    source_file: BinaryIO,
    chunk_size: int = DEFAULT_CHUNK_SIZE,
) -> tuple[str, int]:
    """Stream an uploaded binary stream to a temporary file, compute SHA-256, and clean up."""
    if chunk_size <= 0:
        raise ValueError("chunk_size must be a positive integer.")

    temp_path: Path | None = None
    total_bytes = 0

    try:
        if hasattr(source_file, "seekable") and source_file.seekable():
            source_file.seek(0)

        with tempfile.NamedTemporaryFile(
            mode="wb",
            delete=False,
            prefix="linkero_integrity_",
            suffix=".tmp",
        ) as temp_file:
            temp_path = Path(temp_file.name)

            while chunk := source_file.read(chunk_size):
                temp_file.write(chunk)
                total_bytes += len(chunk)

        checksum = calculate_file_sha256(temp_path, chunk_size=chunk_size)
        return checksum, total_bytes
    finally:
        if temp_path is not None:
            temp_path.unlink(missing_ok=True)
