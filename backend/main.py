import os
import sqlite3
import time
import uuid
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from google.genai import types
from langgraph.types import Command
from pydantic import BaseModel

from auth import (
    DEFAULT_ORG_NAME,
    add_shared_query,
    check_sql_table_permissions,
    create_access_token,
    create_organization,
    create_user,
    delete_shared_query,
    get_all_table_permissions,
    get_all_users,
    get_blocked_tables_for_role,
    get_current_user,
    get_organization_by_id,
    get_organization_by_join_code,
    get_recent_audit_logs,
    get_shared_queries,
    get_user_by_email,
    init_auth_db,
    log_audit_event,
    require_role,
    set_table_permission,
    update_organization_profile,
    update_user_role,
    verify_password,
)
from db.csv_loader import import_csv_to_sqlite
from db.schema_loader import BUSINESS_DEFINITIONS, TABLE_DESCRIPTIONS, get_schema_documents
from db.setup_db import create_ecommerce_db
from engine.graph import clarify_graph
from engine.llm_utils import generate_with_retry
from rag.faiss_retriever import build_faiss_index

load_dotenv()
BUILTIN_RULE_COUNT = len(BUSINESS_DEFINITIONS)

# Hard upload guardrails to protect server RAM and Gemini API quota
MAX_CSV_BYTES = 10 * 1024 * 1024     # 10 MB
MAX_AUDIO_BYTES = 5 * 1024 * 1024    # 5 MB
ALLOWED_AUDIO_TYPES = {
    "audio/webm",
    "audio/wav",
    "audio/mpeg",
    "audio/mp3",
    "audio/mp4",
    "audio/ogg",
}

app = FastAPI(title="ClarifySQL API")


@app.on_event("startup")
def startup_event():
    init_auth_db()

    # Auto-seed the default e-commerce tables if ecommerce.db is missing or empty
    db_path = "ecommerce.db"
    needs_seed = not os.path.exists(db_path)
    if not needs_seed:
        conn = sqlite3.connect(db_path)
        cur = conn.cursor()
        cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='orders'")
        needs_seed = cur.fetchone() is None
        conn.close()

    if needs_seed:
        create_ecommerce_db(db_path)
        build_faiss_index()


# Allow local Vite dev server + production Vercel frontend
FRONTEND_URL = os.getenv("FRONTEND_URL", "").strip()
allowed_origins = ["http://localhost:5173", "http://127.0.0.1:5173"]
if FRONTEND_URL:
    allowed_origins.append(FRONTEND_URL.rstrip("/"))

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class RegisterRequest(BaseModel):
    username: str
    email: str
    password: str
    org_name: str | None = None
    join_code: str | None = None


class LoginRequest(BaseModel):
    email: str
    password: str


class PermissionUpdateRequest(BaseModel):
    role: str
    table_name: str
    allowed: bool


class UserRoleUpdateRequest(BaseModel):
    role: str


class AddTeammateRequest(BaseModel):
    username: str
    email: str
    password: str
    role: str = "viewer"


class SharedQueryRequest(BaseModel):
    question: str


class WorkspaceUpdateRequest(BaseModel):
    name: str | None = None
    logo_url: str | None = None
    industry: str | None = None
    website: str | None = None
    description: str | None = None
    contact_email: str | None = None


class AskRequest(BaseModel):
    question: str
    thread_id: str | None = None
    history: list[dict] = []


class ClarificationAnswer(BaseModel):
    question: str
    answer: str


class ClarifyRequest(BaseModel):
    thread_id: str
    answers: list[ClarificationAnswer]


class RuleRequest(BaseModel):
    title: str
    definition: str


class TranscriptionResult(BaseModel):
    detected_language: str
    original_transcript: str
    english_text: str


