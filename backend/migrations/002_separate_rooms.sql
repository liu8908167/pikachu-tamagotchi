-- ============================================================================
-- Migration 002: Separate Pikachu saves per partner + future room/pokemon fields
-- ============================================================================

-- Add future-proof columns to pet_rooms (for different rooms, Pokemon, extra state)
ALTER TABLE pet_rooms ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'partner_a';
ALTER TABLE pet_rooms ADD COLUMN pokemon_id TEXT NOT NULL DEFAULT 'pikachu';
ALTER TABLE pet_rooms ADD COLUMN room_theme TEXT NOT NULL DEFAULT 'fuji_tatami';
ALTER TABLE pet_rooms ADD COLUMN extra_data TEXT NOT NULL DEFAULT '{}';

-- Seed two independent rooms: one for partner_a, one for partner_b
INSERT OR IGNORE INTO pet_rooms (id, owner_id, pet_name, pokemon_id, room_theme)
VALUES
  ('room_partner_a', 'partner_a', '皮卡丘', 'pikachu', 'fuji_tatami'),
  ('room_partner_b', 'partner_b', '皮卡丘', 'pikachu', 'fuji_tatami');

-- Point each partner to their own independent room
UPDATE couple_members SET room_id = 'room_partner_a' WHERE id = 'partner_a';
UPDATE couple_members SET room_id = 'room_partner_b' WHERE id = 'partner_b';
