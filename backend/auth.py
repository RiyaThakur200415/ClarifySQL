import os
import sqlite3
from datetime import datetime, timedelta, timezone
import bcrypt
import jwt
import sqlglot
from sqlglot import expressions as exp
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

AUTH_DB_PATH = "auth.db"
JWT_SECRET = os.getenv("JWT_SECRET", "clarifysql-dev-secret-change-in-prod")
JWT_ALGORITHM = "HS256"
TOKEN_EXPIRE_HOURS = 24

# Default tables blocked for 'viewer' role on first startup
VIEWER_BLOCKED_TABLES = {"customers", "payments"}

security = HTTPBearer()


def get_auth_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(AUTH_DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))


def init_auth_db() -> None:
    """Create auth.db tables (users & role_permissions) and seed defaults."""
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL DEFAULT '',
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('viewer', 'analyst', 'admin')),
            created_at TEXT NOT NULL
        )
        """
    )
    # Safe migration if auth.db already existed without username
    try:
        cur.execute("ALTER TABLE users ADD COLUMN username TEXT NOT NULL DEFAULT ''")
    except sqlite3.OperationalError:
        pass

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS role_permissions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            role TEXT NOT NULL CHECK(role IN ('viewer', 'analyst', 'admin')),
            table_name TEXT NOT NULL,
            allowed INTEGER NOT NULL CHECK(allowed IN (0, 1)),
            UNIQUE(role, table_name)
        )
        """
    )

    # Seed default table restrictions once (INSERT OR IGNORE preserves admin edits)
    for table_name in VIEWER_BLOCKED_TABLES:
        cur.execute(
            "INSERT OR IGNORE INTO role_permissions (role, table_name, allowed) VALUES ('viewer', ?, 0)",
            (table_name,),
        )

    demo_users = [
        ("Demo Viewer", "viewer@clarifysql.dev", "viewer123", "viewer"),
        ("Demo Analyst", "analyst@clarifysql.dev", "analyst123", "analyst"),
        ("Demo Admin", "admin@clarifysql.dev", "admin123", "admin"),
    ]
    now = datetime.now(timezone.utc).isoformat()
    for username, email, raw_pw, role in demo_users:
        cur.execute("SELECT id FROM users WHERE email = ?", (email,))
        if not cur.fetchone():
            cur.execute(
                "INSERT INTO users (username, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
                (username, email, hash_password(raw_pw), role, now),
            )

    conn.commit()
    conn.close()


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
    """Fetch all tables currently blocked for a given role from auth.db."""
    if role == "admin":
        return set()  # Admins always retain full table access

    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        "SELECT table_name FROM role_permissions WHERE role = ? AND allowed = 0",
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
    """Upsert a role's access to a specific table in auth.db."""
    if role not in ("viewer", "analyst"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only 'viewer' and 'analyst' table permissions can be modified.",
        )
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO role_permissions (role, table_name, allowed)
        VALUES (?, ?, ?)
        ON CONFLICT(role, table_name) DO UPDATE SET allowed = excluded.allowed
        """,
        (role, table_name.lower(), 1 if allowed else 0),
    )
    conn.commit()
    conn.close()


def check_sql_table_permissions(sql: str, role: str) -> None:
    """Block restricted tables for the user's role using live auth.db permissions + sqlglot AST."""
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