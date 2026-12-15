/**
 * Pikachu Tamagotchi — Free Forever Cloudflare Workers + D1 Backend
 * Supports:
 *   - Independent cloud save per partner (`room_partner_a` & `room_partner_b`)
 *   - Read-only partner room peek (`GET /api/partner/room`) for couple interaction
 *   - Future-ready `pokemonId`, `roomTheme`, and flexible `extraData` JSON bag
 *   - 2-user private couple auth (PARTNER_A_TOKEN / PARTNER_B_TOKEN)
 *   - Care diary logs, couple notes/pokes, and online presence heartbeat
 */

const SHARED_NOTES_ROOM = 'couple-shared';
const VALID_NOTE_TYPES = new Set(['love_note', 'poke', 'gift', 'wish']);
const VALID_ACTION_TYPES = new Set([
  'feed', 'pet', 'sleep', 'wake', 'clean', 'snack', 'gift', 'game', 'shop', 'weather', 'sync'
]);

/* ---------- Utilities ---------- */

function parseAllowedOrigins(env) {
  const raw = env.ALLOWED_ORIGINS || 'https://liu8908167.github.io,https://muse.ai,http://127.0.0.1:8765,http://localhost:8765';
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = parseAllowedOrigins(env);
  const allowOrigin = allowed.includes(origin) ? origin : allowed[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

function jsonResponse(data, status, request, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(request, env)
    }
  });
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function authenticate(request, env) {
  const auth = request.headers.get('Authorization') || '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  if (!token) return null;

  if (env.PARTNER_A_TOKEN && timingSafeEqual(token, env.PARTNER_A_TOKEN)) {
    return {
      id: 'partner_a',
      partnerId: 'partner_b',
      roomId: 'room_partner_a',
      partnerRoomId: 'room_partner_b'
    };
  }
  if (env.PARTNER_B_TOKEN && timingSafeEqual(token, env.PARTNER_B_TOKEN)) {
    return {
      id: 'partner_b',
      partnerId: 'partner_a',
      roomId: 'room_partner_b',
      partnerRoomId: 'room_partner_a'
    };
  }
  return null;
}

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function clampNum(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function serializeRoomRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    ownerId: row.owner_id,
    petName: row.pet_name,
    pokemonId: row.pokemon_id || 'pikachu',
    roomTheme: row.room_theme || 'fuji_tatami',
    version: row.version,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
    state: {
      energy: row.energy,
      mood: row.mood,
      hunger: row.hunger,
      hygiene: row.hygiene,
      bond: row.bond,
      level: row.level,
      coins: row.coins,
      weatherIdx: row.weather_idx,
      isSleeping: Boolean(row.is_sleeping),
      isSick: Boolean(row.is_sick),
      glitchMode: Boolean(row.glitch_mode),
      accessory: row.accessory,
      pendingEventId: row.pending_event_id || null,
      outingEndAt: row.outing_end_at,
      outingPlace: row.outing_place,
      ownedAccessories: safeJsonParse(row.owned_accessories, ['none']),
      inventory: safeJsonParse(row.inventory, {}),
      messes: safeJsonParse(row.messes, []),
      gifts: safeJsonParse(row.gifts, []),
      snacks: safeJsonParse(row.snacks, []),
      memories: safeJsonParse(row.memories, ['first_meet']),
      extraData: safeJsonParse(row.extra_data, {}),
      lastTickAt: row.last_tick_at,
      lastEventAt: row.last_event_at,
      lastMessAt: row.last_mess_at
    }
  };
}

async function touchPresence(env, userId, now) {
  await env.DB.prepare(
    'UPDATE couple_members SET last_seen_at = ? WHERE id = ?'
  ).bind(now, userId).run();
}

async function fetchMembers(env, now) {
  const { results } = await env.DB.prepare(
    'SELECT id, room_id, display_name, avatar_emoji, last_seen_at FROM couple_members'
  ).all();
  return (results || []).map((m) => ({
    id: m.id,
    roomId: m.room_id,
    displayName: m.display_name,
    avatarEmoji: m.avatar_emoji,
    lastSeenAt: m.last_seen_at,
    isOnline: m.last_seen_at > 0 && (now - m.last_seen_at) < 120_000
  }));
}

