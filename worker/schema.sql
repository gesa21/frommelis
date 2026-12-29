-- Meli's database. Safe to run more than once: nothing is dropped or overwritten.

CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  area TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'site'
);

CREATE TABLE IF NOT EXISTS households (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  postcode TEXT NOT NULL,
  outward TEXT NOT NULL,
  delivery_notes TEXT NOT NULL DEFAULT '',
  manage_token TEXT NOT NULL UNIQUE,
  stripe_customer_id TEXT,
  status TEXT NOT NULL DEFAULT 'active'
);

-- UNIQUE(household_id, delivery_date) on orders and payments is the
-- double-charge guard for stage 2. One household can have only one order and
-- only one payment row per delivery date, even if a job runs twice.
-- Do not remove either constraint.
-- order_key is made once by the customer's browser and sent again on a retry.
-- UNIQUE means a dropped reply can never create a second order.
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  order_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  household_id TEXT NOT NULL REFERENCES households(id),
  delivery_date TEXT NOT NULL,
  plan INTEGER NOT NULL,
  adults INTEGER NOT NULL,
  children INTEGER NOT NULL,
  total_pence INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed',
  UNIQUE(household_id, delivery_date)
);

-- The reference to orders(id) also protects the capacity limit. See the order
-- endpoint in src/index.js.
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT NOT NULL REFERENCES orders(id),
  dish_id TEXT NOT NULL,
  size TEXT NOT NULL CHECK(size IN ('adult','child')),
  quantity INTEGER NOT NULL
);

-- Double-charge guard, see the note above orders.
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  household_id TEXT NOT NULL,
  delivery_date TEXT NOT NULL,
  amount_pence INTEGER NOT NULL,
  stripe_payment_intent TEXT,
  status TEXT NOT NULL,
  UNIQUE(household_id, delivery_date)
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('ordering_open', 'false'),
  ('capacity_portions', '120'),
  ('hold_charges', 'false');

CREATE TABLE IF NOT EXISTS rate_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_delivery_date ON orders(delivery_date);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_rate_events_lookup ON rate_events(ip_hash, endpoint, created_at);
