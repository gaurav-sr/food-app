CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    email TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    mobile_number TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS food_posts (
    id TEXT PRIMARY KEY,
    food_name TEXT NOT NULL,
    description TEXT NOT NULL,
    servings INTEGER NOT NULL CHECK (servings BETWEEN 1 AND 1000),
    owner_id TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_food_posts_created_at ON food_posts(created_at DESC);

CREATE TABLE IF NOT EXISTS food_orders (
    id TEXT PRIMARY KEY,
    food_id TEXT NOT NULL REFERENCES food_posts(id),
    customer_id TEXT NOT NULL REFERENCES users(id),
    status TEXT NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'DECLINED', 'IN_PROGRESS', 'READY')),
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_food_orders_food_customer ON food_orders(food_id, customer_id);
