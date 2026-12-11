# LinkerO

LinkerO is a satellite-data interoperability and communication-reliability MVP built for the **Code Red 2026** hackathon. It gives mission operations teams a unified web workspace and FastAPI backend to register data sources, ingest files into managed storage, verify file integrity with server-computed SHA-256 digests, normalize CSV datasets, and persist pipeline and assistant history.

---

## Problem Statement & Differentiators

### The Problem
Satellite downlinks, ground stations, and external mission APIs often deliver files with inconsistent CSV schemas, missing provenance metadata, and no automated verification step between ingestion and downstream processing. Teams need an auditable workflow that records where each file came from, proves file integrity before use, and standardizes incoming CSV data without mutating original uploads.

### Key Differentiators (Implemented)
- **Server-authoritative SHA-256 integrity verification**: Streams uploaded bytes in 64 KiB chunks via Python `hashlib`, compares digests in constant time (`hmac.compare_digest`), records every `Verified` or `Failed` check, and explicitly rejects client-supplied checksum proof on `POST /api/integrity-checks`.
- **Safe managed storage & error rollback**: Stores uploaded files using collision-free UUID filenames (`transfers/`) while sanitizing display filenames, cleans up partially stored files if database insertion fails, and separates normalized outputs into `pipeline_outputs/`.
- **Non-destructive CSV normalization**: Validates UTF-8 CSV structure via Python's standard-library `csv` module, trims and snake-cases headers, trims cell whitespace, skips blank rows, records row counts and error reasons, and preserves the original upload untouched.
- **SQLite default with PostgreSQL support**: Defaults locally to zero-config SQLite, while PostgreSQL is supported through `DATABASE_URL` with a dual-engine database adapter and automatic startup schema initialization implemented for all six relational tables.

---

## Current MVP Features

- **Overview Dashboard**: Displays live backend metrics for connected data sources, total transfers, integrity verification rate, delivery success, and recent transfers, alongside an illustrative activity chart.
- **Data Source Management**: Create, list, disconnect/reconnect, and delete data sources (`Satellite`, `Ground Station`, `External API`) backed by SQLite or PostgreSQL.
- **File Uploads & Managed Storage**: Upload local files through `multipart/form-data`, link them to an optional registered source and destination label, store them safely in controlled backend storage, and automatically compute byte size and SHA-256 checksums.
- **CSV Normalization Pipeline**: Select an uploaded `.csv` transfer and execute CSV validation and normalization, generating a separate normalized CSV file and persisting run status (`Running`, `Completed`, `Failed`), record count, and error messages.
- **SHA-256 Integrity Verification**: Upload a local file against a recorded transfer so the backend computes its SHA-256 checksum, compares it against the transfer's expected checksum, logs the audit record, and updates the transfer status (`Completed` or `Attention`).
- **Agnes AI Conversation History**: Persists conversations and messages in SQLite or PostgreSQL. **Note:** Agnes AI currently uses predefined demo responses rather than a live LLM.

---

## Architecture & Data Flow

```mermaid
flowchart LR
    UI["Next.js 16 Workspace (localhost:3000)"] -->|"apiRequest: JSON and FormData"| API["FastAPI Backend (localhost:8000)"]
    API -->|"SQLite default or Postgres via DATABASE_URL"| DB[("SQLite or PostgreSQL - 6 tables")]
    API -->|"upload_transfer and execute_csv_pipeline"| STORE["Managed Storage (transfers/ and pipeline_outputs/)"]
    API -->|"Uploaded file to checksum.py (64 KiB chunks)"| CHK["Checksum Helper (calculate_upload_sha256)"]
    CHK -->|"Calculated SHA-256 digest"| CMP["Digest Comparison (main.py)"]
    DB -->|"Expected checksum from transfers"| CMP
    CMP -->|"Record integrity check and update transfer status"| DB
```

