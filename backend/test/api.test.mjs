import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

/** Minimal in-memory D1 mock for testing Worker routes & optimistic locking */
function createMockD1() {
  const room = {
    id: 'couple-main',
    pet_name: '皮卡丘',
    energy: 92,
    mood: 74,
    hunger: 48,
    hygiene: 90,
    bond: 25,
    level: 1,
    coins: 120,
    weather_idx: 0,
    is_sleeping: 0,
    is_sick: 0,
    glitch_mode: 0,
    accessory: 'none',
    pending_event_id: null,
    outing_end_at: 0,
    outing_place: '',
    owned_accessories: '["none"]',
    inventory: '{"ketchup":2}',
    messes: '[]',
    gifts: '[]',
    snacks: '[]',
    memories: '["first_meet"]',
    version: 1,
    last_tick_at: 0,
    last_event_at: 0,
    last_mess_at: 0,
    updated_by: 'system',
    updated_at: 0
  };
  const members = [
    { id: 'partner_a', room_id: 'couple-main', display_name: '我', avatar_emoji: '⚡', last_seen_at: 0 },
    { id: 'partner_b', room_id: 'couple-main', display_name: '寶貝', avatar_emoji: '💛', last_seen_at: 0 }
  ];
  const logs = [];
  const notes = [];
  let logSeq = 1;
  let noteSeq = 1;

  return {
    prepare(sql) {
      const q = sql.replace(/\s+/g, ' ').trim();
      return {
        bind(...args) {
          return {
            async first() {
              if (q.startsWith('SELECT * FROM pet_rooms')) return { ...room };
              if (q.startsWith('SELECT version, updated_by, updated_at FROM pet_rooms')) {
                return { version: room.version, updated_by: room.updated_by, updated_at: room.updated_at };
              }
              if (q.startsWith('SELECT COUNT(*) AS cnt FROM couple_notes')) {
                const receiverId = args[1];
                const cnt = notes.filter((n) => n.receiver_id === receiverId && n.is_read === 0).length;
                return { cnt };
              }
              if (q.startsWith('SELECT display_name, avatar_emoji FROM couple_members')) {
                const m = members.find((x) => x.id === args[0]);
                return m ? { display_name: m.display_name, avatar_emoji: m.avatar_emoji } : null;
              }
              return null;
            },
            async all() {
              if (q.includes('FROM couple_members')) return { results: members.map((m) => ({ ...m })) };
              if (q.includes('FROM care_logs')) return { results: [...logs].reverse() };
              if (q.includes('FROM couple_notes')) return { results: [...notes].reverse() };
              return { results: [] };
            },
            async run() {
              if (q.startsWith('UPDATE couple_members SET last_seen_at')) {
                const m = members.find((x) => x.id === args[1]);
                if (m) m.last_seen_at = args[0];
                return { meta: { changes: 1 } };
              }
              if (q.startsWith('UPDATE couple_members SET display_name')) {
                const m = members.find((x) => x.id === args[3]);
                if (m) {
                  m.display_name = args[0];
                  m.avatar_emoji = args[1];
                  m.last_seen_at = args[2];
                }
                return { meta: { changes: 1 } };
              }
              if (q.startsWith('UPDATE pet_rooms SET')) {
                const expectedVer = args[args.length - 1];
                if (room.version !== expectedVer) return { meta: { changes: 0 } };
                room.energy = args[0];
                room.mood = args[1];
                room.hunger = args[2];
                room.hygiene = args[3];
                room.bond = args[4];
                room.level = args[5];
                room.coins = args[6];
                room.weather_idx = args[7];
                room.is_sleeping = args[8];
                room.is_sick = args[9];
                room.glitch_mode = args[10];
                room.accessory = args[11];
                room.pending_event_id = args[12];
                room.outing_end_at = args[13];
                room.outing_place = args[14];
                room.owned_accessories = args[15];
                room.inventory = args[16];
                room.messes = args[17];
                room.gifts = args[18];
                room.snacks = args[19];
                room.memories = args[20];
                room.version = args[21];
                room.last_tick_at = args[22];
                room.last_event_at = args[23];
                room.last_mess_at = args[24];
                room.updated_by = args[25];
                room.updated_at = args[26];
                return { meta: { changes: 1 } };
              }
              if (q.startsWith('INSERT INTO care_logs')) {
                const id = logSeq++;
                logs.push({
                  id,
                  room_id: args[0],
                  actor_id: args[1],
                  action_type: args[2],
                  message: args[3],
                  payload: args[4],
                  created_at: args[5]
                });
                return { meta: { changes: 1, last_row_id: id } };
              }
              if (q.startsWith('INSERT INTO couple_notes')) {
                const id = noteSeq++;
                notes.push({
                  id,
                  room_id: args[0],
                  sender_id: args[1],
                  receiver_id: args[2],
                  note_type: args[3],
                  content: args[4],
                  emoji: args[5],
                  is_read: 0,
                  created_at: args[6]
                });
                return { meta: { changes: 1, last_row_id: id } };
              }
              if (q.startsWith('UPDATE couple_notes SET is_read = 1')) {
                const n = notes.find((x) => x.id === args[0] && x.receiver_id === args[2]);
                if (n) n.is_read = 1;
                return { meta: { changes: n ? 1 : 0 } };
              }
              return { meta: { changes: 0 } };
            }
          };
        }
      };
    }
  };
}

