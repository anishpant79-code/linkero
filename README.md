# LinkerO

LinkerO is a satellite-data interoperability and communication-reliability MVP built for the Code Red 2026 hackathon. It provides a unified workspace for registering data sources, ingesting local files into managed backend storage, verifying file integrity with server-side SHA-256 checksums, running CSV format normalization pipelines, and tracking operational metrics.

---

## Current MVP Features

- **Overview Dashboard**: Displays live backend counts for connected data sources, recorded transfers, integrity verification rate, delivery success, and recent transfers, alongside an illustrative workspace activity chart.
- **Data Source Management**: Create, list, disconnect, reconnect, and delete data sources (`Satellite`, `Ground Station`, `External API`) backed by SQLite.
- **File Uploads & Managed Storage**: Upload local files through `multipart/form-data`, link them to an optional registered data source and destination label, store them safely in a controlled backend directory with generated filenames, and record file size and SHA-256 checksums.
- **CSV Normalization Pipeline**: Select an uploaded CSV transfer and run standard-library `csv` normalization (UTF-8 validation, header trimming/lowercasing/space-to-underscore conversion, field whitespace trimming, and blank-row skipping), saving a separate normalized CSV output and recording run history (`Running`, `Completed`, `Failed`, and processed row count).
- **SHA-256 Integrity Verification**: Upload a local file against an existing transfer record so the backend streams the file in chunks, calculates its SHA-256 digest via `hashlib`, compares it against the transfer's expected checksum, records `Verified` or `Failed`, and updates transfer status (`Completed` or `Attention`).
- **Agnes AI Conversation History**: Persists conversations and messages in SQLite. **Note:** Agnes AI currently returns predefined demo responses and is **not** connected to a live LLM.

---

## Technology Stack

### Frontend
- **Next.js** `16.5.1` (App Router, Turbopack)
- **React** `19.3.1` & **TypeScript** `^5`
- **Tailwind CSS** `^4.3.5` (`@tailwindcss/postcss`)
- **lucide-react** `^1.89.0`

### Backend
- **Python** (`3.12+` recommended; tested on `3.14.10`)
- **FastAPI** `0.167.0`
- **Uvicorn** `0.56.0`
- **python-multipart** `0.0.34`
- **SQLite** (`sqlite3` standard library)
- **Python standard library** (`hashlib`, `csv`, `tempfile`, `hmac`, `pathlib`)

---

## Project Structure

```text
linkero/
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
│   │   ├── AgnesAI.tsx         # Demo assistant UI with SQLite conversation persistence
│   │   ├── DataPipeline.tsx    # CSV normalization trigger & run history UI
│   │   ├── DataSources.tsx     # Data source CRUD UI
│   │   ├── Integrity.tsx       # SHA-256 file upload verification UI & validation activity
│   │   └── Transfers.tsx       # File upload/transfer ingestion UI & activity list
│   └── lib/
│       └── api.ts              # Shared fetch wrapper (supports JSON & FormData)
└── backend/
    ├── main.py                 # FastAPI app, CORS configuration, and API endpoints
    ├── database.py             # SQLite connection, table initialization, and migrations
    ├── storage.py              # Managed transfer upload & pipeline output storage helpers
    ├── checksum.py             # Chunked SHA-256 calculation and temp-file cleanup
    ├── pipeline.py             # Standard-library CSV validation and normalization processor
    └── requirements.txt        # Direct backend Python dependencies
```

Runtime-only artifacts (excluded from Git): `backend/.venv/`, `backend/__pycache__/`, `backend/linkero.db`, `backend/storage/transfers/`, and `backend/storage/pipeline_outputs/`.

---

## Prerequisites

- **Node.js** (LTS `20+` recommended) and **npm**
- **Python** (`3.12+` recommended; project tested on Python `3.14.10`)
- **Git**

---

## Local Setup

Run the frontend and backend in **two separate terminals**.

### 1. Clone the repository

```bash
git clone <your-private-repo-url>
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
  *(If PowerShell execution policy blocks activation, you can invoke `.venv\Scripts\python.exe` directly for the `pip` and `uvicorn` commands below.)*

Install dependencies and start FastAPI:

```bash
python -m pip install -r requirements.txt
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

- Backend API: `http://localhost:8000`
- Interactive Swagger docs: `http://localhost:8000/docs`

### 3. Start the Frontend (Terminal 2)

From the repository root:

```bash
npm install
npm run dev
```

- Frontend UI: `http://localhost:3000`

---

## Environment Variables

All environment variables have local-development fallbacks and are optional when running locally on default ports. Do not commit real `.env` files to Git.

| Variable | Side | Default (Local Dev) | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | Frontend | `http://localhost:8000` | Base URL of the FastAPI backend (omit trailing slash). Inlined at Next.js build time for production deployments. |
| `CORS_ORIGINS` | Backend | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated list of allowed frontend origins for browser CORS requests. |
| `DATABASE_PATH` | Backend | `backend/linkero.db` | Path to the SQLite database file (parent directories are created automatically). Set to a persistent volume path in deployment. |
| `LINKERO_STORAGE_DIR` | Backend | `backend/storage` | Root directory for managed file storage (`transfers/` and `pipeline_outputs/`). Set to a persistent volume path in deployment. |

### Safe Local Development Examples

Frontend (`.env.local` in repository root):

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

Backend (environment variables or `.env` loaded in your shell):

```env
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
DATABASE_PATH=./linkero.db
LINKERO_STORAGE_DIR=./storage
```

---

## Data Storage

- **SQLite Database** (`backend/linkero.db` by default): Automatically initialized on backend startup with `data_sources`, `pipeline_runs`, `transfers`, `integrity_checks`, `conversations`, and `chat_messages` tables.
- **Managed File Storage** (`backend/storage/` by default):
  - `transfers/`: Stores uploaded files using generated UUID filenames while preserving sanitized display filenames in SQLite.
  - `pipeline_outputs/`: Stores normalized CSV outputs separately so original uploaded files are never overwritten.
- Both `*.db` files and `backend/storage/` are ignored by `.gitignore` and are **not** committed to Git. Each teammate starts with a clean local database and storage folder when cloning.

---

## Current MVP Limitations

- **No remote/cloud delivery**: The transfer `destination` field is a metadata label; uploaded files remain in managed local backend storage (`backend/storage/transfers/`).
- **Generic CSV normalization only**: The pipeline supports UTF-8 comma-separated `.csv` files and performs header/whitespace normalization and blank-row skipping, not satellite-specific scientific telemetry decoding or unit conversion.
- **No live LLM in Agnes AI**: Conversations persist in SQLite, but assistant replies use predefined demonstration responses.
- **Illustrative Overview chart**: The Overview `Workspace activity` chart uses static sample series; summary cards and recent transfers reflect live database records.
- **No authentication or upload size caps**: Endpoints do not currently require authentication or enforce a request body size limit. Production deployment requires configuring persistent backend disk storage, CORS origins, `NEXT_PUBLIC_API_URL`, and appropriate access protection.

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
