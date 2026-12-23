-- Painel do dono. Dinheiro em centavos (inteiro).
CREATE TABLE admins (
  id              SERIAL PRIMARY KEY,
  email           TEXT UNIQUE NOT NULL,
  password_hash   TEXT NOT NULL,
  totp_secret     TEXT NOT NULL,              -- cifrado com TOTP_KEY (AES-256-GCM)
  totp_last_step  BIGINT NOT NULL DEFAULT 0   -- impede usar o mesmo código duas vezes
);
CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,               -- só o SHA-256 do token do cookie
  admin_id    INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL
);
CREATE TABLE rate_limits (
  key           TEXT NOT NULL,
  window_start  TIMESTAMPTZ NOT NULL,
  hits          INTEGER NOT NULL,
  PRIMARY KEY (key, window_start)
);
CREATE TABLE auth_log (
  id        BIGSERIAL PRIMARY KEY,
  at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  admin_id  INTEGER,
  event     TEXT NOT NULL,
  ip_hash   TEXT NOT NULL
);
CREATE TABLE photos (
  id          UUID PRIMARY KEY,
  data        BYTEA NOT NULL,                 -- sempre webp recodificado no servidor
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE items (
  id              TEXT PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{1,40}$'),
  category        TEXT NOT NULL CHECK (category IN ('Burgers', 'Combos', 'Porções', 'Bebidas', 'Sobremesas')),
  name            TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 40),
  description     TEXT NOT NULL CHECK (char_length(description) <= 160),
  price_cents     INTEGER NOT NULL CHECK (price_cents BETWEEN 100 AND 100000),
  tag             TEXT NOT NULL DEFAULT '',
  photo_id        UUID REFERENCES photos(id),
  on_sale         BOOLEAN NOT NULL DEFAULT TRUE,
  sold_out_until  TIMESTAMPTZ,
  archived        BOOLEAN NOT NULL DEFAULT FALSE,
  version         INTEGER NOT NULL DEFAULT 1,
  sort            SERIAL
);
CREATE TABLE hours (
  id       INTEGER PRIMARY KEY CHECK (id = 1),
  days     JSONB NOT NULL,
  version  INTEGER NOT NULL DEFAULT 1
);
-- Histórico e trilha de auditoria: nunca é apagado nem editado, só marcado como desfeito.
CREATE TABLE history (
  id        BIGSERIAL PRIMARY KEY,
  at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  admin_id  INTEGER NOT NULL REFERENCES admins(id),
  kind      TEXT NOT NULL CHECK (kind IN ('item', 'horarios', 'desfazer')),
  item_id   TEXT REFERENCES items(id),
  title     TEXT NOT NULL,
  detail    TEXT NOT NULL,
  before    JSONB NOT NULL,
  after     JSONB NOT NULL,
  undone    BOOLEAN NOT NULL DEFAULT FALSE
);
