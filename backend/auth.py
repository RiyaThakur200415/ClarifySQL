import os
import sqlite3
from datetime import datetime, timedelta, timezone
import bcrypt
import jwt
import sqlglot
from sqlglot import expressions as exp
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

try:
    import psycopg
    from psycopg.rows import dict_row
except ImportError:
    psycopg = None
    dict_row = None

AUTH_DB_PATH = "auth.db"
JWT_SECRET = os.getenv("JWT_SECRET", "clarifysql-dev-secret-change-in-prod")
JWT_ALGORITHM = "HS256"
TOKEN_EXPIRE_HOURS = 24

# Default tables blocked for 'viewer' role on first startup
VIEWER_BLOCKED_TABLES = {"customers", "payments"}

security = HTTPBearer()


def _get_database_url() -> str:
    """Read DATABASE_URL dynamically so it works even if load_dotenv() runs later."""
    return os.getenv("DATABASE_URL", "").strip()


def is_postgres() -> bool:
    return bool(_get_database_url()) and psycopg is not None


def _ph() -> str:
    """Return SQL parameter placeholder: '%s' for Postgres, '?' for SQLite."""
    return "%s" if is_postgres() else "?"


def get_auth_conn():
    """Return a Postgres connection if DATABASE_URL is set, else local SQLite."""
    db_url = _get_database_url()
    if db_url:
        if psycopg is None:
            raise RuntimeError(
                "DATABASE_URL is set, but 'psycopg[binary]' is not installed."
            )
        return psycopg.connect(db_url, row_factory=dict_row)

    conn = sqlite3.connect(AUTH_DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))


def init_auth_db() -> None:
    """Create users, role_permissions, and audit_logs tables and seed defaults."""
    pg = is_postgres()
    id_col = "SERIAL PRIMARY KEY" if pg else "INTEGER PRIMARY KEY AUTOINCREMENT"
    conn = get_auth_conn()
    cur = conn.cursor()

    cur.execute(
        f"""
        CREATE TABLE IF NOT EXISTS users (
            id {id_col},
            username TEXT NOT NULL DEFAULT '',
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('viewer', 'analyst', 'admin')),
            created_at TEXT NOT NULL
        )
        """
    )

    if not pg:
        try:
            cur.execute("ALTER TABLE users ADD COLUMN username TEXT NOT NULL DEFAULT ''")
        except sqlite3.OperationalError:
            pass

    cur.execute(
        f"""
        CREATE TABLE IF NOT EXISTS role_permissions (
            id {id_col},
            role TEXT NOT NULL CHECK(role IN ('viewer', 'analyst', 'admin')),
            table_name TEXT NOT NULL,
            allowed INTEGER NOT NULL CHECK(allowed IN (0, 1)),
            UNIQUE(role, table_name)
        )
        """
    )

    cur.execute(
        f"""
        CREATE TABLE IF NOT EXISTS audit_logs (
            id {id_col},
            user_id INTEGER,
            user_email TEXT NOT NULL DEFAULT '',
            user_role TEXT NOT NULL DEFAULT '',
            question TEXT NOT NULL DEFAULT '',
            sql_query TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'completed',
            row_count INTEGER NOT NULL DEFAULT 0,
            latency_ms INTEGER,
            retries INTEGER NOT NULL DEFAULT 0,
            error_message TEXT,
            created_at TEXT NOT NULL
        )
        """
    )

    # Seed default table restrictions once (preserves admin edits on restarts)
    p = _ph()
    for table_name in VIEWER_BLOCKED_TABLES:
        if pg:
            cur.execute(
                f"""
                INSERT INTO role_permissions (role, table_name, allowed)
                VALUES ('viewer', {p}, 0)
                ON CONFLICT (role, table_name) DO NOTHING
                """,
                (table_name,),
            )
        else:
            cur.execute(
                f"INSERT OR IGNORE INTO role_permissions (role, table_name, allowed) VALUES ('viewer', {p}, 0)",
                (table_name,),
            )

    demo_users = [
        ("Demo Viewer", "viewer@clarifysql.dev", "viewer123", "viewer"),
        ("Demo Analyst", "analyst@clarifysql.dev", "analyst123", "analyst"),
        ("Demo Admin", "admin@clarifysql.dev", "admin123", "admin"),
    ]
    now = datetime.now(timezone.utc).isoformat()
    for username, email, raw_pw, role in demo_users:
        cur.execute(f"SELECT id FROM users WHERE email = {p}", (email,))
        if not cur.fetchone():
            cur.execute(
                f"INSERT INTO users (username, email, password_hash, role, created_at) VALUES ({p}, {p}, {p}, {p}, {p})",
                (username, email, hash_password(raw_pw), role, now),
            )

    conn.commit()
    conn.close()
    print(f"[auth] Initialized {'PostgreSQL (Neon)' if pg else 'SQLite (local)'} database.")


def get_user_by_email(email: str) -> dict | None:
    p = _ph()
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        f"SELECT id, username, email, password_hash, role FROM users WHERE email = {p}",
        (email,),
    )
    row = cur.fetchone()
    conn.close()
    return dict(row) if row else None


