import sqlite3

TABLE_DESCRIPTIONS = {
    "customers": "Customer profiles including name, email, city, state, and signup_date.",
    "products": "Product catalog with name, category (Electronics, Accessories), unit_price, and stock_qty.",
    "orders": "Customer purchases linking customer_id and product_id with quantity, total_amount, status, and order_date.",
    "payments": "Payment transactions per order including payment_method (credit_card, upi, debit_card) and payment_status.",
    "shipments": "Delivery tracking per order with carrier (FedEx, DHL, BlueDart), status (delivered, in_transit, delayed), and dates.",
    "reviews": "Product ratings (1-5) and text comments left by customers.",
    "support_tickets": "Customer service issues (late_delivery, refund_status) and ticket status (open, resolved).",
}

BUSINESS_DEFINITIONS = [
    "Revenue / Sales amount: Sum of orders.total_amount where orders.status = 'completed' (exclude 'cancelled').",
    "Active customer: A customer who placed at least one order in the last 30 days.",
    "Delayed shipment: A row in shipments where status = 'delayed'.",
    "High-value order: An order where total_amount >= 500.",
]

def get_schema_documents(db_path: str = "ecommerce.db") -> list[dict]:
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    tables = cur.execute(
        "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
    ).fetchall()

    docs = []
    for (table_name,) in tables:
        columns = cur.execute(f"PRAGMA table_info({table_name})").fetchall()
        fks = cur.execute(f"PRAGMA foreign_key_list({table_name})").fetchall()
        sample_rows = cur.execute(f"SELECT * FROM {table_name} LIMIT 3").fetchall()

        col_list = [{"name": c[1], "type": c[2]} for c in columns]
        fk_list = [f"{fk[3]} -> {fk[2]}.{fk[4]}" for fk in fks]

        col_lines = "\n".join(f"  - {c['name']} ({c['type']})" for c in col_list)
        fk_line = f"Foreign Keys: {', '.join(fk_list)}\n" if fk_list else ""
        desc = TABLE_DESCRIPTIONS.get(table_name, "")

        formatted_text = (
            f"Table: {table_name}\n"
            f"Description: {desc}\n"
            f"Columns:\n{col_lines}\n"
            f"{fk_line}"
            f"Sample rows: {sample_rows}"
        )

        docs.append({
            "table_name": table_name,
            "description": desc,
            "columns": col_list,
            "foreign_keys": fk_list,
            "sample_rows": sample_rows,
            "formatted_text": formatted_text,
        })

    conn.close()
    return docs