async function fetchRoomById(env, roomId) {
  const row = await env.DB.prepare(
    'SELECT * FROM pet_rooms WHERE id = ?'
  ).bind(roomId).first();
  return serializeRoomRow(row);
}

/* ---------- Route Handlers ---------- */

async function handleGetMe(env, user, request) {
  const now = Date.now();
  await touchPresence(env, user.id, now);
  const members = await fetchMembers(env, now);
  const me = members.find((m) => m.id === user.id) || null;
  const partner = members.find((m) => m.id === user.partnerId) || null;
  return jsonResponse({ me, partner }, 200, request, env);
}

async function handlePatchMe(env, user, request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return jsonResponse({ error: 'Invalid JSON body' }, 400, request, env);
  }
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 24) : null;
  const avatarEmoji = typeof body.avatarEmoji === 'string' ? body.avatarEmoji.trim().slice(0, 8) : null;
  if (!displayName && !avatarEmoji) {
    return jsonResponse({ error: 'Nothing to update' }, 400, request, env);
  }
  const current = await env.DB.prepare(
    'SELECT display_name, avatar_emoji FROM couple_members WHERE id = ?'
  ).bind(user.id).first();
  if (!current) {
    return jsonResponse({ error: 'Member not found' }, 404, request, env);
  }
  await env.DB.prepare(
    'UPDATE couple_members SET display_name = ?, avatar_emoji = ?, last_seen_at = ? WHERE id = ?'
  ).bind(
    displayName || current.display_name,
    avatarEmoji || current.avatar_emoji,
    Date.now(),
    user.id
  ).run();
  return handleGetMe(env, user, request);
}

async function handleHeartbeat(env, user, request) {
  const now = Date.now();
  await touchPresence(env, user.id, now);

  const [members, myRoomMeta, partnerRoomMeta, unreadRow] = await Promise.all([
    fetchMembers(env, now),
    env.DB.prepare('SELECT version, updated_by, updated_at FROM pet_rooms WHERE id = ?').bind(user.roomId).first(),
    env.DB.prepare('SELECT version, pet_name, pokemon_id, room_theme, energy, mood, hunger, is_sleeping, updated_at FROM pet_rooms WHERE id = ?').bind(user.partnerRoomId).first(),
    env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM couple_notes WHERE receiver_id = ? AND is_read = 0'
    ).bind(user.id).first()
  ]);

  const partner = members.find((m) => m.id === user.partnerId) || null;
  return jsonResponse({
    now,
    roomId: user.roomId,
    roomVersion: myRoomMeta ? myRoomMeta.version : 1,
    roomUpdatedBy: myRoomMeta ? myRoomMeta.updated_by : null,
    roomUpdatedAt: myRoomMeta ? myRoomMeta.updated_at : 0,
    unreadNotes: unreadRow ? unreadRow.cnt : 0,
    partner,
    partnerPetSummary: partnerRoomMeta ? {
      petName: partnerRoomMeta.pet_name,
      pokemonId: partnerRoomMeta.pokemon_id,
      roomTheme: partnerRoomMeta.room_theme,
      energy: partnerRoomMeta.energy,
      mood: partnerRoomMeta.mood,
      hunger: partnerRoomMeta.hunger,
      isSleeping: Boolean(partnerRoomMeta.is_sleeping),
      updatedAt: partnerRoomMeta.updated_at
    } : null
  }, 200, request, env);
}

async function handleGetRoom(env, user, request) {
  const now = Date.now();
  await touchPresence(env, user.id, now);

  const [room, partnerRoom, members, logsRes, notesRes] = await Promise.all([
    fetchRoomById(env, user.roomId),
    fetchRoomById(env, user.partnerRoomId),
    fetchMembers(env, now),
    env.DB.prepare(
      'SELECT id, actor_id, action_type, message, payload, created_at FROM care_logs WHERE room_id = ? ORDER BY created_at DESC LIMIT 30'
    ).bind(user.roomId).all(),
    env.DB.prepare(
      'SELECT id, sender_id, receiver_id, note_type, content, emoji, is_read, created_at FROM couple_notes ORDER BY created_at DESC LIMIT 30'
    ).all()
  ]);

  return jsonResponse({
    room,
    partnerRoom,
    members,
    meId: user.id,
    logs: (logsRes.results || []).map((l) => ({
      id: l.id,
      actorId: l.actor_id,
      actionType: l.action_type,
      message: l.message,
      payload: safeJsonParse(l.payload, {}),
      createdAt: l.created_at
    })),
    notes: (notesRes.results || []).map((n) => ({
      id: n.id,
      senderId: n.sender_id,
      receiverId: n.receiver_id,
      noteType: n.note_type,
      content: n.content,
      emoji: n.emoji,
      isRead: Boolean(n.is_read),
      createdAt: n.created_at
    }))
  }, 200, request, env);
}

