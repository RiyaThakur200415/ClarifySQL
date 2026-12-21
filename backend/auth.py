import os
import re
import secrets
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

# Default tables blocked for 'viewer' role when a workspace is first created
VIEWER_BLOCKED_TABLES = {"customers", "payments"}

# Default workspace for existing seeded demo accounts
DEFAULT_ORG_NAME = "Demo Corp"
DEFAULT_ORG_JOIN_CODE = "DEMO-2026"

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


def generate_join_code(org_name: str) -> str:
    """Generate a short, readable workspace invite code like 'ACME-4F9K'."""
    prefix = re.sub(r"[^A-Za-z0-9]", "", org_name).upper()[:4] or "ORG"
    suffix = secrets.token_hex(2).upper()
    return f"{prefix}-{suffix}"


def _seed_org_permissions(cur, pg: bool, p: str, org_id: int) -> None:
    """Seed default blocked tables for 'viewer' in a workspace without overwriting admin edits."""
    for table_name in VIEWER_BLOCKED_TABLES:
        if pg:
            cur.execute(
                f"""
                INSERT INTO role_permissions (org_id, role, table_name, allowed)
                VALUES ({p}, 'viewer', {p}, 0)
                ON CONFLICT (org_id, role, table_name) DO NOTHING
                """,
                (org_id, table_name),
            )
        else:
            cur.execute(
                f"""
                INSERT OR IGNORE INTO role_permissions (org_id, role, table_name, allowed)
                VALUES ({p}, 'viewer', {p}, 0)
                """,
                (org_id, table_name),
            )


def _ensure_org_columns_and_constraints(cur, pg: bool) -> None:
    """Safely upgrade existing tables with org_id and company profile columns."""
    if pg:
        cur.execute("ALTER TABLE users ADD COLUMN IF NOT EXISTS org_id INTEGER NOT NULL DEFAULT 1")
        cur.execute("ALTER TABLE role_permissions ADD COLUMN IF NOT EXISTS org_id INTEGER NOT NULL DEFAULT 1")
        cur.execute("ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS org_id INTEGER NOT NULL DEFAULT 1")

        # Company profile columns stored in Neon Postgres so they persist across Render restarts
        cur.execute("ALTER TABLE organizations ADD COLUMN IF NOT EXISTS logo_url TEXT NOT NULL DEFAULT ''")
        cur.execute("ALTER TABLE organizations ADD COLUMN IF NOT EXISTS industry TEXT NOT NULL DEFAULT ''")
        cur.execute("ALTER TABLE organizations ADD COLUMN IF NOT EXISTS website TEXT NOT NULL DEFAULT ''")
        cur.execute("ALTER TABLE organizations ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''")
        cur.execute("ALTER TABLE organizations ADD COLUMN IF NOT EXISTS contact_email TEXT NOT NULL DEFAULT ''")

        cur.execute(
            """
            DO $$
            BEGIN
                IF EXISTS (
                    SELECT 1 FROM pg_constraint
                    WHERE conname = 'role_permissions_role_table_name_key'
                ) THEN
                    ALTER TABLE role_permissions DROP CONSTRAINT role_permissions_role_table_name_key;
                END IF;
                IF NOT EXISTS (
                    SELECT 1 FROM pg_constraint
                    WHERE conname = 'role_permissions_org_role_table_key'
                ) THEN
                    ALTER TABLE role_permissions
                    ADD CONSTRAINT role_permissions_org_role_table_key
                    UNIQUE (org_id, role, table_name);
                END IF;
            END $$;
            """
        )
    else:
        for stmt in (
            "ALTER TABLE users ADD COLUMN username TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE users ADD COLUMN org_id INTEGER NOT NULL DEFAULT 1",
            "ALTER TABLE audit_logs ADD COLUMN org_id INTEGER NOT NULL DEFAULT 1",
            "ALTER TABLE organizations ADD COLUMN logo_url TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE organizations ADD COLUMN industry TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE organizations ADD COLUMN website TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE organizations ADD COLUMN description TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE organizations ADD COLUMN contact_email TEXT NOT NULL DEFAULT ''",
        ):
            try:
                cur.execute(stmt)
            except sqlite3.OperationalError:
                pass

        cur.execute("PRAGMA table_info(role_permissions)")
        cols = {row[1] for row in cur.fetchall()}
        if "org_id" not in cols:
            cur.execute(
                """
                CREATE TABLE role_permissions_new (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    org_id INTEGER NOT NULL DEFAULT 1,
                    role TEXT NOT NULL CHECK(role IN ('viewer', 'analyst', 'admin')),
                    table_name TEXT NOT NULL,
                    allowed INTEGER NOT NULL CHECK(allowed IN (0, 1)),
                    UNIQUE(org_id, role, table_name)
                )
                """
            )
            cur.execute(
                """
                INSERT OR IGNORE INTO role_permissions_new (org_id, role, table_name, allowed)
                SELECT 1, role, table_name, allowed FROM role_permissions
                """
            )
            cur.execute("DROP TABLE role_permissions")
            cur.execute("ALTER TABLE role_permissions_new RENAME TO role_permissions")


