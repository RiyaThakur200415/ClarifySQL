import csv
import io
import re
import sqlite3
from rag.faiss_retriever import build_faiss_index

def _sanitize_name(name: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_]", "_", name.strip().lower())
    cleaned = re.sub(r"_+", "_", cleaned).strip("_")
    if not cleaned or cleaned[0].isdigit():
        cleaned = f"t_{cleaned}"
    return cleaned

def _infer_type(values: list[str]) -> str:
    non_empty = [v.strip() for v in values if v is not None and v.strip() != ""]
    if not non_empty:
        return "TEXT"
    try:
        for v in non_empty:
            int(v)
        return "INTEGER"
    except ValueError:
        pass
    try:
        for v in non_empty:
            float(v)
        return "REAL"
    except ValueError:
        return "TEXT"

def import_csv_to_sqlite(
    filename: str,
    file_bytes: bytes,
    db_path: str = "ecommerce.db",
) -> dict:
    text = file_bytes.decode("utf-8-sig")  # Handles Excel UTF-8 BOM cleanly
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise ValueError("CSV file has no header row.")

    raw_rows = list(reader)
    if not raw_rows:
        raise ValueError("CSV file has no data rows.")

    base_name = filename.rsplit(".", 1)[0]
    table_name = _sanitize_name(base_name)

    col_mapping = [(raw_col, _sanitize_name(raw_col)) for raw_col in reader.fieldnames]
    col_defs = []
    for raw_col, safe_col in col_mapping:
        col_type = _infer_type([r.get(raw_col, "") for r in raw_rows])
        col_defs.append(f'"{safe_col}" {col_type}')

    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    cur.execute(f'DROP TABLE IF EXISTS "{table_name}"')
    cur.execute(f'CREATE TABLE "{table_name}" ({", ".join(col_defs)})')

    placeholders = ", ".join(["?"] * len(col_mapping))
    insert_sql = f'INSERT INTO "{table_name}" VALUES ({placeholders})'

    rows_to_insert = []
    for row in raw_rows:
        rows_to_insert.append([
            None if (row.get(raw_col) is None or row.get(raw_col).strip() == "") else row[raw_col].strip()
            for raw_col, _ in col_mapping
        ])

    cur.executemany(insert_sql, rows_to_insert)
    conn.commit()
    conn.close()

    # Rebuild FAISS index so the new table is searchable immediately
    build_faiss_index(db_path=db_path)

    return {"table_name": table_name, "row_count": len(rows_to_insert)}