async function handleGetPartnerRoom(env, user, request) {
  const now = Date.now();
  await touchPresence(env, user.id, now);
  const [partnerRoom, members] = await Promise.all([
    fetchRoomById(env, user.partnerRoomId),
    fetchMembers(env, now)
  ]);
  const partner = members.find((m) => m.id === user.partnerId) || null;
  return jsonResponse({ partner, room: partnerRoom }, 200, request, env);
}

async function handlePutRoom(env, user, request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || !body.state || typeof body.state !== 'object') {
    return jsonResponse({ error: 'Missing state object' }, 400, request, env);
  }

  const now = Date.now();
  const s = body.state;
  const expectedVersion = Number.isInteger(body.expectedVersion) ? body.expectedVersion : null;
  const force = Boolean(body.force);

  const currentRow = await env.DB.prepare('SELECT * FROM pet_rooms WHERE id = ?').bind(user.roomId).first();
  if (!currentRow) {
    return jsonResponse({ error: 'Room not initialized' }, 500, request, env);
  }

  if (expectedVersion !== null && !force && currentRow.version !== expectedVersion) {
    return jsonResponse({
      error: 'Version conflict — newer save exists on another device',
      code: 'VERSION_CONFLICT',
      latest: serializeRoomRow(currentRow)
    }, 409, request, env);
  }

  const nextVersion = currentRow.version + 1;
  const petName = typeof body.petName === 'string' && body.petName.trim() ? body.petName.trim().slice(0, 24) : currentRow.pet_name;
  const pokemonId = typeof body.pokemonId === 'string' && body.pokemonId.trim() ? body.pokemonId.trim().slice(0, 32) : (currentRow.pokemon_id || 'pikachu');
  const roomTheme = typeof body.roomTheme === 'string' && body.roomTheme.trim() ? body.roomTheme.trim().slice(0, 40) : (currentRow.room_theme || 'fuji_tatami');

  const updateRes = await env.DB.prepare(`
    UPDATE pet_rooms SET
      pet_name = ?,
      pokemon_id = ?,
      room_theme = ?,
      energy = ?,
      mood = ?,
      hunger = ?,
      hygiene = ?,
      bond = ?,
      level = ?,
      coins = ?,
      weather_idx = ?,
      is_sleeping = ?,
      is_sick = ?,
      glitch_mode = ?,
      accessory = ?,
      pending_event_id = ?,
      outing_end_at = ?,
      outing_place = ?,
      owned_accessories = ?,
      inventory = ?,
      messes = ?,
      gifts = ?,
      snacks = ?,
      memories = ?,
      extra_data = ?,
      version = ?,
      last_tick_at = ?,
      last_event_at = ?,
      last_mess_at = ?,
      updated_by = ?,
      updated_at = ?
    WHERE id = ? AND version = ?
  `).bind(
    petName,
    pokemonId,
    roomTheme,
    clampNum(s.energy, 0, 100, currentRow.energy),
    clampNum(s.mood, 0, 100, currentRow.mood),
    clampNum(s.hunger, 0, 100, currentRow.hunger),
    clampNum(s.hygiene, 0, 100, currentRow.hygiene),
    clampNum(s.bond, 0, 100000, currentRow.bond),
    Math.max(1, Math.floor(clampNum(s.level, 1, 999, currentRow.level))),
    Math.max(0, Math.floor(clampNum(s.coins, 0, 9999999, currentRow.coins))),
    Math.max(0, Math.floor(clampNum(s.weatherIdx, 0, 20, currentRow.weather_idx))),
    s.isSleeping ? 1 : 0,
    s.isSick ? 1 : 0,
    s.glitchMode ? 1 : 0,
    typeof s.accessory === 'string' ? s.accessory.slice(0, 40) : currentRow.accessory,
    typeof s.pendingEventId === 'string' ? s.pendingEventId.slice(0, 60) : null,
    Math.max(0, Math.floor(clampNum(s.outingEndAt, 0, 9e15, currentRow.outing_end_at))),
    typeof s.outingPlace === 'string' ? s.outingPlace.slice(0, 60) : '',
    JSON.stringify(Array.isArray(s.ownedAccessories) ? s.ownedAccessories.slice(0, 50) : ['none']),
    JSON.stringify(s.inventory && typeof s.inventory === 'object' ? s.inventory : {}),
    JSON.stringify(Array.isArray(s.messes) ? s.messes.slice(0, 20) : []),
    JSON.stringify(Array.isArray(s.gifts) ? s.gifts.slice(0, 30) : []),
    JSON.stringify(Array.isArray(s.snacks) ? s.snacks.slice(0, 20) : []),
    JSON.stringify(Array.isArray(s.memories) ? s.memories.slice(0, 100) : ['first_meet']),
    JSON.stringify(s.extraData && typeof s.extraData === 'object' ? s.extraData : safeJsonParse(currentRow.extra_data, {})),
    nextVersion,
    Math.max(0, Math.floor(clampNum(s.lastTickAt, 0, 9e15, now))),
    Math.max(0, Math.floor(clampNum(s.lastEventAt, 0, 9e15, currentRow.last_event_at))),
    Math.max(0, Math.floor(clampNum(s.lastMessAt, 0, 9e15, currentRow.last_mess_at))),
    user.id,
    now,
    user.roomId,
    currentRow.version
  ).run();

  if (updateRes.meta && updateRes.meta.changes === 0) {
    const latest = await fetchRoomById(env, user.roomId);
    return jsonResponse({
      error: 'Concurrent update detected',
      code: 'VERSION_CONFLICT',
      latest
    }, 409, request, env);
  }

  if (body.careLog && typeof body.careLog.message === 'string' && body.careLog.message.trim()) {
    const actionType = VALID_ACTION_TYPES.has(body.careLog.actionType) ? body.careLog.actionType : 'sync';
    await env.DB.prepare(
      'INSERT INTO care_logs (room_id, actor_id, action_type, message, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(
      user.roomId,
      user.id,
      actionType,
      body.careLog.message.trim().slice(0, 200),
      JSON.stringify(body.careLog.payload || {}),
      now
    ).run();
  }

  await touchPresence(env, user.id, now);
  const updated = await fetchRoomById(env, user.roomId);
  return jsonResponse({ ok: true, room: updated }, 200, request, env);
}

