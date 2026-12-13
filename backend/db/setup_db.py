import sqlite3

def create_ecommerce_db(db_path: str = "ecommerce.db") -> None:
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    cur.executescript("""
        DROP TABLE IF EXISTS support_tickets;
        DROP TABLE IF EXISTS reviews;
        DROP TABLE IF EXISTS shipments;
        DROP TABLE IF EXISTS payments;
        DROP TABLE IF EXISTS orders;
        DROP TABLE IF EXISTS products;
        DROP TABLE IF EXISTS customers;

        CREATE TABLE customers (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            city TEXT NOT NULL,
            state TEXT NOT NULL,
            signup_date TEXT NOT NULL
        );

        CREATE TABLE products (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            unit_price REAL NOT NULL,
            stock_qty INTEGER NOT NULL
        );

        CREATE TABLE orders (
            id INTEGER PRIMARY KEY,
            customer_id INTEGER NOT NULL,
            product_id INTEGER NOT NULL,
            quantity INTEGER NOT NULL,
            total_amount REAL NOT NULL,
            status TEXT NOT NULL,
            order_date TEXT NOT NULL,
            FOREIGN KEY (customer_id) REFERENCES customers(id),
            FOREIGN KEY (product_id) REFERENCES products(id)
        );

        CREATE TABLE payments (
            id INTEGER PRIMARY KEY,
            order_id INTEGER NOT NULL,
            payment_method TEXT NOT NULL,
            payment_status TEXT NOT NULL,
            paid_at TEXT NOT NULL,
            FOREIGN KEY (order_id) REFERENCES orders(id)
        );

        CREATE TABLE shipments (
            id INTEGER PRIMARY KEY,
            order_id INTEGER NOT NULL,
            carrier TEXT NOT NULL,
            status TEXT NOT NULL,
            shipped_date TEXT NOT NULL,
            delivered_date TEXT,
            FOREIGN KEY (order_id) REFERENCES orders(id)
        );

        CREATE TABLE reviews (
            id INTEGER PRIMARY KEY,
            product_id INTEGER NOT NULL,
            customer_id INTEGER NOT NULL,
            rating INTEGER NOT NULL,
            comment TEXT NOT NULL,
            review_date TEXT NOT NULL,
            FOREIGN KEY (product_id) REFERENCES products(id),
            FOREIGN KEY (customer_id) REFERENCES customers(id)
        );

        CREATE TABLE support_tickets (
            id INTEGER PRIMARY KEY,
            customer_id INTEGER NOT NULL,
            issue_type TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY (customer_id) REFERENCES customers(id)
        );
    """)

    cur.executemany("INSERT INTO customers VALUES (?, ?, ?, ?, ?, ?)", [
        (1, "Aarav Sharma", "aarav@example.com", "Springfield", "IL", "2026-01-10"),
        (2, "Maya Lin", "maya@example.com", "Springfield", "MA", "2026-03-14"),
        (3, "Liam Carter", "liam@example.com", "Austin", "TX", "2026-05-22"),
        (4, "Sofia Patel", "sofia@example.com", "Seattle", "WA", "2026-07-08"),
        (5, "Noah Kim", "noah@example.com", "Chicago", "IL", "2026-09-19"),
    ])

    cur.executemany("INSERT INTO products VALUES (?, ?, ?, ?, ?)", [
        (1, "Laptop Pro 15", "Electronics", 1200.0, 18),
        (2, "Wireless Mouse", "Accessories", 25.0, 140),
        (3, "Mechanical Keyboard", "Accessories", 90.0, 65),
        (4, "27-inch 4K Monitor", "Electronics", 350.0, 30),
    ])

    cur.executemany("INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?, ?)", [
        (1, 1, 1, 2, 2400.0, "completed", "2026-10-05"),
        (2, 1, 2, 1, 25.0, "completed", "2026-11-12"),
        (3, 2, 4, 3, 1050.0, "completed", "2026-11-18"),
        (4, 3, 2, 20, 500.0, "completed", "2026-11-25"),
        (5, 3, 3, 5, 450.0, "completed", "2026-12-01"),
        (6, 3, 2, 4, 100.0, "completed", "2026-12-04"),
        (7, 4, 1, 1, 1200.0, "cancelled", "2026-12-06"),
        (8, 5, 4, 2, 700.0, "completed", "2026-12-09"),
    ])

    cur.executemany("INSERT INTO payments VALUES (?, ?, ?, ?, ?)", [
        (1, 1, "credit_card", "paid", "2026-10-05"),
        (2, 2, "upi", "paid", "2026-11-12"),
        (3, 3, "credit_card", "paid", "2026-11-18"),
        (4, 4, "debit_card", "paid", "2026-11-25"),
        (5, 5, "upi", "paid", "2026-12-01"),
        (6, 6, "credit_card", "paid", "2026-12-04"),
        (7, 7, "credit_card", "refunded", "2026-12-06"),
        (8, 8, "upi", "paid", "2026-12-09"),
    ])

    cur.executemany("INSERT INTO shipments VALUES (?, ?, ?, ?, ?, ?)", [
        (1, 1, "BlueDart", "delivered", "2026-10-06", "2026-10-09"),
        (2, 2, "FedEx", "delivered", "2026-11-13", "2026-11-16"),
        (3, 3, "FedEx", "delivered", "2026-11-19", "2026-11-23"),
        (4, 4, "DHL", "delayed", "2026-11-26", None),
        (5, 5, "BlueDart", "in_transit", "2026-12-02", None),
        (6, 6, "DHL", "delivered", "2026-12-05", "2026-12-08"),
        (7, 8, "FedEx", "delayed", "2026-12-10", None),
    ])

    cur.executemany("INSERT INTO reviews VALUES (?, ?, ?, ?, ?, ?)", [
        (1, 1, 1, 5, "Super fast laptop, great display.", "2026-10-12"),
        (2, 2, 3, 4, "Good mouse for the price.", "2026-11-28"),
        (3, 4, 2, 5, "Sharp 4K monitor.", "2026-11-26"),
        (4, 3, 3, 3, "Keys are a bit loud.", "2026-12-05"),
    ])

    cur.executemany("INSERT INTO support_tickets VALUES (?, ?, ?, ?, ?)", [
        (1, 3, "late_delivery", "open", "2026-12-03"),
        (2, 4, "refund_status", "resolved", "2026-12-07"),
        (3, 5, "late_delivery", "open", "2026-12-11"),
    ])

    conn.commit()
    conn.close()
    print(f"Database created successfully at {db_path}")

if __name__ == "__main__":
    create_ecommerce_db()