def init_auth_db() -> None:
    """Create organizations, users, role_permissions, audit_logs, and shared_queries tables."""
    pg = is_postgres()
    p = _ph()
    id_col = "SERIAL PRIMARY KEY" if pg else "INTEGER PRIMARY KEY AUTOINCREMENT"
    now = datetime.now(timezone.utc).isoformat()
    conn = get_auth_conn()
    cur = conn.cursor()

    # 1. Organizations (company workspaces) table
    cur.execute(
        f"""
        CREATE TABLE IF NOT EXISTS organizations (
            id {id_col},
            name TEXT NOT NULL,
            join_code TEXT UNIQUE NOT NULL,
            logo_url TEXT NOT NULL DEFAULT '',
            industry TEXT NOT NULL DEFAULT '',
            website TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL DEFAULT '',
            contact_email TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        )
        """
    )

    cur.execute(
        f"SELECT id FROM organizations WHERE join_code = {p}",
        (DEFAULT_ORG_JOIN_CODE,),
    )
    existing_org = cur.fetchone()
    if existing_org:
        default_org_id = existing_org["id"]
    elif pg:
        cur.execute(
            f"""
            INSERT INTO organizations (name, join_code, created_at)
            VALUES ({p}, {p}, {p})
            RETURNING id
            """,
            (DEFAULT_ORG_NAME, DEFAULT_ORG_JOIN_CODE, now),
        )
        default_org_id = cur.fetchone()["id"]
    else:
        cur.execute(
            f"""
            INSERT INTO organizations (name, join_code, created_at)
            VALUES ({p}, {p}, {p})
            """,
            (DEFAULT_ORG_NAME, DEFAULT_ORG_JOIN_CODE, now),
        )
        default_org_id = cur.lastrowid

    # 2. Users table (linked to an organization via org_id)
    cur.execute(
        f"""
        CREATE TABLE IF NOT EXISTS users (
            id {id_col},
            org_id INTEGER NOT NULL DEFAULT 1,
            username TEXT NOT NULL DEFAULT '',
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('viewer', 'analyst', 'admin')),
            created_at TEXT NOT NULL
        )
        """
    )

    # 3. Role permissions table (isolated per org_id)
    cur.execute(
        f"""
        CREATE TABLE IF NOT EXISTS role_permissions (
            id {id_col},
            org_id INTEGER NOT NULL DEFAULT 1,
            role TEXT NOT NULL CHECK(role IN ('viewer', 'analyst', 'admin')),
            table_name TEXT NOT NULL,
            allowed INTEGER NOT NULL CHECK(allowed IN (0, 1)),
            UNIQUE(org_id, role, table_name)
        )
        """
    )

    # 4. Audit logs table (isolated per org_id)
    cur.execute(
        f"""
        CREATE TABLE IF NOT EXISTS audit_logs (
            id {id_col},
            org_id INTEGER NOT NULL DEFAULT 1,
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

    # 5. Workspace-scoped shared queries so teammates can share saved prompts
    cur.execute(
        f"""
        CREATE TABLE IF NOT EXISTS shared_queries (
            id {id_col},
            org_id INTEGER NOT NULL DEFAULT 1,
            question TEXT NOT NULL,
            shared_by TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        )
        """
    )

    # Safely migrate pre-existing databases
    _ensure_org_columns_and_constraints(cur, pg)

    # Seed default table restrictions for Demo Corp (preserves admin edits on restarts)
    _seed_org_permissions(cur, pg, p, default_org_id)

    demo_users = [
        ("Demo Viewer", "viewer@clarifysql.dev", "viewer123", "viewer"),
        ("Demo Analyst", "analyst@clarifysql.dev", "analyst123", "analyst"),
        ("Demo Admin", "admin@clarifysql.dev", "admin123", "admin"),
    ]
    for username, email, raw_pw, role in demo_users:
        cur.execute(f"SELECT id FROM users WHERE email = {p}", (email,))
        if not cur.fetchone():
            cur.execute(
                f"""
                INSERT INTO users (org_id, username, email, password_hash, role, created_at)
                VALUES ({p}, {p}, {p}, {p}, {p}, {p})
                """,
                (default_org_id, username, email, hash_password(raw_pw), role, now),
            )

    conn.commit()
    conn.close()
    print(f"[auth] Initialized {'PostgreSQL (Neon)' if pg else 'SQLite (local)'} database (multi-tenant + profiles ready).")


def create_organization(name: str) -> dict:
    """Create a new company workspace with a unique join code and default viewer permissions."""
    clean_name = name.strip()
    if not clean_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Workspace name cannot be empty.",
        )

    pg = is_postgres()
    p = _ph()
    now = datetime.now(timezone.utc).isoformat()
    conn = get_auth_conn()
    cur = conn.cursor()

    join_code = generate_join_code(clean_name)
    for _ in range(5):
        cur.execute(f"SELECT id FROM organizations WHERE join_code = {p}", (join_code,))
        if not cur.fetchone():
            break
        join_code = generate_join_code(clean_name)

    if pg:
        cur.execute(
            f"""
            INSERT INTO organizations (name, join_code, created_at)
            VALUES ({p}, {p}, {p})
            RETURNING id
            """,
            (clean_name, join_code, now),
        )
        org_id = cur.fetchone()["id"]
    else:
        cur.execute(
            f"""
            INSERT INTO organizations (name, join_code, created_at)
            VALUES ({p}, {p}, {p})
            """,
            (clean_name, join_code, now),
        )
        org_id = cur.lastrowid

    _seed_org_permissions(cur, pg, p, org_id)
    conn.commit()
    conn.close()
    return {"id": org_id, "name": clean_name, "join_code": join_code}


def get_organization_by_join_code(join_code: str) -> dict | None:
    p = _ph()
    clean_code = join_code.strip().upper()
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        f"SELECT id, name, join_code FROM organizations WHERE UPPER(join_code) = {p}",
        (clean_code,),
    )
    row = cur.fetchone()
    conn.close()
    return dict(row) if row else None


def get_organization_by_id(org_id: int) -> dict | None:
    """Return full company profile details for the given workspace."""
    p = _ph()
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        f"""
        SELECT id, name, join_code, created_at,
               logo_url, industry, website, description, contact_email
        FROM organizations
        WHERE id = {p}
        """,
        (org_id,),
    )
    row = cur.fetchone()
    conn.close()
    return dict(row) if row else None


def update_organization_profile(
    org_id: int,
    name: str | None = None,
    logo_url: str | None = None,
    industry: str | None = None,
    website: str | None = None,
    description: str | None = None,
    contact_email: str | None = None,
) -> dict | None:
    """Update only the provided company profile fields for this workspace."""
    p = _ph()
    fields = []
    values = []

    for col, val in (
        ("name", name),
        ("logo_url", logo_url),
        ("industry", industry),
        ("website", website),
        ("description", description),
        ("contact_email", contact_email),
    ):
        if val is not None:
            fields.append(f"{col} = {p}")
            values.append(val.strip())

    if fields:
        values.append(org_id)
        conn = get_auth_conn()
        cur = conn.cursor()
        cur.execute(
            f"UPDATE organizations SET {', '.join(fields)} WHERE id = {p}",
            tuple(values),
        )
        conn.commit()
        conn.close()

    return get_organization_by_id(org_id)


def get_user_by_email(email: str) -> dict | None:
    p = _ph()
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        f"""
        SELECT u.id, u.org_id, u.username, u.email, u.password_hash, u.role,
               COALESCE(o.name, {p}) AS org_name,
               COALESCE(o.join_code, '') AS join_code
        FROM users u
        LEFT JOIN organizations o ON o.id = u.org_id
        WHERE u.email = {p}
        """,
        (DEFAULT_ORG_NAME, email),
    )
    row = cur.fetchone()
    conn.close()
    return dict(row) if row else None


def create_user(
    username: str,
    email: str,
    password: str,
    role: str = "viewer",
    org_id: int = 1,
) -> dict:
    p = _ph()
    now = datetime.now(timezone.utc).isoformat()
    pw_hash = hash_password(password)
    conn = get_auth_conn()
    cur = conn.cursor()
    if is_postgres():
        cur.execute(
            f"""
            INSERT INTO users (org_id, username, email, password_hash, role, created_at)
            VALUES ({p}, {p}, {p}, {p}, {p}, {p})
            RETURNING id
            """,
            (org_id, username, email, pw_hash, role, now),
        )
        user_id = cur.fetchone()["id"]
    else:
        cur.execute(
            f"""
            INSERT INTO users (org_id, username, email, password_hash, role, created_at)
            VALUES ({p}, {p}, {p}, {p}, {p}, {p})
            """,
            (org_id, username, email, pw_hash, role, now),
        )
        user_id = cur.lastrowid

    conn.commit()
    conn.close()
    return {
        "id": user_id,
        "org_id": org_id,
        "username": username,
        "email": email,
        "role": role,
    }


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
    """Persist a workspace-scoped audit row without ever breaking the main query response."""
    try:
        p = _ph()
        now = datetime.now(timezone.utc).isoformat()
        conn = get_auth_conn()
        cur = conn.cursor()
        cur.execute(
            f"""
            INSERT INTO audit_logs (
                org_id, user_id, user_email, user_role, question, sql_query,
                status, row_count, latency_ms, retries, error_message, created_at
            )
            VALUES ({p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p}, {p})
            """,
            (
                user.get("org_id", 1) if user else 1,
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


def create_access_token(
    user_id: int,
    email: str,
    role: str,
    username: str = "",
    org_id: int = 1,
    org_name: str = DEFAULT_ORG_NAME,
) -> str:
    payload = {
        "sub": str(user_id),
        "username": username,
        "email": email,
        "role": role,
        "org_id": org_id,
        "org_name": org_name,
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
            "org_id": int(payload.get("org_id", 1)),
            "org_name": payload.get("org_name", DEFAULT_ORG_NAME),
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


def get_blocked_tables_for_role(role: str, org_id: int = 1) -> set[str]:
    """Fetch all tables currently blocked for a given role inside an organization."""
    if role == "admin":
        return set()

    p = _ph()
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        f"SELECT table_name FROM role_permissions WHERE org_id = {p} AND role = {p} AND allowed = 0",
        (org_id, role),
    )
    blocked = {row["table_name"].lower() for row in cur.fetchall()}
    conn.close()
    return blocked


def get_all_table_permissions(org_id: int = 1) -> list[dict]:
    """Return saved permission rows strictly for the given organization."""
    p = _ph()
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        f"SELECT role, table_name, allowed FROM role_permissions WHERE org_id = {p}",
        (org_id,),
    )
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


def set_table_permission(
    role: str,
    table_name: str,
    allowed: bool,
    org_id: int = 1,
) -> None:
    """Upsert a role's access to a specific table within an organization."""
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
        INSERT INTO role_permissions (org_id, role, table_name, allowed)
        VALUES ({p}, {p}, {p}, {p})
        ON CONFLICT(org_id, role, table_name) DO UPDATE SET allowed = excluded.allowed
        """,
        (org_id, role, table_name.lower(), 1 if allowed else 0),
    )
    conn.commit()
    conn.close()


def check_sql_table_permissions(sql: str, role: str, org_id: int = 1) -> None:
    """Block restricted tables for the user's role using live org permissions + sqlglot AST."""
    if not sql:
        return

    blocked_tables = get_blocked_tables_for_role(role, org_id=org_id)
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


def get_all_users(org_id: int = 1) -> list[dict]:
    """Return all registered accounts inside an organization without password hashes."""
    p = _ph()
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        f"""
        SELECT id, username, email, role, created_at
        FROM users
        WHERE org_id = {p}
        ORDER BY id ASC
        """,
        (org_id,),
    )
    rows = [dict(row) for row in cur.fetchall()]
    conn.close()
    return rows