async function handleGetLogs(env, user, request) {
  const url = new URL(request.url);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 30));
  const { results } = await env.DB.prepare(
    'SELECT id, actor_id, action_type, message, payload, created_at FROM care_logs WHERE room_id = ? ORDER BY created_at DESC LIMIT ?'
  ).bind(user.roomId, limit).all();
  return jsonResponse({
    logs: (results || []).map((l) => ({
      id: l.id,
      actorId: l.actor_id,
      actionType: l.action_type,
      message: l.message,
      payload: safeJsonParse(l.payload, {}),
      createdAt: l.created_at
    }))
  }, 200, request, env);
}

async function handlePostLog(env, user, request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body.message !== 'string' || !body.message.trim()) {
    return jsonResponse({ error: 'Missing message' }, 400, request, env);
  }
  const now = Date.now();
  const actionType = VALID_ACTION_TYPES.has(body.actionType) ? body.actionType : 'sync';
  const res = await env.DB.prepare(
    'INSERT INTO care_logs (room_id, actor_id, action_type, message, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(
    user.roomId,
    user.id,
    actionType,
    body.message.trim().slice(0, 200),
    JSON.stringify(body.payload || {}),
    now
  ).run();
  await touchPresence(env, user.id, now);
  return jsonResponse({
    ok: true,
    id: res.meta ? res.meta.last_row_id : null,
    createdAt: now
  }, 201, request, env);
}

