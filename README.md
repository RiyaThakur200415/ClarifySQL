# ClarifySQL

[https://github.com/RiyaThakur200415/ClarifySQL/actions/workflows/ci.yml/badge.svg]

**ClarifySQL** is a full-stack, multi-tenant, ambiguity-aware, voice-enabled **Text-to-SQL analytics assistant** built with **FastAPI, LangGraph, FAISS RAG, Gemini, React/Vite, and Neon PostgreSQL**—deployed live at **₹0/month**.

Instead of blindly guessing on vague questions like *"Who are our best customers?"*, ClarifySQL detects ambiguity, asks concise multiple-choice follow-ups, validates every generated SQL query through an AST guardrail (`sqlglot`), executes it against a physically read-only SQLite database, and renders interactive tables, KPI cards, and charts in both **Light** and **Dark** mode.

## Live Demo

- **Frontend (Vercel):** https://clarify-sql-bay.vercel.app
- **Backend API (Render):** https://clarifysql-ejrz.onrender.com
- **Swagger API Docs:** https://clarifysql-ejrz.onrender.com/docs
- **Health Check:** https://clarifysql-ejrz.onrender.com/health

*(Note: The Render free tier sleeps after 15 minutes of inactivity, so the first request may take ~40–50 seconds to wake up.)*

### Demo Accounts (`Demo Corp` · Join Code: `DEMO-2026`)

| Role | Email | Password | Access |
| :--- | :--- | :--- | :--- |
| **Viewer** | `viewer@clarifysql.dev` | `viewer123` | Read-only queries (`customers` & `payments` blocked by default) |
| **Analyst** | `analyst@clarifysql.dev` | `analyst123` | Queries + CSV uploads + custom business rules |
| **Admin** | `admin@clarifysql.dev` | `admin123` | Full access + table deletion + Admin Console + Company Profile editing |

You can also click **Create Account → New Workspace** to spin up your own isolated company workspace as an **Admin**.

---

## Key Features

### Ambiguity-Aware AI & Analytics Engine
- **LangGraph Stateful Workflow:** Evaluates intent, routes casual greetings to chat, and pauses mid-graph with interactive multiple-choice clarification cards whenever a question is ambiguous.
- **Multi-Turn Follow-Ups & Self-Correction:** Uses the last 3 conversation turns for follow-up queries and retries automatically if SQL execution hits an error.
- **FAISS Semantic RAG:** Embeds table schemas and business definitions via Gemini embeddings so only relevant context reaches the LLM prompt.
- **Multilingual Voice Input:** Records spoken questions in any language, transcribes and translates them via `gemini-3.5-flash-lite`, and submits the analytics query directly.
- **Interactive Results & Auto-Charting:** Execution trace strip (`sqlglot Verified`, FAISS table count, latency, self-correction badge), single-row KPI cards, collapsible SQL preview with copy button, RFC-4180 CSV export, swipeable tables, and **Bar / Line / Donut Pie** charts.
- **Dynamic CSV Uploads & Business Rules:** Analysts and Admins can upload `.csv` files and add custom business rules that are indexed live into FAISS.

### Multi-Tenant Workspaces & Team Collaboration
- **Isolated Company Workspaces (`org_id`):** Sign up to either **Create a New Workspace** (creator becomes `admin` with a unique invite code such as `ACME-4F9K`) or **Join an Existing Workspace** using a join code (joins as `viewer`). All `users`, `role_permissions`, `audit_logs`, and `shared_queries` are strictly scoped by `org_id`.
- **Executive Company Profile Page:** Click the round **Workspace Avatar** in the top-right corner to view company details, live stats (team members, accessible tables, logged queries), and the invite code. Admins can edit profile details and upload a logo (≤ 200 KB) or paste an image URL—persisted permanently in **Neon PostgreSQL**.
- **3-Tab Admin Console:** Manage live table RBAC permissions (**Permissions**), change roles, copy the invite code, or directly add teammates (**Users**), and inspect color-coded query execution history (**Audit Logs**).
- **Workspace Query Sharing API:** Backend endpoints (`/queries/shared`) allow teammates inside the same workspace to store and share useful queries without exposing them to other companies.

### Cross-Device UI & Theming
- **Light / Dark Mode:** Class-based Tailwind CSS v4 theme toggle persisted in `localStorage`, with live **Recharts SVG theme syncing** (`MutationObserver`) so gridlines, axis ticks, hover cursors, and tooltips adapt cleanly across every screen.
- **Responsive Design:** Dynamic viewport height (`h-dvh`), slide-in mobile drawer navigation, horizontally scrollable tables, and compact mobile-friendly headers and modals.

---

## Evolution: Prototype to Production

| Area | Earlier Prototype | Current Production Version |
| :--- | :--- | :--- |
| **Data & Persistence** | Local SQLite `auth.db` wiped on restarts | Dual-engine **Neon PostgreSQL** (`DATABASE_URL`) with local SQLite fallback and auto-seeding on Render boot |
| **Tenancy & Access** | Single shared workspace | **Multi-Tenant Workspaces** (`organizations` table, `org_id` in JWT, `Create` / `Join with Code` signup) |
| **Company Identity** | No workspace profile view | **Company Profile Page** with persistent logo upload/URL, live KPIs, and Admin inline editing |
| **Team Management** | Manual DB inserts only | Shareable **Invite Code** (1-click copy), Admin **Add Teammate** form (`POST /admin/users`), and `/queries/shared` API |
| **Admin Governance** | Basic permission toggles | **3-Tab Admin Console** (`Permissions` \| `Users` \| `Audit Logs`) with self-demotion guard |
| **AI & Upload Guardrails** | Basic prompt instructions | Read-only SQLite URI (`?mode=ro`), `sqlglot` AST checks + `LIMIT 500`, 5s timeout, 10 MB CSV / 5 MB audio / 200 KB logo caps |
| **UI & Polish** | Light-only desktop view | **Light / Dark Mode** with live Recharts SVG theming and full mobile responsiveness |
| **DevOps & CI/CD** | Manual local runs | `backend/Dockerfile` (`python:3.12-slim`), **GitHub Actions CI**, and `/health` endpoint |

---

## Security & Reliability Guardrails

- **Authentication:** JWT Bearer tokens (`HS256`, 24h expiry) stamped with `org_id` and `org_name`, plus `bcrypt` password hashing.
- **Tenant & Role RBAC:** Strict `org_id` scoping across every database query and `sqlglot` AST table-permission checks before returning results.
- **Safe Automatic Migrations:** Idempotent startup schema checks upgrade both PostgreSQL and SQLite tables safely (including migrating `role_permissions` to `UNIQUE(org_id, role, table_name)`).
- **Defense-in-Depth SQL Execution:** Physical read-only SQLite URI (`?mode=ro`), AST-injected `LIMIT 500`, and a 5-second `set_progress_handler` query timeout.
- **Upload Limits:** `MAX_CSV_BYTES = 10 MB`, `MAX_AUDIO_BYTES = 5 MB` with audio MIME-type whitelist, and `≤ 200 KB` inline company logo cap.
- **Audit Logging:** Every `completed`, `error`, and `blocked_rbac` query is persisted permanently in **Neon PostgreSQL**.

---

## Tech Stack

- **Frontend:** React, Vite, Tailwind CSS v4, Recharts, Lucide Icons
- **Backend:** FastAPI, Uvicorn, LangGraph, `google-genai` (`gemini-3.5-flash-lite`), `sqlglot`, `PyJWT`, `bcrypt`
- **AI / Retrieval:** FAISS (`faiss-cpu`), NumPy, Gemini Embeddings
- **Databases:** Neon PostgreSQL (`psycopg[binary]`) for auth, workspaces, RBAC, shared queries & audit logs (with local SQLite fallback); SQLite (`ecommerce.db`) for analytics data
- **Deployment & CI:** Render (backend), Vercel (frontend), Docker, GitHub Actions

---

## API Reference

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Lightweight uptime / Render health check |
| `POST` | `/auth/register` | Public | Register and create a workspace (`org_name`) or join one (`join_code`) |
| `POST` | `/auth/login` | Public | Authenticate and return JWT with `org_id` & `org_name` |
| `GET` | `/auth/me` | Authenticated | Return current user and workspace invite code |
| `GET` | `/workspace` | Authenticated | Fetch company profile details & live workspace stats |
| `PATCH` | `/workspace` | Admin | Update company name, logo, industry, website, contact email & description |
| `GET` | `/schema` | Authenticated | Return visible tables (filtered by org RBAC) & business rules |
| `POST` | `/ask` | Authenticated | Run LangGraph Text-to-SQL pipeline |
| `POST` | `/clarify` | Authenticated | Resume graph with clarification answers |
| `POST` | `/transcribe` | Authenticated | Transcribe & translate multilingual audio (≤ 5 MB) |
| `POST` | `/upload-csv` | Analyst / Admin | Upload CSV (≤ 10 MB) into SQLite and re-index FAISS |
| `DELETE` | `/table/{table_name}` | Admin | Delete a custom uploaded CSV table |
| `POST` | `/rules` | Analyst / Admin | Add a custom business definition and re-index FAISS |
| `DELETE` | `/rules/{rule_index}` | Analyst / Admin | Remove a custom business definition |
| `GET` | `/queries/shared` | Authenticated | List queries shared within the caller's workspace |
| `POST` | `/queries/shared` | Authenticated | Share a query with teammates in the same workspace |
| `DELETE` | `/queries/shared/{query_id}` | Authenticated | Delete a shared query inside the caller's workspace |
| `GET` | `/admin/permissions` | Admin | Fetch workspace RBAC permission matrix |
| `PATCH` | `/admin/permissions` | Admin | Update role access to a table inside the workspace |
| `GET` | `/admin/users` | Admin | List workspace users & invite code |
| `POST` | `/admin/users` | Admin | Directly add a teammate into the admin's workspace |
| `PATCH` | `/admin/users/{user_id}/role` | Admin | Update a teammate's role (with self-demotion guard) |
| `GET` | `/admin/audit-logs` | Admin | Fetch recent query execution & RBAC logs (`limit` 1–200) |

---

## Evaluation Benchmark

Evaluated with `backend/evaluate.py` across 20 test cases (`backend/eval_results.json`):
- **Overall:** **20 / 20 (100.0%)**
  - Ambiguous detection: `5/5`
  - Clear SQL generation: `7/7`
  - Safety guardrails: `4/4`
  - Conversational chat routing: `4/4`

---

## Local Setup

### 1. Backend
```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
```
Create `backend/.env`:
```env
GEMINI_API_KEY=your_gemini_api_key
JWT_SECRET=your_random_secret
FRONTEND_URL=http://localhost:5173
# Optional: leave blank to use local SQLite auth.db instead of Neon Postgres
DATABASE_URL=
```
Start the API server:
```bash
uvicorn main:app --reload
```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
Optional `frontend/.env`:
```env
VITE_API_URL=[http://127.0.0.1:8000](http://127.0.0.1:8000)
```

### 3. Docker (Backend)
```bash
cd backend
docker build -t clarifysql-backend .
docker run -p 8000:8000 --env-file .env clarifysql-backend
```

---

## Future Enhancements (Next Scale)

- **Per-Tenant Analytics Isolation:** Split `ecommerce.db`, uploaded CSVs, and FAISS indexes into per-organization storage (`orgs/<org_id>/`) so custom datasets are isolated per company.
- **PostgreSQL Connection Pooling:** Swap per-request `psycopg.connect()` calls for `psycopg_pool.ConnectionPool` to reduce handshake latency under concurrent load.
- **Query & Embedding Caching (Redis):** Cache normalized questions and FAISS results with a short TTL to lower Gemini API usage and speed up repeat queries.
- **Rate Limiting & SSE Streaming:** Add per-org rate limits (`slowapi`) and stream LangGraph progress steps (*Searching → Clarifying → Generating SQL*) for faster perceived latency.
- **Automated Testing & Object Storage:** Add `pytest` RBAC/guardrail tests to GitHub Actions and move uploaded logos/CSVs to S3-compatible object storage (e.g., Cloudflare R2).