def update_user_role(user_id: int, new_role: str, org_id: int = 1) -> None:
    """Change a user's role strictly inside the admin's own organization."""
    if new_role not in ("viewer", "analyst", "admin"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Role must be 'viewer', 'analyst', or 'admin'.",
        )
    p = _ph()
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        f"UPDATE users SET role = {p} WHERE id = {p} AND org_id = {p}",
        (new_role, user_id, org_id),
    )
    conn.commit()
    conn.close()


def get_recent_audit_logs(limit: int = 50, org_id: int = 1) -> list[dict]:
    """Fetch the most recent SQL executions strictly for the given organization."""
    p = _ph()
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        f"""
        SELECT id, user_email, user_role, question, sql_query,
               status, row_count, latency_ms, retries, error_message, created_at
        FROM audit_logs
        WHERE org_id = {p}
        ORDER BY id DESC
        LIMIT {p}
        """,
        (org_id, limit),
    )
    rows = [dict(row) for row in cur.fetchall()]
    conn.close()
    return rows


def get_shared_queries(org_id: int = 1) -> list[dict]:
    """Fetch all queries shared within the given workspace."""
    p = _ph()
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        f"""
        SELECT id, question, shared_by, created_at
        FROM shared_queries
        WHERE org_id = {p}
        ORDER BY id DESC
        """,
        (org_id,),
    )
    rows = [dict(row) for row in cur.fetchall()]
    conn.close()
    return rows