async function handleGetNotes(env, request) {
  const url = new URL(request.url);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 30));
  const { results } = await env.DB.prepare(
    'SELECT id, sender_id, receiver_id, note_type, content, emoji, is_read, created_at FROM couple_notes ORDER BY created_at DESC LIMIT ?'
  ).bind(limit).all();
  return jsonResponse({
    notes: (results || []).map((n) => ({
      id: n.id,
      senderId: n.sender_id,
      receiverId: n.receiver_id,
      noteType: n.note_type,
      content: n.content,
      emoji: n.emoji,
      isRead: Boolean(n.is_read),
      createdAt: n.created_at
    }))
  }, 200, request, env);
}

async function handlePostNote(env, user, request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body.content !== 'string' || !body.content.trim()) {
    return jsonResponse({ error: 'Missing content' }, 400, request, env);
  }
  const now = Date.now();
  const noteType = VALID_NOTE_TYPES.has(body.noteType) ? body.noteType : 'love_note';
  const emoji = typeof body.emoji === 'string' && body.emoji.trim() ? body.emoji.trim().slice(0, 8) : '💌';
  const content = body.content.trim().slice(0, 300);

  const res = await env.DB.prepare(
    'INSERT INTO couple_notes (room_id, sender_id, receiver_id, note_type, content, emoji, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
  ).bind(SHARED_NOTES_ROOM, user.id, user.partnerId, noteType, content, emoji, now).run();

  await touchPresence(env, user.id, now);
  return jsonResponse({
    ok: true,
    note: {
      id: res.meta ? res.meta.last_row_id : null,
      senderId: user.id,
      receiverId: user.partnerId,
      noteType,
      content,
      emoji,
      isRead: false,
      createdAt: now
    }
  }, 201, request, env);
}

async function handleMarkNoteRead(env, user, noteId, request) {
  const idNum = Number(noteId);
  if (!Number.isInteger(idNum) || idNum <= 0) {
    return jsonResponse({ error: 'Invalid note id' }, 400, request, env);
  }
  await env.DB.prepare(
    'UPDATE couple_notes SET is_read = 1 WHERE id = ? AND receiver_id = ?'
  ).bind(idNum, user.id).run();
  return jsonResponse({ ok: true, id: idNum }, 200, request, env);
}

/* ---------- Main Worker Entry ---------- */

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'GET' && path === '/api/health') {
      return jsonResponse({ ok: true, service: 'pikachu-tamagotchi-api', storage: 'cloudflare-d1', mode: 'separate-partner-rooms' }, 200, request, env);
    }

    const user = authenticate(request, env);
    if (!user) {
      return jsonResponse({ error: 'Unauthorized: invalid or missing couple token' }, 401, request, env);
    }

    try {
      if (path === '/api/me' && request.method === 'GET') return handleGetMe(env, user, request);
      if (path === '/api/me' && request.method === 'PATCH') return handlePatchMe(env, user, request);
      if (path === '/api/heartbeat' && request.method === 'POST') return handleHeartbeat(env, user, request);
      if (path === '/api/room' && request.method === 'GET') return handleGetRoom(env, user, request);
      if (path === '/api/room' && request.method === 'PUT') return handlePutRoom(env, user, request);
      if (path === '/api/partner/room' && request.method === 'GET') return handleGetPartnerRoom(env, user, request);
      if (path === '/api/logs' && request.method === 'GET') return handleGetLogs(env, user, request);
      if (path === '/api/logs' && request.method === 'POST') return handlePostLog(env, user, request);
      if (path === '/api/notes' && request.method === 'GET') return handleGetNotes(env, request);
      if (path === '/api/notes' && request.method === 'POST') return handlePostNote(env, user, request);

      const noteReadMatch = path.match(/^\/api\/notes\/(\d+)\/read$/);
      if (noteReadMatch && request.method === 'PATCH') {
        return handleMarkNoteRead(env, user, noteReadMatch[1], request);
      }

      return jsonResponse({ error: 'Not Found' }, 404, request, env);
    } catch (err) {
      return jsonResponse({ error: 'Internal Server Error', detail: err.message }, 500, request, env);
    }
  }
};