def _format_graph_response(
    result: dict,
    thread_id: str,
    latency_ms: int | None = None,
    user_role: str = "viewer",
    user: dict | None = None,
    question: str = "",
) -> dict:
    if "__interrupt__" in result:
        payload = result["__interrupt__"][0].value
        return {
            "status": "needs_clarification",
            "thread_id": thread_id,
            "reason": payload["reason"],
            "questions": payload["questions"],
            "matched_tables": payload.get("matched_tables", []),
        }

    if result.get("status") == "chat":
        return {
            "status": "chat",
            "thread_id": thread_id,
            "reply": result.get("chat_reply", "Hello! How can I help you today?"),
        }

    sql = result.get("sql", "")
    org_id = user.get("org_id", 1) if user else 1
    if sql:
        try:
            check_sql_table_permissions(sql, user_role, org_id=org_id)
        except HTTPException as exc:
            log_audit_event(
                user=user,
                question=question,
                sql_query=sql,
                status="blocked_rbac",
                latency_ms=latency_ms,
                retries=result.get("retries", 0),
                error_message=str(exc.detail),
            )
            raise

    rows = result.get("rows", [])
    error = result.get("error")
    log_audit_event(
        user=user,
        question=question,
        sql_query=sql,
        status="error" if error else "completed",
        row_count=len(rows),
        latency_ms=latency_ms,
        retries=result.get("retries", 0),
        error_message=error,
    )

    return {
        "status": "completed",
        "thread_id": thread_id,
        "matched_tables": result.get("matched_tables", []),
        "sql": sql,
        "explanation": result.get("explanation", ""),
        "columns": result.get("columns", []),
        "rows": rows,
        "error": error,
        "latency_ms": latency_ms,
        "retries": result.get("retries", 0),
    }


@app.get("/health")
def health_check():
    """Lightweight endpoint for uptime monitors and Render health checks."""
    return {"status": "ok"}


@app.post("/auth/register")
def register(req: RegisterRequest):
    username = req.username.strip()
    email = req.email.strip().lower()
    if not username or not email or len(req.password) < 6:
        raise HTTPException(
            status_code=400,
            detail="Username, valid email, and password (6+ chars) are required.",
        )

    if get_user_by_email(email):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    org_name_input = (req.org_name or "").strip()
    join_code_input = (req.join_code or "").strip()

    if org_name_input and join_code_input:
        raise HTTPException(
            status_code=400,
            detail="Provide either a new workspace name or a join code, not both.",
        )

    if org_name_input:
        org = create_organization(org_name_input)
        role = "admin"
    elif join_code_input:
        org = get_organization_by_join_code(join_code_input)
        if not org:
            raise HTTPException(
                status_code=404,
                detail="Invalid workspace join code. Please check with your admin.",
            )
        role = "viewer"
    else:
        org = get_organization_by_id(1) or {
            "id": 1,
            "name": DEFAULT_ORG_NAME,
            "join_code": "DEMO-2026",
        }
        role = "viewer"

    user = create_user(username, email, req.password, role, org_id=org["id"])
    user["org_name"] = org["name"]
    user["join_code"] = org["join_code"]

    token = create_access_token(
        user["id"],
        user["email"],
        user["role"],
        user["username"],
        org_id=org["id"],
        org_name=org["name"],
    )
    return {"access_token": token, "token_type": "bearer", "user": user}


