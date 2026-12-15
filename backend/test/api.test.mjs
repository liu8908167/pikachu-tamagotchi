import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

function makeRoom(id, ownerId) {
  return {
    id,
    owner_id: ownerId,
    pet_name: '皮卡丘',
    pokemon_id: 'pikachu',
    room_theme: 'fuji_tatami',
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
    extra_data: '{}',
    version: 1,
    last_tick_at: 0,
    last_event_at: 0,
    last_mess_at: 0,
    updated_by: 'system',
    updated_at: 0
  };
}

function createMockD1() {
  const rooms = {
    room_partner_a: makeRoom('room_partner_a', 'partner_a'),
    room_partner_b: makeRoom('room_partner_b', 'partner_b')
  };
  const members = [
    { id: 'partner_a', room_id: 'room_partner_a', display_name: '我', avatar_emoji: '⚡', last_seen_at: 0 },
    { id: 'partner_b', room_id: 'room_partner_b', display_name: '寶貝', avatar_emoji: '💛', last_seen_at: 0 }
  ];
  const logs = [];
  const notes = [];
  let logSeq = 1;
  let noteSeq = 1;

  function makeExecutor(q, args) {
    return {
      async first() {
        if (q.startsWith('SELECT * FROM pet_rooms WHERE id = ?')) return rooms[args[0]] ? { ...rooms[args[0]] } : null;
        if (q.startsWith('SELECT version, updated_by, updated_at FROM pet_rooms WHERE id = ?')) {
          const r = rooms[args[0]];
          return r ? { version: r.version, updated_by: r.updated_by, updated_at: r.updated_at } : null;
        }
        if (q.startsWith('SELECT version, pet_name,')) {
          const r = rooms[args[0]];
          return r ? { ...r } : null;
        }
        if (q.startsWith('SELECT COUNT(*) AS cnt FROM couple_notes')) {
          const cnt = notes.filter((n) => n.receiver_id === args[0] && n.is_read === 0).length;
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
        if (q.includes('FROM care_logs')) return { results: logs.filter((l) => l.room_id === args[0]).reverse() };
        if (q.includes('FROM couple_notes')) return { results: [...notes].reverse() };
        return { results: [] };
      },
      async run() {
        if (q.startsWith('UPDATE couple_members SET last_seen_at')) {
          const m = members.find((x) => x.id === args[1]);
          if (m) m.last_seen_at = args[0];
          return { meta: { changes: 1 } };
        }
        if (q.startsWith('UPDATE pet_rooms SET')) {
          const roomId = args[args.length - 2];
          const expectedVer = args[args.length - 1];
          const r = rooms[roomId];
          if (!r || r.version !== expectedVer) return { meta: { changes: 0 } };
          r.pet_name = args[0];
          r.pokemon_id = args[1];
          r.room_theme = args[2];
          r.energy = args[3];
          r.mood = args[4];
          r.hunger = args[5];
          r.hygiene = args[6];
          r.bond = args[7];
          r.level = args[8];
          r.coins = args[9];
          r.weather_idx = args[10];
          r.is_sleeping = args[11];
          r.is_sick = args[12];
          r.glitch_mode = args[13];
          r.accessory = args[14];
          r.pending_event_id = args[15];
          r.outing_end_at = args[16];
          r.outing_place = args[17];
          r.owned_accessories = args[18];
          r.inventory = args[19];
          r.messes = args[20];
          r.gifts = args[21];
          r.snacks = args[22];
          r.memories = args[23];
          r.extra_data = args[24];
          r.version = args[25];
          r.last_tick_at = args[26];
          r.last_event_at = args[27];
          r.last_mess_at = args[28];
          r.updated_by = args[29];
          r.updated_at = args[30];
          return { meta: { changes: 1 } };
        }
        if (q.startsWith('INSERT INTO care_logs')) {
          const id = logSeq++;
          logs.push({ id, room_id: args[0], actor_id: args[1], action_type: args[2], message: args[3], payload: args[4], created_at: args[5] });
          return { meta: { changes: 1, last_row_id: id } };
        }
        if (q.startsWith('INSERT INTO couple_notes')) {
          const id = noteSeq++;
          notes.push({ id, room_id: args[0], sender_id: args[1], receiver_id: args[2], note_type: args[3], content: args[4], emoji: args[5], is_read: 0, created_at: args[6] });
          return { meta: { changes: 1, last_row_id: id } };
        }
        if (q.startsWith('UPDATE couple_notes SET is_read = 1')) {
          const n = notes.find((x) => x.id === args[0] && x.receiver_id === args[1]);
          if (n) n.is_read = 1;
          return { meta: { changes: n ? 1 : 0 } };
        }
        return { meta: { changes: 0 } };
      }
    };
  }

  return {
    prepare(sql) {
      const q = sql.replace(/\s+/g, ' ').trim();
      return {
        bind(...args) { return makeExecutor(q, args); },
        all() { return makeExecutor(q, []).all(); }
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

test('health endpoint returns separate-partner-rooms mode', async () => {
  const env = makeEnv();
  const res = await worker.fetch(req('/api/health'), env);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.mode, 'separate-partner-rooms');
});

test('partner A and partner B have completely isolated Pikachu saves but share couple notes', async () => {
  const env = makeEnv();

  // Partner A updates their own Pikachu
  const aGet = await (await worker.fetch(req('/api/room', { token: 'secret-token-a' }), env)).json();
  assert.equal(aGet.room.id, 'room_partner_a');

  const aPut = await worker.fetch(req('/api/room', {
    method: 'PUT',
    token: 'secret-token-a',
    body: {
      expectedVersion: 1,
      state: { ...aGet.room.state, hunger: 95, coins: 999, isSleeping: true }
    }
  }), env);
  assert.equal(aPut.status, 200);

  // Partner B's Pikachu is completely untouched!
  const bGet = await (await worker.fetch(req('/api/room', { token: 'secret-token-b' }), env)).json();
  assert.equal(bGet.room.id, 'room_partner_b');
  assert.equal(bGet.room.state.hunger, 48);
  assert.equal(bGet.room.state.coins, 120);
  assert.equal(bGet.room.state.isSleeping, false);

  // Partner B can peek at Partner A's Pikachu via /api/partner/room
  const peek = await (await worker.fetch(req('/api/partner/room', { token: 'secret-token-b' }), env)).json();
  assert.equal(peek.room.id, 'room_partner_a');
  assert.equal(peek.room.state.hunger, 95);
  assert.equal(peek.room.state.isSleeping, true);

  // Partner A sends a note to Partner B -> Partner B sees 1 unread in heartbeat
  await worker.fetch(req('/api/notes', {
    method: 'POST',
    token: 'secret-token-a',
    body: { noteType: 'love_note', emoji: '💌', content: '你的皮卡丘吃飽了嗎？' }
  }), env);

  const hb = await (await worker.fetch(req('/api/heartbeat', { method: 'POST', token: 'secret-token-b' }), env)).json();
  assert.equal(hb.unreadNotes, 1);
  assert.equal(hb.partnerPetSummary.hunger, 95);
});