def create_user(username: str, email: str, password: str, role: str = "viewer") -> dict:
    p = _ph()
    now = datetime.now(timezone.utc).isoformat()
    pw_hash = hash_password(password)
    conn = get_auth_conn()
    cur = conn.cursor()
    if is_postgres():
        cur.execute(
            f"""
            INSERT INTO users (username, email, password_hash, role, created_at)
            VALUES ({p}, {p}, {p}, {p}, {p})
            RETURNING id
            """,
            (username, email, pw_hash, role, now),
        )
        user_id = cur.fetchone()["id"]
    else:
        cur.execute(
            f"""
            INSERT INTO users (username, email, password_hash, role, created_at)
            VALUES ({p}, {p}, {p}, {p}, {p})
            """,
            (username, email, pw_hash, role, now),
        )
        user_id = cur.lastrowid

    conn.commit()
    conn.close()
    return {"id": user_id, "username": username, "email": email, "role": role}


def log_audit_event(
    user: dict | None,
    question: str,
    sql_query: str = "",
    status: str = "completed",
    row_count: int = 0,
    latency_ms: int | None = None,
    retries: int = 0,
    error_message: str | None = None,
) -> None:
    """Persist a permanent audit row without ever breaking the main query response."""
    try:
        p = _ph()
        now = datetime.now(timezone.utc).isoformat()
        conn = get_auth_conn()
        cur = conn.cursor()
        cur.execute(
            f"""
            INSERT INTO audit_logs (
                user_id, user_email, user_role, question, sql_query,
                status, row_count, latency_ms, retries, error_message, created_at
            )
            VALUES ({p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p})
            """,
            (
                user.get("id") if user else None,
                user.get("email", "") if user else "",
                user.get("role", "") if user else "",
                question[:500],
                sql_query[:2000],
                status,
                row_count,
                latency_ms,
                retries,
                (error_message[:500] if error_message else None),
                now,
            ),
        )
        conn.commit()
        conn.close()
    except Exception as exc:
        print(f"[audit] Failed to write audit log: {exc}")


def create_access_token(user_id: int, email: str, role: str, username: str = "") -> str:
    payload = {
        "sub": str(user_id),
        "username": username,
        "email": email,
        "role": role,
        "exp": datetime.now(timezone.utc) + timedelta(hours=TOKEN_EXPIRE_HOURS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> dict:
    token = credentials.credentials
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        return {
            "id": int(payload["sub"]),
            "username": payload.get("username", ""),
            "email": payload["email"],
            "role": payload["role"],
        }
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        )


def require_role(*allowed_roles: str):
    """FastAPI dependency that restricts an endpoint to specific roles."""
    def role_checker(user: dict = Depends(get_current_user)) -> dict:
        if user["role"] not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{user['role']}' is not permitted to perform this action.",
            )
        return user

    return role_checker


def get_blocked_tables_for_role(role: str) -> set[str]:
    """Fetch all tables currently blocked for a given role."""
    if role == "admin":
        return set()

    p = _ph()
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        f"SELECT table_name FROM role_permissions WHERE role = {p} AND allowed = 0",
        (role,),
    )
    blocked = {row["table_name"].lower() for row in cur.fetchall()}
    conn.close()
    return blocked


def get_all_table_permissions() -> list[dict]:
    """Return all saved permission rows for the Admin Permission Matrix UI."""
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute("SELECT role, table_name, allowed FROM role_permissions")
    rows = [
        {
            "role": row["role"],
            "table_name": row["table_name"],
            "allowed": bool(row["allowed"]),
        }
        for row in cur.fetchall()
    ]
    conn.close()
    return rows


def set_table_permission(role: str, table_name: str, allowed: bool) -> None:
    """Upsert a role's access to a specific table."""
    if role not in ("viewer", "analyst"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only 'viewer' and 'analyst' table permissions can be modified.",
        )
    p = _ph()
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        f"""
        INSERT INTO role_permissions (role, table_name, allowed)
        VALUES ({p}, {p}, {p})
        ON CONFLICT(role, table_name) DO UPDATE SET allowed = excluded.allowed
        """,
        (role, table_name.lower(), 1 if allowed else 0),
    )
    conn.commit()
    conn.close()


def check_sql_table_permissions(sql: str, role: str) -> None:
    """Block restricted tables for the user's role using live permissions + sqlglot AST."""
    if not sql:
        return

    blocked_tables = get_blocked_tables_for_role(role)
    if not blocked_tables:
        return

    parsed = sqlglot.parse_one(sql, read="sqlite")
    referenced_tables = {t.name.lower() for t in parsed.find_all(exp.Table) if t.name}
    blocked = referenced_tables & blocked_tables
    if blocked:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access denied: '{role}' role cannot query restricted tables ({', '.join(sorted(blocked))}).",
        )


def get_all_users() -> list[dict]:
    """Return all registered accounts without exposing password hashes."""
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        "SELECT id, username, email, role, created_at FROM users ORDER BY id ASC"
    )
    rows = [dict(row) for row in cur.fetchall()]
    conn.close()
    return rows


def update_user_role(user_id: int, new_role: str) -> None:
    """Change a user's role in Postgres/SQLite."""
    if new_role not in ("viewer", "analyst", "admin"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Role must be 'viewer', 'analyst', or 'admin'.",
        )
    p = _ph()
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(f"UPDATE users SET role = {p} WHERE id = {p}", (new_role, user_id))
    conn.commit()
    conn.close()


def get_recent_audit_logs(limit: int = 50) -> list[dict]:
    """Fetch the most recent SQL executions and blocked RBAC attempts."""
    p = _ph()
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        f"""
        SELECT id, user_email, user_role, question, sql_query,
               status, row_count, latency_ms, retries, error_message, created_at
        FROM audit_logs
        ORDER BY id DESC
        LIMIT {p}
        """,
        (limit,),
    )
    rows = [dict(row) for row in cur.fetchall()]
    conn.close()
    return rows