@app.post("/auth/login")
def login(req: LoginRequest):
    email = req.email.strip().lower()
    row = get_user_by_email(email)

    if not row or not verify_password(req.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    org_id = row.get("org_id", 1)
    org_name = row.get("org_name", DEFAULT_ORG_NAME)
    user = {
        "id": row["id"],
        "org_id": org_id,
        "org_name": org_name,
        "join_code": row.get("join_code", ""),
        "username": row["username"],
        "email": row["email"],
        "role": row["role"],
    }
    token = create_access_token(
        user["id"],
        user["email"],
        user["role"],
        user["username"],
        org_id=org_id,
        org_name=org_name,
    )
    return {"access_token": token, "token_type": "bearer", "user": user}


@app.get("/auth/me")
def get_me(current_user: dict = Depends(get_current_user)):
    org = get_organization_by_id(current_user["org_id"])
    user = {
        **current_user,
        "join_code": org["join_code"] if org else "",
    }
    return {"user": user}


@app.get("/workspace")
def get_workspace_profile(current_user: dict = Depends(get_current_user)):
    """Return company profile details + live workspace stats scoped to the caller's org."""
    org_id = current_user["org_id"]
    org = get_organization_by_id(org_id)
    if not org:
        raise HTTPException(status_code=404, detail="Workspace not found.")

    # Only admins receive the shareable invite code
    workspace = {**org}
    if current_user["role"] != "admin":
        workspace["join_code"] = ""

    members = get_all_users(org_id=org_id)
    logs = get_recent_audit_logs(limit=200, org_id=org_id)
    tables = get_schema_documents()
    blocked = get_blocked_tables_for_role(current_user["role"], org_id=org_id)
    visible_tables = [
        t for t in tables
        if t.get("table_name", t.get("name", "")).lower() not in blocked
    ]

    return {
        "workspace": workspace,
        "stats": {
            "member_count": len(members),
            "table_count": len(visible_tables),
            "query_count": len(logs),
        },
    }


@app.patch("/workspace")
def update_workspace(
    req: WorkspaceUpdateRequest,
    current_user: dict = Depends(require_role("admin")),
):
    """Allow an Admin to update their company's profile photo and details."""
    if req.name is not None and not req.name.strip():
        raise HTTPException(status_code=400, detail="Workspace name cannot be empty.")

    # Cap inline logo size (~200 KB file) so Neon Postgres stays fast and free
    if req.logo_url is not None and len(req.logo_url) > 300_000:
        raise HTTPException(
            status_code=413,
            detail="Profile image is too large. Please upload an image under 200 KB or paste an image URL.",
        )

    updated = update_organization_profile(
        org_id=current_user["org_id"],
        name=req.name,
        logo_url=req.logo_url,
        industry=req.industry,
        website=req.website,
        description=req.description,
        contact_email=req.contact_email,
    )
    return {"status": "updated", "workspace": updated}


@app.get("/admin/permissions")
def list_permissions(current_user: dict = Depends(require_role("admin"))):
    org_id = current_user["org_id"]
    tables = get_schema_documents()
    saved = get_all_table_permissions(org_id=org_id)
    lookup = {(p["role"], p["table_name"].lower()): p["allowed"] for p in saved}

    matrix = []
    for t in tables:
        name = t.get("table_name", t.get("name", "")).lower()
        matrix.append(
            {
                "table_name": name,
                "viewer": lookup.get(("viewer", name), True),
                "analyst": lookup.get(("analyst", name), True),
            }
        )
    org = get_organization_by_id(org_id)
    return {
        "matrix": matrix,
        "workspace": org
        or {
            "id": org_id,
            "name": current_user.get("org_name", DEFAULT_ORG_NAME),
            "join_code": "",
        },
    }


@app.patch("/admin/permissions")
def update_permission(
    req: PermissionUpdateRequest,
    current_user: dict = Depends(require_role("admin")),
):
    set_table_permission(req.role, req.table_name, req.allowed, org_id=current_user["org_id"])
    return {
        "status": "updated",
        "role": req.role,
        "table_name": req.table_name,
        "allowed": req.allowed,
    }


@app.get("/admin/users")
def list_users(current_user: dict = Depends(require_role("admin"))):
    org_id = current_user["org_id"]
    org = get_organization_by_id(org_id)
    return {
        "users": get_all_users(org_id=org_id),
        "workspace": org
        or {
            "id": org_id,
            "name": current_user.get("org_name", DEFAULT_ORG_NAME),
            "join_code": "",
        },
    }


@app.post("/admin/users")
def add_teammate(
    req: AddTeammateRequest,
    current_user: dict = Depends(require_role("admin")),
):
    """Allow an Admin to directly add a teammate into their own workspace."""
    username = req.username.strip()
    email = req.email.strip().lower()
    if not username or not email or len(req.password) < 6:
        raise HTTPException(
            status_code=400,
            detail="Username, valid email, and password (6+ chars) are required.",
        )
    if req.role not in ("viewer", "analyst", "admin"):
        raise HTTPException(
            status_code=400,
            detail="Role must be 'viewer', 'analyst', or 'admin'.",
        )
    if get_user_by_email(email):
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists.",
        )

    user = create_user(
        username,
        email,
        req.password,
        req.role,
        org_id=current_user["org_id"],
    )
    return {"status": "created", "user": user}


