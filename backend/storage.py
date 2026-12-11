import os
import re
import uuid
from pathlib import Path
from typing import BinaryIO

from checksum import DEFAULT_CHUNK_SIZE, calculate_file_sha256

BASE_DIR = Path(__file__).resolve().parent


def _resolve_storage_root() -> Path:
    configured = os.environ.get("LINKERO_STORAGE_DIR", "").strip()
    if configured:
        return Path(configured).expanduser().resolve()
    return BASE_DIR / "storage"


STORAGE_ROOT_DIR = _resolve_storage_root()
TRANSFER_STORAGE_DIR = STORAGE_ROOT_DIR / "transfers"
PIPELINE_OUTPUT_DIR = STORAGE_ROOT_DIR / "pipeline_outputs"

_SAFE_EXTENSION_RE = re.compile(r"^\.[A-Za-z0-9]{1,16}$")


def sanitize_display_filename(raw_filename: str) -> str:
    """Extract a safe, non-empty basename from a client-provided filename."""
    cleaned = raw_filename.replace("\\", "/").strip()
    basename = cleaned.split("/")[-1].strip()
    if not basename or basename in {".", ".."} or "\x00" in basename:
        raise ValueError("Invalid filename.")
    return basename


def generate_safe_storage_filename(display_filename: str) -> str:
    """Generate a unique, path-safe storage filename preserving only a safe extension."""
    raw_suffix = Path(display_filename).suffix
    safe_suffix = (
        raw_suffix.lower()
        if _SAFE_EXTENSION_RE.fullmatch(raw_suffix)
        else ".bin"
    )
    return f"{uuid.uuid4().hex}{safe_suffix}"


def remove_stored_file(file_path: Path | None) -> None:
    """Safely remove a stored file if it exists."""
    if file_path is not None:
        try:
            file_path.unlink(missing_ok=True)
        except OSError:
            pass


def resolve_managed_file(storage_dir: Path, stored_file_name: str) -> Path:
    """Resolve a stored filename strictly inside the specified managed directory."""
    safe_name = sanitize_display_filename(stored_file_name)
    base_dir = storage_dir.resolve()
    target_path = (base_dir / safe_name).resolve()

    if not target_path.is_relative_to(base_dir) or target_path.parent != base_dir:
        raise ValueError("Resolved file path escapes managed directory.")

    return target_path


def build_pipeline_output_path(
    output_dir: Path | None = None,
) -> tuple[str, Path]:
    """Allocate a collision-free normalized CSV output path inside managed output storage."""
    target_dir = (output_dir or PIPELINE_OUTPUT_DIR).resolve()
    target_dir.mkdir(parents=True, exist_ok=True)

    output_file_name = f"normalized_{uuid.uuid4().hex}.csv"
    target_path = (target_dir / output_file_name).resolve()

    if not target_path.is_relative_to(target_dir) or target_path.parent != target_dir:
        raise ValueError("Resolved output path escapes managed output directory.")

    return output_file_name, target_path


def store_uploaded_transfer_file(
    source_file: BinaryIO,
    original_filename: str,
    storage_dir: Path | None = None,
    chunk_size: int = DEFAULT_CHUNK_SIZE,
) -> tuple[str, Path, int, str]:
    """Stream an upload to managed backend storage in chunks and compute its SHA-256."""
    if chunk_size <= 0:
        raise ValueError("chunk_size must be a positive integer.")

    display_name = sanitize_display_filename(original_filename)
    target_dir = (storage_dir or TRANSFER_STORAGE_DIR).resolve()
    target_dir.mkdir(parents=True, exist_ok=True)

    stored_file_name = generate_safe_storage_filename(display_name)
    target_path = (target_dir / stored_file_name).resolve()

    if not target_path.is_relative_to(target_dir) or target_path.parent != target_dir:
        raise ValueError("Resolved storage path escapes managed directory.")

    total_bytes = 0
    try:
        if hasattr(source_file, "seekable") and source_file.seekable():
            source_file.seek(0)

        with target_path.open("wb") as output_file:
            while chunk := source_file.read(chunk_size):
                output_file.write(chunk)
                total_bytes += len(chunk)

        checksum = calculate_file_sha256(target_path, chunk_size=chunk_size)
        return stored_file_name, target_path, total_bytes, checksum
    except Exception:
        remove_stored_file(target_path)
        raise