- **Frontend request flow**: Client views under `src/app/` and `src/components/` call [`apiRequest`](src/lib/api.ts) targeting `NEXT_PUBLIC_API_URL` (`http://localhost:8000` by default). JSON requests set `Content-Type: application/json`; `FormData` uploads omit manual `Content-Type` so the browser assigns the multipart boundary.
- **Backend request flow**: Endpoints in [`backend/main.py`](backend/main.py) validate payloads with Pydantic/FastAPI form parsers, acquire a SQLite or PostgreSQL connection via `get_connection()`, write/process files through [`storage.py`](backend/storage.py), [`checksum.py`](backend/checksum.py), and [`pipeline.py`](backend/pipeline.py), commit or roll back transactions explicitly, and serialize timestamps as UTC ISO-8601 (`...Z`).

---

## Technology Stack

### Frontend
- **Next.js** `16.5.1` (App Router, Turbopack)
- **React** `19.3.1` & **TypeScript** `^5`
- **Tailwind CSS** `^4.3.5` (`@tailwindcss/postcss`)
- **lucide-react** `^1.89.0`

### Backend
- **Python** (`3.12+` recommended; tested on `Python 3.14.10`)
- **FastAPI** `0.167.0` & **Uvicorn** `0.56.0`
- **python-multipart** `0.0.34`
- **psycopg[binary]** `3.3.10` (PostgreSQL driver when `DATABASE_URL` is configured)
- **SQLite** (`sqlite3` standard library default when `DATABASE_URL` is unset)
- **Python standard library** (`hashlib`, `csv`, `tempfile`, `hmac`, `pathlib`)

---

## Project Structure

```text
linkero/
├── .env.example                # Safe placeholder template for frontend & backend env vars
├── .gitignore                  # Excludes node_modules, .next, .venv, __pycache__, .env*, *.db, backend/storage/
├── package.json                # Frontend dependencies and npm scripts
├── next.config.ts              # Next.js 16 configuration
├── tsconfig.json               # TypeScript configuration
├── eslint.config.mjs           # ESLint configuration
├── postcss.config.mjs          # PostCSS / Tailwind CSS plugin configuration
├── README.md
├── public/                     # Static SVG assets
├── src/
│   ├── app/
│   │   ├── globals.css         # Global dark theme styles
│   │   ├── layout.tsx          # Root HTML layout & metadata
│   │   └── page.tsx            # Workspace navigation shell & Overview dashboard
│   ├── components/
│   │   ├── AgnesAI.tsx         # Demo assistant UI with persistent conversation history
│   │   ├── DataPipeline.tsx    # CSV normalization trigger & run history UI
│   │   ├── DataSources.tsx     # Data source CRUD UI
│   │   ├── Integrity.tsx       # SHA-256 file upload verification UI & validation log
│   │   └── Transfers.tsx       # File upload ingestion UI & transfer activity list
│   └── lib/
│       └── api.ts              # Shared fetch wrapper (supports JSON & FormData)
└── backend/
    ├── main.py                 # FastAPI app, CORS configuration, and all 21 API endpoints
    ├── database.py             # SQLite/PostgreSQL adapter, schema initialization, UTC serialization
    ├── storage.py              # Managed transfer upload & pipeline output storage helpers
    ├── checksum.py             # Chunked SHA-256 calculation and temp-file cleanup
    ├── pipeline.py             # Standard-library CSV validation and normalization processor
    └── requirements.txt        # Direct backend Python dependencies
```

Runtime-only artifacts (excluded from Git): `backend/.venv/`, `backend/__pycache__/`, `backend/linkero.db`, `backend/storage/transfers/`, and `backend/storage/pipeline_outputs/`.

---

## Prerequisites

- **Node.js** (`20+` LTS recommended) and **npm**
- **Python** (`3.12+` recommended; project tested on Python `3.14.10`)
- **Git**

---

## Local Setup

Run the backend and frontend in **two separate terminals**. Leave `DATABASE_URL` unset for zero-config local SQLite storage, or export `DATABASE_URL` in your shell to connect to PostgreSQL.

### 1. Clone the Repository

```bash
git clone https://github.com/anishpant79-code/linkero.git
cd linkero
```

### 2. Start the Backend (Terminal 1)