@app.patch("/admin/users/{user_id}/role")
def change_user_role(
    user_id: int,
    req: UserRoleUpdateRequest,
    current_user: dict = Depends(require_role("admin")),
):
    if user_id == current_user["id"] and req.role != "admin":
        raise HTTPException(
            status_code=400,
            detail="Admins cannot demote their own account.",
        )
    update_user_role(user_id, req.role, org_id=current_user["org_id"])
    return {"status": "updated", "user_id": user_id, "role": req.role}


@app.get("/admin/audit-logs")
def list_audit_logs(
    limit: int = 50,
    current_user: dict = Depends(require_role("admin")),
):
    safe_limit = max(1, min(limit, 200))
    return {"logs": get_recent_audit_logs(safe_limit, org_id=current_user["org_id"])}


@app.get("/queries/shared")
def list_shared_queries(current_user: dict = Depends(get_current_user)):
    """List queries shared by teammates inside the caller's workspace."""
    return {"queries": get_shared_queries(org_id=current_user["org_id"])}


@app.post("/queries/shared")
def share_query(
    req: SharedQueryRequest,
    current_user: dict = Depends(get_current_user),
):
    """Share a query with everyone inside the caller's workspace."""
    question = req.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Query text cannot be empty.")

    shared_by = current_user.get("username") or current_user["email"]
    saved = add_shared_query(
        question=question,
        shared_by=shared_by,
        org_id=current_user["org_id"],
    )
    return {"status": "shared", "query": saved}


@app.delete("/queries/shared/{query_id}")
def remove_shared_query(
    query_id: int,
    current_user: dict = Depends(get_current_user),
):
    """Delete a shared query strictly inside the caller's workspace."""
    delete_shared_query(query_id, org_id=current_user["org_id"])
    return {"status": "deleted", "id": query_id}


@app.get("/schema")
def get_schema(current_user: dict = Depends(get_current_user)):
    tables = get_schema_documents()
    blocked = get_blocked_tables_for_role(current_user["role"], org_id=current_user["org_id"])
    if blocked:
        tables = [
            t for t in tables
            if t.get("table_name", t.get("name", "")).lower() not in blocked
        ]
    return {
        "tables": tables,
        "business_definitions": BUSINESS_DEFINITIONS,
    }


@app.post("/ask")
def ask_question(
    req: AskRequest,
    current_user: dict = Depends(get_current_user),
) -> dict:
    thread_id = req.thread_id or str(uuid.uuid4())
    config = {"configurable": {"thread_id": thread_id}}

    start = time.perf_counter()
    result = clarify_graph.invoke(
        {
            "question": req.question,
            "clarifications": [],
            "retries": 0,
            "history": req.history,
        },
        config=config,
    )
    latency_ms = round((time.perf_counter() - start) * 1000)
    return _format_graph_response(
        result,
        thread_id,
        latency_ms,
        current_user["role"],
        user=current_user,
        question=req.question,
    )


