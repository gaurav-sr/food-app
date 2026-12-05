CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    email TEXT UNIQUE,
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

-- Cravings: a neighbour asks for a dish ("I want dal rice") and cooks offer to make it.
-- The accepted offer becomes a normal order on a private dish post. See docs/cravings-design.md.
CREATE TABLE IF NOT EXISTS food_requests (
    id TEXT PRIMARY KEY,
    requester_id TEXT NOT NULL REFERENCES users(id),
    request_text TEXT NOT NULL,
    servings INTEGER NOT NULL CHECK (servings BETWEEN 1 AND 20),
    needed_by INTEGER NOT NULL,
    budget_cents INTEGER CHECK (budget_cents IS NULL OR budget_cents >= 0),
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('OPEN', 'COOK_CHOSEN', 'CANCELLED')),
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_food_requests_status ON food_requests(status, needed_by);
CREATE INDEX IF NOT EXISTS idx_food_requests_requester ON food_requests(requester_id, created_at DESC);

CREATE TABLE IF NOT EXISTS request_offers (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL REFERENCES food_requests(id),
    cook_id TEXT NOT NULL REFERENCES users(id),
    price_cents INTEGER NOT NULL CHECK (price_cents > 0),
    ready_at INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('OFFERED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN')),
    order_id TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (request_id, cook_id)
);
