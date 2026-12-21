import sqlite3
import time
import sqlglot
from sqlglot import exp
from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from engine.llm_utils import generate_with_retry

load_dotenv()
client = genai.Client()

MAX_ROWS = 500
QUERY_TIMEOUT_SECONDS = 5

FORBIDDEN_NODES = (
    exp.Insert,
    exp.Update,
    exp.Delete,
    exp.Drop,
    exp.Alter,
    exp.Create,
    exp.Command,
)


class SQLOutput(BaseModel):
    sql: str = Field(description="A valid, read-only SQLite SELECT query.")
    explanation: str = Field(
        description="A brief 1-sentence explanation of what the query calculates."
    )


def validate_read_only_sql(sql: str) -> str:
    statements = sqlglot.parse(sql, read="sqlite")
    if len(statements) != 1 or statements[0] is None:
        raise ValueError("Only a single SQL statement is allowed.")

    stmt = statements[0]
    if not isinstance(stmt, (exp.Select, exp.Union)):
        raise ValueError(f"Only SELECT queries are allowed, got: {type(stmt).__name__}")

    for node in stmt.walk():
        if isinstance(node, FORBIDDEN_NODES):
            raise ValueError(f"Blocked forbidden SQL operation: {type(node).__name__}")

    # Enforce a safe max row cap if the query doesn't already specify a LIMIT
    if isinstance(stmt, exp.Select) and stmt.args.get("limit") is None:
        stmt = stmt.limit(MAX_ROWS)

    return stmt.sql(dialect="sqlite")


def generate_sql(
    question: str,
    schema_context: str,
    clarifications: list[dict] | None = None,
    previous_sql: str | None = None,
    previous_error: str | None = None,
) -> SQLOutput:
    clarification_text = "None."
    if clarifications:
        clarification_text = "\n".join(
            f"- {c['question']} -> {c['answer']}" for c in clarifications
        )

    retry_context = ""
    if previous_error and previous_sql:
        retry_context = f"""
Your previous SQL query failed. Fix it based on the error below:
Previous SQL: {previous_sql}
SQLite Error: {previous_error}
"""

    prompt = f"""
You are an expert SQLite query generator.
Write a single valid SQLite SELECT query to answer the user's question using the schema,
business definitions, and user clarifications below.
Use clear column aliases (e.g., AS total_revenue) so results look clean in a table/chart.

Database Context:
{schema_context}

Original Question: "{question}"
User Clarifications:
{clarification_text}
{retry_context}
"""
    response = generate_with_retry(
        model="gemini-3.5-flash-lite",
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=SQLOutput,
            temperature=0.0,
        ),
    )
    return response.parsed


def execute_sql(sql: str, db_path: str = "ecommerce.db") -> dict:
    safe_sql = validate_read_only_sql(sql)

    # Open SQLite in read-only URI mode as a second defense layer
    conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    deadline = time.monotonic() + QUERY_TIMEOUT_SECONDS

    def _timeout_handler():
        # Return 1 to abort the query if it exceeds QUERY_TIMEOUT_SECONDS
        return 1 if time.monotonic() > deadline else 0

    conn.set_progress_handler(_timeout_handler, 1000)

    try:
        cur = conn.cursor()
        cur.execute(safe_sql)
        columns = [desc[0] for desc in cur.description] if cur.description else []
        raw_rows = cur.fetchall()
    except sqlite3.OperationalError as exc:
        if "interrupted" in str(exc).lower():
            raise ValueError(
                f"Query timed out after {QUERY_TIMEOUT_SECONDS}s. Please narrow your question."
            )
        raise
    finally:
        conn.close()

    rows = [dict(zip(columns, row)) for row in raw_rows]
    return {"columns": columns, "rows": rows}