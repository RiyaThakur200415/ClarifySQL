# ClarifySQL

[https://github.com/RiyaThakur200415/ClarifySQL/actions/workflows/ci.yml/badge.svg]

An ambiguity-aware, voice-enabled **Text-to-SQL analytics assistant** built with **FastAPI, LangGraph, FAISS RAG, Google Gemini, React, and Neon PostgreSQL**.

Instead of blindly guessing on vague questions, ClarifySQL pauses to ask targeted multiple-choice follow-ups before generating, validating, and executing read-only SQL—complete with interactive charts, RFC-4180 CSV export, role-based access control (RBAC), an Admin Console, and permanent query audit logging.

- **Live App (Vercel):** [clarify-sql-bay.vercel.app](https://clarify-sql-bay.vercel.app)
- **Backend API Docs (Render Swagger UI):** [clarifysql-ejrz.onrender.com/docs](https://clarifysql-ejrz.onrender.com/docs)
- **Health Check:** [clarifysql-ejrz.onrender.com/health](https://clarifysql-ejrz.onrender.com/health)

*(Note: The backend runs on Render's Free tier, so the first request after 15 minutes of inactivity may take ~40–50 seconds to wake up.)*

---

## How It Works (Architecture & Workflow)

1. **Input (Text or Voice):** A user submits a question in English—or speaks in any language via the browser recorder (`VoiceRecorder.jsx`). Audio is sent to `/transcribe`, where Gemini detects the language, transcribes it, and translates it into a clean analytics question.
2. **Schema & Rule Retrieval (FAISS RAG):** ClarifySQL queries a FAISS vector index containing table schemas, column types, descriptions, and custom business rules so only relevant context enters the prompt.
3. **Ambiguity Detection & Clarification (LangGraph):** `clarifier.py` evaluates the question against retrieved context and conversation history.
   - Casual chat or write attempts (`DROP`, `DELETE`, `UPDATE`) return immediately with a safe reply.
   - Ambiguous questions (missing timeframe, unclear metric, or entity collisions like two cities named *Springfield*) trigger a **LangGraph interrupt**, presenting clickable options in the UI.
4. **SQL Generation, Validation & Execution:** Once clear, `sql_generator.py` writes SQLite SQL, validates it with `sqlglot`, injects `LIMIT 500` if missing, enforces RBAC table checks, and runs it against SQLite opened in physical read-only mode (`?mode=ro`) with a 5-second timeout.
5. **Audit Logging & Visualization:** Every `completed`, `error`, and `blocked_rbac` query attempt is permanently recorded in **Neon PostgreSQL (`audit_logs`)**, and the frontend renders KPI stat cards, swipeable tables, Bar/Line/Pie charts, collapsible SQL previews, and CSV export.

---

## Production Improvements & Engineering Updates (Before vs. After)

This project evolved from a working local prototype into a **live, production-architected, ₹0/month system**. Here is every major upgrade and *why* it was added:

| Area | Before (Initial Prototype) | After (Current Production Architecture) | Impact |
| --- | --- | --- | --- |
| **Auth & Permissions Storage** | Local `auth.db` SQLite file (wiped when Render's free container restarted) | **Neon PostgreSQL** (`psycopg[binary]`) via `DATABASE_URL`, with automatic local SQLite fallback | Users, roles, and permission changes survive every deploy and restart forever |
| **Analytics Tables on Boot** | Manual local `ecommerce.db` (Render booted with 0 tables) | Idempotent auto-seed in `startup_event()` checking for `orders`, calling `create_ecommerce_db()` + `build_faiss_index()` | Default 7 tables and FAISS index rebuild cleanly on fresh boots without overwriting existing data |
| **Query Safety & Runaway Protection** | Prompt guard + `sqlglot` AST check + `?mode=ro` | Added **auto `LIMIT 500`** via `sqlglot` AST and **5-second query timeout** via `set_progress_handler` + `finally: conn.close()` | Stops `"show all rows"` queries and slow joins from freezing RAM or leaking DB connections |
| **Upload Guardrails** | Checked `.csv` extension and non-empty audio only | Added **10 MB CSV limit**, **5 MB audio limit**, and **strict audio MIME-type whitelist** (`413` / `400` responses) | Protects Render's 512 MB RAM and prevents accidental Gemini API quota spikes |
| **Auditability & Observability** | `latency_ms` and `retries` disappeared after page refresh | Permanent **`audit_logs`** table in Neon recording user, role, question, SQL, status (`completed` / `error` / `blocked_rbac`), latency, row count, and errors | Full accountability trail for Admins—including blocked unauthorized table queries |
| **Admin Console** | Table permission toggle modal only | 3-tab **Admin Console** (`Permissions` \| `Users` \| `Audit Logs`) with live role changes (`PATCH /admin/users/{id}/role`) and self-demotion guard | Admins can manage teammates and inspect every query directly in the UI |
| **Cross-Device Responsiveness** | Desktop-only fixed sidebar and unscrollable tables/modals | Slide-in mobile drawer, `h-dvh` layout, compact responsive header, `overflow-x-auto` tables/modals, stacked chart headers, scrollable pie legends | Clean usability across phones, tablets, laptops, and desktops |
| **Chart Scaling Fix** | Year columns (like `batch_year = 2026`) squashed smaller metrics (`cgpa`) on the Y-axis | Excluded `year` and `*_year` columns from chartable metrics and capped chart rendering at `<= 20` rows | Accurate, readable charts for uploaded datasets |
| **DevOps, Health & CI** | Direct pushes to `main` with no container config or automated checks | Added **`GET /health`**, portable **`backend/Dockerfile`**, and **GitHub Actions CI** (`.github/workflows/ci.yml`) | Runs Python syntax checks + Vite production build automatically on every push |

---

## Core Features

- **Ambiguity-Aware Clarification:** Resolves missing parameters, ambiguous metrics, and entity collisions via interactive multiple-choice cards before executing SQL.
- **Multilingual Voice-to-SQL:** Detects language, transcribes, and translates spoken analytics queries in the browser.
- **FAISS RAG Context:** Dynamically indexes database tables and business definitions for accurate schema grounding.
- **Smart Data Visualization:** Single-row KPI cards, swipeable tables, Bar/Line/Pie (donut) charts with Recharts, collapsible SQL preview with copy, pinned queries (persisted in `localStorage`), and RFC-4180 CSV export.
- **Dynamic CSV Uploads & Custom Business Rules:** Analysts and Admins can upload `.csv` files (auto-typed and indexed into FAISS) and add/delete custom business definitions from the sidebar.
- **Role-Based Access Control (RBAC):** JWT authentication + `bcrypt` password hashing with live table-level checks via `sqlglot` AST parsing.

---

## Security & Defense-in-Depth

1. **LLM Prompt Guard (`clarifier.py`):** Immediately refuses write/destructive requests (`INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`) as read-only chat replies.
2. **AST Validation (`sql_generator.py`):** `sqlglot` parses the generated query, confirms a single `SELECT` / `UNION` statement, blocks forbidden AST nodes, and injects `LIMIT 500` if absent.
3. **Physical Read-Only DB Lock:** Opens SQLite with `sqlite3.connect("file:...?mode=ro", uri=True)` so writes are physically impossible at the database driver level.
4. **Live RBAC Enforcement (`auth.py`):** Every generated SQL query is parsed with `sqlglot` to block restricted tables for the user's role—returning HTTP `403` and logging a `blocked_rbac` row in `audit_logs`.
5. **Query Timeout & Upload Limits:** 5-second execution abort, 10 MB CSV limit, 5 MB audio limit, and audio MIME-type validation.
6. **Secret & CORS Hygiene:** `GEMINI_API_KEY`, `JWT_SECRET`, `DATABASE_URL`, and `FRONTEND_URL` are managed strictly via environment variables (never committed to Git).

---

## API Reference

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Lightweight uptime check for monitors & Render |
| `POST` | `/auth/register` | Public | Create a new account (defaults to `viewer`) |
| `POST` | `/auth/login` | Public | Authenticate and receive a JWT access token |
| `GET` | `/auth/me` | Authenticated | Return current signed-in user profile |
| `GET` | `/schema` | Authenticated | Return role-filtered tables and business rules |
| `POST` | `/ask` | Authenticated | Run a question (returns result, chat reply, or clarification) |
| `POST` | `/clarify` | Authenticated | Resume an interrupted LangGraph thread with user choices |
| `POST` | `/transcribe` | Authenticated | Transcribe & translate voice audio (max 5 MB) |
| `POST` | `/upload-csv` | `analyst`, `admin` | Import a CSV file (max 10 MB) into SQLite + FAISS |
| `DELETE` | `/table/{table_name}` | `admin` | Delete a custom uploaded table |
| `POST` | `/rules` | `analyst`, `admin` | Add a custom business rule and rebuild FAISS index |
| `DELETE` | `/rules/{rule_index}` | `analyst`, `admin` | Delete a custom business rule |
| `GET` | `/admin/permissions` | `admin` | View role-to-table permission matrix |
| `PATCH` | `/admin/permissions` | `admin` | Toggle table access for `viewer` or `analyst` |
| `GET` | `/admin/users` | `admin` | List all users (without password hashes) |
| `PATCH` | `/admin/users/{user_id}/role` | `admin` | Update a user's role (blocks self-demotion) |
| `GET` | `/admin/audit-logs` | `admin` | Fetch recent SQL executions & blocked RBAC attempts |

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React, Vite, Tailwind CSS, Recharts, Lucide Icons (**Vercel**) |
| **Backend** | FastAPI, Uvicorn, Pydantic (**Render**) |
| **AI & Agent Workflow** | Google Gemini (`gemini-3.5-flash-lite`), LangGraph, `google-genai` |
| **RAG & SQL Security** | FAISS (`faiss-cpu`), NumPy, `sqlglot` |
| **Databases** | **Neon PostgreSQL** (`psycopg[binary]`) for auth, RBAC & audit logs + SQLite fallback; SQLite (read-only analytics DB) |
| **Authentication** | PyJWT, `bcrypt`, `HTTPBearer`, CORS allowlist |
| **DevOps & CI** | Docker (`backend/Dockerfile`), GitHub Actions (`.github/workflows/ci.yml`) |

---

## Demo Accounts

Quick Demo Role buttons are available directly on the sign-in screen:

| Role | Email | Password | Access |
| --- | --- | --- | --- |
| **Viewer** | `viewer@clarifysql.dev` | `viewer123` | Read-only queries (`customers` & `payments` restricted by default) |
| **Analyst** | `analyst@clarifysql.dev` | `analyst123` | Queries + CSV uploads + custom business rules |
| **Admin** | `admin@clarifysql.dev` | `admin123` | Full access + table deletion + Admin Console (Permissions, Users, Audit Logs) |

---

## Evaluation Benchmark

Tested with `backend/evaluate.py` (**20/20 — 100.0%** accuracy):
- Ambiguous clarification detection: **5/5**
- Clear SQL generation & execution: **7/7**
- Safety / read-only blocking: **4/4**
- Casual chat routing: **4/4**

---

## Local Setup

### 1. Backend
```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn main:app --reload
```

Create `backend/.env`:
```env
GEMINI_API_KEY=your_gemini_api_key
JWT_SECRET=your_random_secret_string
DATABASE_URL=postgresql://...   # Optional: omit to use local auth.db (SQLite)
FRONTEND_URL=http://localhost:5173
```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```

*(Optional)* Create `frontend/.env` to point to a custom backend URL (defaults to `http://127.0.0.1:8000`):
```env
VITE_API_URL=[http://127.0.0.1:8000](http://127.0.0.1:8000)
```

---

## Project Structure

```text
ClarifySQL/
├── .github/workflows/ci.yml     # Automated backend & frontend CI checks
├── backend/
│   ├── Dockerfile               # Portable Python 3.12 container
│   ├── main.py                  # FastAPI routes, CORS, upload limits, auto-seed, /health
│   ├── auth.py                  # Dual-engine Postgres/SQLite auth, RBAC, users & audit logs
│   ├── evaluate.py              # 20-case evaluation benchmark
│   ├── db/
│   │   ├── setup_db.py          # Default 7-table e-commerce seed script
│   │   ├── csv_loader.py        # Dynamic CSV -> SQLite importer
│   │   └── schema_loader.py     # Schema metadata & business definitions
│   ├── engine/
│   │   ├── graph.py             # LangGraph workflow with clarification interrupts
│   │   ├── clarifier.py         # Ambiguity detection & prompt safety guard
│   │   ├── sql_generator.py     # SQL generation, sqlglot LIMIT 500, mode=ro & 5s timeout
│   │   └── llm_utils.py         # Retry & rate-limit backoff helper
│   └── rag/
│       └── faiss_retriever.py   # FAISS vector index for schema & rule retrieval
└── frontend/
    └── src/
        ├── App.jsx              # Responsive layout, mobile drawer, chat & API wiring
        └── components/
            ├── AuthScreen.jsx         # Sign-in, registration & demo role switcher
            ├── SchemaSidebar.jsx      # Tables, CSV upload, rules & pinned queries
            ├── ResultCard.jsx         # KPIs, swipeable tables, charts & CSV export
            ├── PermissionsModal.jsx   # Admin Console (Permissions, Users, Audit Logs)
            └── VoiceRecorder.jsx      # Browser audio recorder for /transcribe
```

---

## Future Enterprise Roadmap

Planned next steps for full multi-organization SaaS scale:
- Move analytics/CSV tables from SQLite to managed PostgreSQL with a dedicated `SELECT`-only DB user.
- Persist custom business rules, chat threads, and pinned queries in Postgres instead of memory / `localStorage`.
- Add `organization_id` multi-tenancy with Row-Level Security (RLS), SSO (Google/Microsoft), and `HttpOnly` refresh cookies.
- Store raw uploaded CSVs and audio files in object storage (Cloudflare R2 / AWS S3).
- Add Alembic migrations, per-user rate limiting (`slowapi`), Sentry error tracking, and always-on container hosting.