@app.post("/clarify")
def submit_clarification(
    req: ClarifyRequest,
    current_user: dict = Depends(get_current_user),
) -> dict:
    config = {"configurable": {"thread_id": req.thread_id}}
    answers_payload = [a.model_dump() for a in req.answers]

    start = time.perf_counter()
    result = clarify_graph.invoke(Command(resume=answers_payload), config=config)
    latency_ms = round((time.perf_counter() - start) * 1000)
    return _format_graph_response(
        result,
        req.thread_id,
        latency_ms,
        current_user["role"],
        user=current_user,
        question="clarification_reply",
    )


@app.post("/transcribe", response_model=TranscriptionResult)
async def transcribe_voice(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
) -> TranscriptionResult:
    audio_bytes = await file.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio file.")
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio file too large (max 5 MB).")

    mime_type = (file.content_type or "audio/webm").split(";")[0].lower()
    if mime_type not in ALLOWED_AUDIO_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported audio format: {mime_type}")

    audio_part = types.Part.from_bytes(data=audio_bytes, mime_type=mime_type)

    prompt = (
        "Listen to this audio clip. Detect the spoken language, transcribe it verbatim "
        "in the original language, and translate it into natural English suitable as a "
        "database analytics question."
    )
    response = generate_with_retry(
        model="gemini-3.5-flash-lite",
        contents=[prompt, audio_part],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=TranscriptionResult,
            temperature=0.0,
        ),
    )
    return response.parsed


@app.post("/upload-csv")
async def upload_csv(
    file: UploadFile = File(...),
    current_user: dict = Depends(require_role("analyst", "admin")),
) -> dict:
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a valid .csv file.")

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty.")
    if len(file_bytes) > MAX_CSV_BYTES:
        raise HTTPException(status_code=413, detail="CSV file too large (max 10 MB).")

    try:
        info = import_csv_to_sqlite(file.filename, file_bytes)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    return {
        "message": f"Uploaded '{info['table_name']}' ({info['row_count']} rows).",
        "table_name": info["table_name"],
        "row_count": info["row_count"],
        "tables": get_schema_documents(),
        "business_definitions": BUSINESS_DEFINITIONS,
    }


@app.delete("/table/{table_name}")
def delete_custom_table(
    table_name: str,
    current_user: dict = Depends(require_role("admin")),
) -> dict:
    if table_name in TABLE_DESCRIPTIONS:
        raise HTTPException(status_code=403, detail="Cannot delete built-in tables.")

    conn = sqlite3.connect("ecommerce.db")
    cur = conn.cursor()
    cur.execute(f'DROP TABLE IF EXISTS "{table_name}"')
    conn.commit()
    conn.close()

    build_faiss_index()
    return {
        "message": f"Deleted custom table '{table_name}'.",
        "tables": get_schema_documents(),
        "business_definitions": BUSINESS_DEFINITIONS,
    }


@app.post("/rules")
def add_business_rule(
    req: RuleRequest,
    current_user: dict = Depends(require_role("analyst", "admin")),
) -> dict:
    title = req.title.strip()
    definition = req.definition.strip()
    if not title or not definition:
        raise HTTPException(status_code=400, detail="Both title and definition are required.")

    BUSINESS_DEFINITIONS.append(f"{title}: {definition}")
    build_faiss_index()

    return {
        "tables": get_schema_documents(),
        "business_definitions": BUSINESS_DEFINITIONS,
    }


@app.delete("/rules/{rule_index}")
def delete_business_rule(
    rule_index: int,
    current_user: dict = Depends(require_role("analyst", "admin")),
) -> dict:
    if rule_index < BUILTIN_RULE_COUNT:
        raise HTTPException(status_code=403, detail="Cannot delete built-in business rules.")
    if rule_index >= len(BUSINESS_DEFINITIONS):
        raise HTTPException(status_code=404, detail="Business rule not found.")

    BUSINESS_DEFINITIONS.pop(rule_index)
    build_faiss_index()

    return {
        "tables": get_schema_documents(),
        "business_definitions": BUSINESS_DEFINITIONS,
    }