-- XANOUAR KEYAUTH — Free Keys v2 (HWID-bound, single-use, provider-agnostic).
-- Idempotent. Run in Supabase SQL editor.
-- Replaces the old browser-bound free_key_tokens flow for the new /getkey system.
-- The old free_key_tokens table is left intact for backward compatibility.

CREATE TABLE IF NOT EXISTS free_games (
  id                  BIGSERIAL PRIMARY KEY,
  slug                VARCHAR(40)  NOT NULL UNIQUE,
  display_name        VARCHAR(80)  NOT NULL,
  enabled             BOOLEAN      NOT NULL DEFAULT TRUE,
  coming_soon         BOOLEAN      NOT NULL DEFAULT FALSE,
  project_id          BIGINT       REFERENCES projects(id) ON DELETE SET NULL,
  key_duration_hours  INTEGER      NOT NULL DEFAULT 24 CHECK (key_duration_hours > 0),
  cooldown_hours      INTEGER      NOT NULL DEFAULT 24 CHECK (cooldown_hours >= 0),
  daily_cap           INTEGER      NOT NULL DEFAULT 100 CHECK (daily_cap > 0),
  provider            VARCHAR(20)  NOT NULL DEFAULT 'shrinkme'
                      CHECK (provider IN ('shrinkme','linkvertise','lootlabs')),
  verify_mode         VARCHAR(10)  NOT NULL DEFAULT 'wall'
                      CHECK (verify_mode IN ('wall','webhook')),
  sort_order          INTEGER      NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS free_key_sessions (
  sid            CHAR(32)     PRIMARY KEY,
  hwid_hash      CHAR(64)     NOT NULL,
  game_id        BIGINT       NOT NULL REFERENCES free_games(id) ON DELETE CASCADE,
  status         VARCHAR(10)  NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','claimed','expired','abandoned')),
  shortlink_id   TEXT         DEFAULT NULL,
  shortlink_url  TEXT         DEFAULT NULL,
  ip             VARCHAR(64)  DEFAULT NULL,
  country_code   VARCHAR(2)   DEFAULT NULL,
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  expires_at     TIMESTAMPTZ  NOT NULL,
  claimed_key_id BIGINT       REFERENCES license_keys(id) ON DELETE SET NULL
);

-- One active pending session per device+game (blocks concurrent double-mint).
CREATE UNIQUE INDEX IF NOT EXISTS uq_free_sessions_active
  ON free_key_sessions (hwid_hash, game_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_free_sessions_lookup
  ON free_key_sessions (hwid_hash, game_id, status, created_at DESC);

-- Seed the four games. coming_soon rows are disabled from claiming.
INSERT INTO free_games (slug, display_name, enabled, coming_soon, provider, verify_mode, sort_order) VALUES
  ('8ball',        '8 Ball Pool',     TRUE,  FALSE, 'linkvertise', 'webhook', 1),
  ('freefire',     'Free Fire',       TRUE,  FALSE, 'linkvertise', 'webhook', 2),
  ('freefire_max', 'Free Fire Max',   TRUE,  FALSE, 'linkvertise', 'webhook', 3),
  ('coming_soon',  'Coming Soon',     FALSE, TRUE,  'shrinkme',    'wall',    9)
ON CONFLICT (slug) DO NOTHING;


-- Add HWID hash column to free_key_sessions for bypass detection
ALTER TABLE free_key_sessions 
ADD COLUMN IF NOT EXISTS hwid_raw_hash CHAR(64) DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_free_sessions_hwid 
ON free_key_sessions (hwid_raw_hash, created_at DESC);


