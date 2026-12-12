-- MillenniDex — esquema do banco (idempotente)
-- Executado por `npm run db:migrate`.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  username TEXT UNIQUE,
  display_name TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_pt TEXT,
  type TEXT,
  frame_type TEXT,
  race TEXT,
  attribute TEXT,
  level INTEGER,
  atk INTEGER,
  def INTEGER,
  linkval INTEGER,
  scale INTEGER,
  archetype TEXT,
  "desc" TEXT,
  tcg_date TEXT,
  banlist_tcg TEXT,
  image_url TEXT,
  image_url_small TEXT,
  price_cm_eur_cents INTEGER,
  price_tcg_usd_cents INTEGER,
  fetched_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_cards_name ON cards(name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_cards_archetype ON cards(archetype);

CREATE TABLE IF NOT EXISTS printings (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  set_name TEXT NOT NULL,
  set_code TEXT NOT NULL,
  set_abbr TEXT NOT NULL,
  card_number INTEGER NOT NULL,
  lang_code TEXT,
  rarity TEXT,
  rarity_code TEXT,
  release_date TEXT,
  price_usd_cents INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_printings_set_code ON printings(set_code);
CREATE INDEX IF NOT EXISTS idx_printings_lookup ON printings(set_abbr, card_number);
CREATE INDEX IF NOT EXISTS idx_printings_card ON printings(card_id);

CREATE TABLE IF NOT EXISTS collection_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES cards(id),
  printing_id TEXT NOT NULL REFERENCES printings(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  condition TEXT NOT NULL,
  edition TEXT,
  language TEXT,
  purchase_price_cents INTEGER,
  acquired_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_items_unique
  ON collection_items (user_id, printing_id, condition, IFNULL(edition, ''), IFNULL(language, ''));
CREATE INDEX IF NOT EXISTS idx_items_user ON collection_items(user_id, deleted_at);

CREATE TABLE IF NOT EXISTS scans (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT REFERENCES collection_items(id),
  passcode_raw TEXT,
  setcode_raw TEXT,
  confidence REAL,
  verification TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_scans_user ON scans(user_id, created_at);

CREATE TABLE IF NOT EXISTS price_snapshots (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL,
  printing_id TEXT,
  source TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  captured_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_snap_card ON price_snapshots(card_id, captured_at);
CREATE INDEX IF NOT EXISTS idx_snap_date ON price_snapshots(captured_at);

CREATE TABLE IF NOT EXISTS fx_rates (
  pair TEXT NOT NULL,
  rate REAL NOT NULL,
  date TEXT NOT NULL,
  PRIMARY KEY (pair, date)
);

CREATE TABLE IF NOT EXISTS portfolio_snapshots (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  value_cents INTEGER NOT NULL,
  cost_cents INTEGER NOT NULL,
  captured_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_portfolio_user ON portfolio_snapshots(user_id, captured_at);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT
);