Run Uvicorn from inside the `backend/` directory so sibling imports (`database`, `storage`, `checksum`, `pipeline`) resolve properly:

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:

- **macOS / Linux**:
  ```bash
  source .venv/bin/activate
  ```
- **Windows (PowerShell)**:
  ```powershell
  .venv\Scripts\Activate.ps1
  ```
  *(If PowerShell execution policy blocks activation, invoke `.venv\Scripts\python.exe` directly for `pip` and `uvicorn`.)*

Install dependencies and start FastAPI:

```bash
python -m pip install -r requirements.txt
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

- Backend API: `http://localhost:8000`
- Interactive Swagger docs: `http://localhost:8000/docs`

> **Environment loading note:** Backend `.env` files are **not** automatically loaded (`python-dotenv` is not used). Backend environment variables must be exported in your shell before starting Uvicorn.

### 3. Start the Frontend (Terminal 2)

From the repository root:

```bash
npm install
npm run dev
```

- Frontend UI: `http://localhost:3000`

To test a production Next.js build locally:

```bash
npm run build
npm run start
```

---

## Environment Variables & Database Support

See [`.env.example`](.env.example) for a copyable placeholder template. All variables have local defaults and are optional for default SQLite development.

| Variable | Side | Default | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | Frontend | `http://localhost:8000` | Base URL of the FastAPI backend (omit trailing slash). Read during Next.js dev/build. |
| `CORS_ORIGINS` | Backend | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated allowed frontend origins for CORS middleware. |
| `DATABASE_URL` | Backend | *(unset → SQLite)* | PostgreSQL connection URL (uses `psycopg[binary]==3.3.10`; leading `postgres://` is normalized to `postgresql://`). When unset or blank, the backend automatically falls back to SQLite. |
| `DATABASE_PATH` | Backend | `backend/linkero.db` | SQLite database file path used when `DATABASE_URL` is unset (e.g., `./linkero.db` from `backend/`). Parent directories are created automatically. |
| `LINKERO_STORAGE_DIR` | Backend | `backend/storage` | Root directory for managed `transfers/` and `pipeline_outputs/` folders (e.g., `./storage` from `backend/`). |

### Data Storage Behavior
- **Database selection**: If `DATABASE_URL` is set, LinkerO connects to PostgreSQL using `psycopg` v3; otherwise it creates and queries the SQLite file at `DATABASE_PATH`. On backend startup (`initialize_database()`), all six tables (`data_sources`, `transfers`, `pipeline_runs`, `integrity_checks`, `conversations`, `chat_messages`) are created automatically if missing. *(On Windows workstations with Application Control policies blocking `psycopg[binary]` native DLLs, keep `DATABASE_URL` unset to run SQLite locally.)*
- **Managed file storage**: Uploaded files are written with UUID filenames into `LINKERO_STORAGE_DIR/transfers/`, while normalized CSV outputs are written separately into `LINKERO_STORAGE_DIR/pipeline_outputs/`. Local SQLite database files (`*.db`) and storage directories are ignored by Git.

---

## API Endpoints Summary

Interactive request/response schemas are available at `http://localhost:8000/docs` while the backend is running.

