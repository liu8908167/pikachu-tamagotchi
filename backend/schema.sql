-- ============================================================================
-- Pikachu Tamagotchi — Couple Cloud Save & Interaction Schema (Cloudflare D1)
-- Free forever, never auto-paused, never auto-deleted!
-- ============================================================================

-- 1. Shared Pikachu room & cloud save state (single shared room for the couple)
CREATE TABLE IF NOT EXISTS pet_rooms (
  id                TEXT PRIMARY KEY DEFAULT 'couple-main',
  pet_name          TEXT NOT NULL DEFAULT '皮卡丘',
  -- Core Tamagotchi stats (aligned with app.js createDefaultState)
  energy            REAL NOT NULL DEFAULT 92,
  mood              REAL NOT NULL DEFAULT 74,
  hunger            REAL NOT NULL DEFAULT 48,
  hygiene           REAL NOT NULL DEFAULT 90,
  bond              REAL NOT NULL DEFAULT 25,
  level             INTEGER NOT NULL DEFAULT 1,
  coins             INTEGER NOT NULL DEFAULT 120,
  weather_idx       INTEGER NOT NULL DEFAULT 0,
  is_sleeping       INTEGER NOT NULL DEFAULT 0,  -- 0 = awake, 1 = sleeping
  is_sick           INTEGER NOT NULL DEFAULT 0,
  glitch_mode       INTEGER NOT NULL DEFAULT 0,
  accessory         TEXT NOT NULL DEFAULT 'none',
  pending_event_id  TEXT,
  outing_end_at     INTEGER NOT NULL DEFAULT 0,  -- unix ms
  outing_place      TEXT NOT NULL DEFAULT '',
  -- JSON collections
  owned_accessories TEXT NOT NULL DEFAULT '["none"]',
  inventory         TEXT NOT NULL DEFAULT '{"ketchup":2,"berry":3,"cake":1,"pancake":1,"cocoa":2}',
  messes            TEXT NOT NULL DEFAULT '[]',
  gifts             TEXT NOT NULL DEFAULT '[]',
  snacks            TEXT NOT NULL DEFAULT '[]',
  memories          TEXT NOT NULL DEFAULT '["first_meet"]',
  -- Sync & optimistic concurrency control
  version           INTEGER NOT NULL DEFAULT 1,
  last_tick_at      INTEGER NOT NULL DEFAULT 0,
  last_event_at     INTEGER NOT NULL DEFAULT 0,
  last_mess_at      INTEGER NOT NULL DEFAULT 0,
  updated_by        TEXT NOT NULL DEFAULT 'system',
  updated_at        INTEGER NOT NULL DEFAULT 0
);

-- 2. Couple members (exactly 2 rows: partner_a & partner_b)
CREATE TABLE IF NOT EXISTS couple_members (
  id            TEXT PRIMARY KEY,               -- 'partner_a' | 'partner_b'
  room_id       TEXT NOT NULL DEFAULT 'couple-main' REFERENCES pet_rooms(id),
  display_name  TEXT NOT NULL,
  avatar_emoji  TEXT NOT NULL DEFAULT '💛',
  last_seen_at  INTEGER NOT NULL DEFAULT 0
);

-- 3. Shared care diary / activity feed (who fed, petted, tucked Pikachu in)
CREATE TABLE IF NOT EXISTS care_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id     TEXT NOT NULL DEFAULT 'couple-main' REFERENCES pet_rooms(id),
  actor_id    TEXT NOT NULL REFERENCES couple_members(id),
  action_type TEXT NOT NULL,                    -- 'feed'|'pet'|'sleep'|'wake'|'clean'|'snack'|'gift'|'game'|'sync'
  message     TEXT NOT NULL,
  payload     TEXT NOT NULL DEFAULT '{}',
  created_at  INTEGER NOT NULL                  -- unix ms
);

CREATE INDEX IF NOT EXISTS idx_care_logs_room_time
  ON care_logs(room_id, created_at DESC);

-- 4. Couple interaction notes (love notes, pokes, gifts, wishes)
CREATE TABLE IF NOT EXISTS couple_notes (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id      TEXT NOT NULL DEFAULT 'couple-main' REFERENCES pet_rooms(id),
  sender_id    TEXT NOT NULL REFERENCES couple_members(id),
  receiver_id  TEXT NOT NULL REFERENCES couple_members(id),
  note_type    TEXT NOT NULL DEFAULT 'love_note', -- 'love_note'|'poke'|'gift'|'wish'
  content      TEXT NOT NULL,
  emoji        TEXT NOT NULL DEFAULT '💌',
  is_read      INTEGER NOT NULL DEFAULT 0,        -- 0 = unread, 1 = read
  created_at   INTEGER NOT NULL                   -- unix ms
);

CREATE INDEX IF NOT EXISTS idx_couple_notes_room_time
  ON couple_notes(room_id, created_at DESC);

-- Seed default shared room & 2 couple profiles (idempotent)
INSERT OR IGNORE INTO pet_rooms (id, pet_name)
VALUES ('couple-main', '皮卡丘');

INSERT OR IGNORE INTO couple_members (id, room_id, display_name, avatar_emoji)
VALUES
  ('partner_a', 'couple-main', '我', '⚡'),
  ('partner_b', 'couple-main', '寶貝', '💛');
