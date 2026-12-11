import csv
from dataclasses import dataclass
from pathlib import Path

from storage import build_pipeline_output_path, remove_stored_file


class CsvProcessingError(Exception):
    """Raised when an input file cannot be validated or normalized as CSV."""


@dataclass(frozen=True)
class CsvProcessingResult:
    output_file_name: str
    output_path: Path
    records_processed: int
    normalized_headers: list[str]
    output_size_bytes: int


def _is_blank_row(row: list[str]) -> bool:
    return not row or all(cell.strip() == "" for cell in row)


def normalize_headers(raw_headers: list[str]) -> list[str]:
    """Trim, lowercase, and replace spaces with underscores in CSV headers."""
    normalized = [
        header.strip().lower().replace(" ", "_") for header in raw_headers
    ]
    if not normalized or any(header == "" for header in normalized):
        raise CsvProcessingError(
            "CSV header row is missing or contains empty column names."
        )
    return normalized


def process_csv_file(
    input_path: Path,
    output_dir: Path | None = None,
) -> CsvProcessingResult:
    """Validate and normalize a stored CSV file into a separate managed output file."""
    output_path: Path | None = None
    records_processed = 0

    try:
        with input_path.open("r", encoding="utf-8-sig", newline="") as in_file:
            reader = csv.reader(in_file, strict=True)

            raw_headers: list[str] | None = None
            for row in reader:
                if _is_blank_row(row):
                    continue
                raw_headers = row
                break

            if raw_headers is None:
                raise CsvProcessingError(
                    "CSV file is empty or missing a header row."
                )

            normalized_headers = normalize_headers(raw_headers)
            expected_columns = len(normalized_headers)

            output_file_name, output_path = build_pipeline_output_path(
                output_dir=output_dir
            )

            with output_path.open("w", encoding="utf-8", newline="") as out_file:
                writer = csv.writer(out_file, lineterminator="\n")
                writer.writerow(normalized_headers)

                for row in reader:
                    if _is_blank_row(row):
                        continue

                    if len(row) != expected_columns:
                        raise CsvProcessingError(
                            f"Malformed CSV at line {reader.line_num}: "
                            f"expected {expected_columns} columns, found {len(row)}."
                        )

                    normalized_row = [cell.strip() for cell in row]
                    writer.writerow(normalized_row)
                    records_processed += 1

        output_size_bytes = output_path.stat().st_size
        return CsvProcessingResult(
            output_file_name=output_file_name,
            output_path=output_path,
            records_processed=records_processed,
            normalized_headers=normalized_headers,
            output_size_bytes=output_size_bytes,
        )

    except CsvProcessingError:
        remove_stored_file(output_path)
        raise
    except UnicodeDecodeError as exc:
        remove_stored_file(output_path)
        raise CsvProcessingError(
            "Input file could not be decoded as valid UTF-8 CSV text."
        ) from exc
    except csv.Error as exc:
        remove_stored_file(output_path)
        raise CsvProcessingError(f"Malformed CSV file: {exc}") from exc
    except OSError as exc:
        remove_stored_file(output_path)
        raise CsvProcessingError(
            "Could not read input CSV or write normalized output."
        ) from exc