| Group | Method & Path | Purpose |
| --- | --- | --- |
| **Health** | `GET /`, `GET /health` | API root metadata and service health response |
| **Data Sources** | `GET /api/data-sources` | List registered sources |
| | `POST /api/data-sources` | Create a data source (`409` on duplicate name, case-insensitive) |
| | `PATCH /api/data-sources/{source_id}/status` | Set status to `Connected` or `Disconnected` |
| | `DELETE /api/data-sources/{source_id}` | Delete source (`ON DELETE SET NULL` preserves linked transfers) |
| **Transfers** | `GET /api/transfers` | List transfers joined with `source_name` |
| | `POST /api/transfers` | Create a metadata-only transfer record |
| | `POST /api/transfers/upload` | Upload local file (`multipart/form-data`), store safely, compute SHA-256 |
| | `PATCH /api/transfers/{transfer_id}/status` | Update transfer status (`Pending`, `Transferring`, `Completed`, `Failed`, `Attention`) and optional checksum |
| **CSV Pipeline** | `GET /api/pipeline-runs` | List pipeline run history |
| | `POST /api/pipeline-runs` | Create a manual `Pending` pipeline run record |
| | `POST /api/pipeline-runs/execute` | Validate & normalize an uploaded `.csv` transfer into `pipeline_outputs/` |
| | `PATCH /api/pipeline-runs/{run_id}` | Update run status and `records_processed` |
| **Integrity** | `GET /api/integrity-checks` | List verification history joined with transfer filename |
| | `POST /api/integrity-checks` | Explicitly rejects client-supplied checksums (`HTTP 400`) |
| | `POST /api/integrity-checks/verify` | Upload local file (`multipart/form-data`), compute SHA-256 server-side, mark `Verified`/`Failed` |
| **Agnes AI** | `GET /api/conversations`, `POST /api/conversations` | List or create persistent conversations |
| | `GET` / `POST /api/conversations/{conversation_id}/messages` | List or save `user`/`assistant` messages in a conversation |

---

## Judge Quick-Test Walkthrough

Once both servers are running (`http://localhost:3000` and `http://localhost:8000`):

1. **Create a Data Source**: Open **Data Sources** → click **Add data source** → enter a name, select a type, enter an endpoint label, and submit. Test the card menu to disconnect and reconnect it.
2. **Upload a Local CSV File**: Create a small UTF-8 CSV file locally, for example:

   ```csv
   Telemetry Time,Value
   2026-12-12T00:00:00Z,42
   ```

   Open **Transfers**, optionally select your data source, choose a destination label, select your CSV, and click **Upload / Transfer**. Note the recorded transfer ID and server-computed SHA-256 digest.
3. **Verify Integrity (Pass & Fail)**: Open **Integrity**, select that transfer, upload the exact same CSV, and click **Verify File** to see **Verified** (`Completed`). Re-run with an edited copy of the file to observe **Failed** (`Attention`).
4. **Run CSV Normalization**: Open **Data Pipeline**, select the `.csv` transfer in **Input transfer (CSV files only)**, and click **Run Pipeline**. Confirm `Completed`, processed row count, and generated `normalized_*.csv` filename in **Recent pipeline runs**. *(Files remain stored on the backend host; no UI file download or remote transfer occurs.)*
5. **Check Persistence & Swagger**: View updated KPIs on **Overview**, send a prompt on **Agnes AI** and refresh the page to confirm conversation persistence, and browse `http://localhost:8000/docs` to inspect all 21 API routes.

---

## Current MVP Limitations

- **No remote/cloud delivery or file download**: The transfer `destination` field is a metadata label only; uploaded files and normalized CSVs stay in managed backend local storage (`LINKERO_STORAGE_DIR`) with no UI/API file download route.
- **Generic CSV normalization only**: Supports UTF-8 comma-separated `.csv` files with matching column counts per row; does not perform satellite-specific telemetry decoding or unit conversion.
- **Demo responses in Agnes AI**: Conversations and messages persist in SQLite/PostgreSQL, but assistant replies are generated from predefined keyword rules in [`AgnesAI.tsx`](src/components/AgnesAI.tsx) rather than an LLM.
- **Illustrative dashboard visuals & placeholder chrome**: The **Overview** KPI cards and recent transfers reflect live database records, while the **Workspace activity** chart displays static sample data. The sidebar **Settings** item and top-bar status/search/notification controls are static UI elements.
- **No authentication or upload size caps**: Endpoints do not currently require authentication or enforce a request body size limit. Production deployments should configure `CORS_ORIGINS`, `NEXT_PUBLIC_API_URL`, persistent storage/database configuration, and access protection.

---

## Development Checks

Run frontend type-checking, linting, and production build checks from the repository root:

```bash
npx tsc --noEmit
npm run lint
npm run build
```

Run Python syntax compilation from `backend/`:

```bash
python -m py_compile checksum.py database.py storage.py pipeline.py main.py
```