function makeEnv() {
  return {
    DB: createMockD1(),
    PARTNER_A_TOKEN: 'secret-token-a',
    PARTNER_B_TOKEN: 'secret-token-b',
    ALLOWED_ORIGINS: 'https://liu8908167.github.io'
  };
}

function req(path, { method = 'GET', token = null, body = null } = {}) {
  const headers = { Origin: 'https://liu8908167.github.io' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== null) headers['Content-Type'] = 'application/json';
  return new Request(`https://api.example.com${path}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined
  });
}

test('health endpoint is public and returns ok', async () => {
  const env = makeEnv();
  const res = await worker.fetch(req('/api/health'), env);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.storage, 'cloudflare-d1');
});

test('rejects missing or wrong couple token with 401', async () => {
  const env = makeEnv();
  const res1 = await worker.fetch(req('/api/room'), env);
  assert.equal(res1.status, 401);

  const res2 = await worker.fetch(req('/api/room', { token: 'wrong-token' }), env);
  assert.equal(res2.status, 401);
});

test('couple room save, optimistic locking, and love notes workflow', async () => {
  const env = makeEnv();

  // 1. Partner A reads room
  const r1 = await worker.fetch(req('/api/room', { token: 'secret-token-a' }), env);
  assert.equal(r1.status, 200);
  const d1 = await r1.json();
  assert.equal(d1.room.version, 1);
  assert.equal(d1.meId, 'partner_a');

  // 2. Partner A saves room + logs feeding
  const r2 = await worker.fetch(req('/api/room', {
    method: 'PUT',
    token: 'secret-token-a',
    body: {
      expectedVersion: 1,
      state: { ...d1.room.state, hunger: 85, isSleeping: true },
      careLog: { actionType: 'feed', message: '餵皮卡丘吃了草莓蛋糕 🍰' }
    }
  }), env);
  assert.equal(r2.status, 200);
  const d2 = await r2.json();
  assert.equal(d2.room.version, 2);
  assert.equal(d2.room.state.hunger, 85);
  assert.equal(d2.room.state.isSleeping, true);

  // 3. Partner B attempts stale write with version 1 -> 409 conflict with latest state
  const r3 = await worker.fetch(req('/api/room', {
    method: 'PUT',
    token: 'secret-token-b',
    body: { expectedVersion: 1, state: { ...d1.room.state, mood: 99 } }
  }), env);
  assert.equal(r3.status, 409);
  const d3 = await r3.json();
  assert.equal(d3.code, 'VERSION_CONFLICT');
  assert.equal(d3.latest.version, 2);

  // 4. Partner A leaves a love note for Partner B
  const r4 = await worker.fetch(req('/api/notes', {
    method: 'POST',
    token: 'secret-token-a',
    body: { noteType: 'love_note', emoji: '💌', content: '記得幫皮卡丘蓋被子喔！' }
  }), env);
  assert.equal(r4.status, 201);
  const d4 = await r4.json();
  assert.equal(d4.note.receiverId, 'partner_b');

  // 5. Partner B heartbeat shows 1 unread note & Partner A online
  const r5 = await worker.fetch(req('/api/heartbeat', { method: 'POST', token: 'secret-token-b' }), env);
  assert.equal(r5.status, 200);
  const d5 = await r5.json();
  assert.equal(d5.unreadNotes, 1);
  assert.equal(d5.roomVersion, 2);
  assert.equal(d5.partner.isOnline, true);

  // 6. Partner B marks note as read
  const r6 = await worker.fetch(req(`/api/notes/${d4.note.id}/read`, { method: 'PATCH', token: 'secret-token-b' }), env);
  assert.equal(r6.status, 200);

  const r7 = await worker.fetch(req('/api/heartbeat', { method: 'POST', token: 'secret-token-b' }), env);
  const d7 = await r7.json();
  assert.equal(d7.unreadNotes, 0);
});