def add_shared_query(question: str, shared_by: str, org_id: int = 1) -> dict:
    """Share a query with everyone inside the same workspace."""
    p = _ph()
    now = datetime.now(timezone.utc).isoformat()
    clean_q = question.strip()
    conn = get_auth_conn()
    cur = conn.cursor()
    if is_postgres():
        cur.execute(
            f"""
            INSERT INTO shared_queries (org_id, question, shared_by, created_at)
            VALUES ({p}, {p}, {p}, {p})
            RETURNING id
            """,
            (org_id, clean_q, shared_by, now),
        )
        qid = cur.fetchone()["id"]
    else:
        cur.execute(
            f"""
            INSERT INTO shared_queries (org_id, question, shared_by, created_at)
            VALUES ({p}, {p}, {p}, {p})
            """,
            (org_id, clean_q, shared_by, now),
        )
        qid = cur.lastrowid
    conn.commit()
    conn.close()
    return {"id": qid, "question": clean_q, "shared_by": shared_by, "created_at": now}


def delete_shared_query(query_id: int, org_id: int = 1) -> None:
    """Delete a shared query strictly inside the user's own workspace."""
    p = _ph()
    conn = get_auth_conn()
    cur = conn.cursor()
    cur.execute(
        f"DELETE FROM shared_queries WHERE id = {p} AND org_id = {p}",
        (query_id, org_id),
    )
    conn.commit()
    conn.close()