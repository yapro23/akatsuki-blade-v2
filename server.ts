import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_FIGHTERS = new Set([
  'goku',
  'naruto',
  'luffy',
  'ichigo',
  'sasuke',
  'megumi',
  'yuta',
  'itachi',
  'sukuna',
  'gojo',
  'yuji',
  'zoro',
  'vegeta',
  'madara',
  'toji',
  'tanjiro',
  'levi',
  'saitama',
  'broly',
  'aizen',
  'mahoraga',
  'killua',
  'jinwoo',
  'rengoku',
  'escanor',
  'kenjaku',
  'kaguya',
  'pain',
]);
const ALLOWED_STAGES = new Set(['shrine', 'bamboo', 'bridge', 'mirror', 'wisteria', 'crater']);
const ALLOWED_EXTRAS = new Set(['summon_mahoraga', 'summon_igris', 'kurama_link_mode']);
const ALLOWED_TITLES = new Set([
  'special_grade',
  'progenitor_of_chakra',
  'rogue_ninja',
  'divine_general',
  'god_of_amegakure',
]);
const ALLOWED_RAIDS = new Set([
  'taming_mahoraga',
  'arising_igris',
  'taming_kurama',
  'shibuya_incident',
  'final_valley',
  'rabbit_goddess',
  'destruction_of_konoha',
]);
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface ClientMeta {
  ws: WebSocket;
  uid: string;
  displayName: string;
  friendCode: string;
  fighterId: string;
  level: number;
  extraAbility: string | null;
  equippedTitle: string | null;
  roomCode: string | null;
  slot: 0 | 1 | 2 | null;
  authed: boolean;
}

interface RoomPlayer {
  meta: ClientMeta;
  ready: boolean;
  rematch: boolean;
}

type ServerRaidId =
  | 'taming_mahoraga'
  | 'arising_igris'
  | 'taming_kurama'
  | 'shibuya_incident'
  | 'final_valley'
  | 'rabbit_goddess'
  | 'destruction_of_konoha';

interface Room {
  code: string;
  kind: 'duel' | 'raid';
  raidId?: ServerRaidId;
  maxPlayers: 2 | 3;
  isPublic: boolean;
  stageId: string;
  status: 'waiting' | 'in_match' | 'finished';
  players: Array<RoomPlayer | null>;
  matchId: string | null;
  createdAt: number;
}

const rooms = new Map<string, Room>();

function makeRoomCode(): string {
  for (let i = 0; i < 20; i++) {
    let code = '';
    for (let j = 0; j < 6; j++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `AK${Math.floor(1000 + Math.random() * 8999)}`;
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Fighter';
  const s = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
  return s.length >= 2 ? s : 'Fighter';
}

function sanitizeFighter(raw: unknown): string {
  if (typeof raw === 'string' && ALLOWED_FIGHTERS.has(raw)) return raw;
  return 'goku';
}

function sanitizeStage(raw: unknown): string {
  if (typeof raw === 'string' && ALLOWED_STAGES.has(raw)) return raw;
  return 'shrine';
}

function sanitizeLevel(raw: unknown): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : 1;
  return Math.max(1, Math.min(15, n));
}

function sanitizeExtra(raw: unknown): string | null {
  if (typeof raw === 'string' && ALLOWED_EXTRAS.has(raw)) return raw;
  return null;
}

function sanitizeTitle(raw: unknown): string | null {
  if (typeof raw === 'string' && ALLOWED_TITLES.has(raw)) return raw;
  return null;
}

function sanitizeRaid(raw: unknown): ServerRaidId {
  if (typeof raw === 'string' && ALLOWED_RAIDS.has(raw)) {
    return raw as ServerRaidId;
  }
  return 'taming_mahoraga';
}

function hasValidFinalValleyDuo(room: Room): boolean {
  const active = room.players.filter((p): p is RoomPlayer => p !== null);
  if (active.length !== 2) return false;
  const f0 = active[0].meta.fighterId;
  const f1 = active[1].meta.fighterId;
  const isUchiha = (id: string) => id === 'madara' || id === 'sasuke';
  return (f0 === 'naruto' && isUchiha(f1)) || (f1 === 'naruto' && isUchiha(f0));
}

function serializeRoom(room: Room) {
  return {
    roomCode: room.code,
    kind: room.kind,
    raidId: room.raidId,
    maxPlayers: room.maxPlayers,
    isPublic: room.isPublic,
    stageId: room.stageId,
    status: room.status,
    matchId: room.matchId,
    players: room.players.map((p) =>
      p
        ? {
            uid: p.meta.uid,
            displayName: p.meta.displayName,
            friendCode: p.meta.friendCode,
            fighterId: p.meta.fighterId,
            level: p.meta.level,
            extraAbility: p.meta.extraAbility,
            equippedTitle: p.meta.equippedTitle,
            ready: p.ready,
            connected: p.meta.ws.readyState === WebSocket.OPEN,
          }
        : null
    ),
  };
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoomState(room: Room) {
  const serialized = serializeRoom(room);
  for (let slot = 0; slot < room.players.length; slot++) {
    const p = room.players[slot];
    if (p) {
      sendJson(p.meta.ws, {
        type: 'lobby:state',
        room: serialized,
        yourSlot: slot as 0 | 1 | 2,
      });
    }
  }
}

function removeClientFromRoom(meta: ClientMeta, notifyLeave = true) {
  if (!meta.roomCode) return;
  const room = rooms.get(meta.roomCode);
  const oldSlot = meta.slot;
  meta.roomCode = null;
  meta.slot = null;
  if (!room || oldSlot === null) return;

  room.players[oldSlot] = null;
  const remaining = room.players.filter((p): p is RoomPlayer => p !== null);

  if (remaining.length === 0) {
    rooms.delete(room.code);
    return;
  }

  if (room.status === 'in_match' && notifyLeave) {
    room.status = 'waiting';
    room.matchId = null;
    for (const p of remaining) {
      p.ready = false;
      p.rematch = false;
      sendJson(p.meta.ws, {
        type: 'match:opponentLeft',
        message: `${meta.displayName} left the match.`,
      });
    }
  }

  // Compact slots so host is always slot 0
  const nextPlayers: Array<RoomPlayer | null> = Array.from({ length: room.maxPlayers }, (_, i) => remaining[i] ?? null);
  room.players = nextPlayers;
  for (let i = 0; i < room.players.length; i++) {
    const p = room.players[i];
    if (p) {
      p.meta.slot = i as 0 | 1 | 2;
      p.ready = false;
      p.rematch = false;
    }
  }
  broadcastRoomState(room);
}

function startMatchIfReady(room: Room) {
  if (room.kind === 'raid') {
    const host = room.players[0];
    if (!host) return;
    const joined = room.players.filter((p): p is RoomPlayer => p !== null);
    if (joined.some((p) => !p.ready)) return;
    launchRoomMatch(room);
    return;
  }
  const p0 = room.players[0];
  const p1 = room.players[1];
  if (!p0 || !p1) return;
  if (!p0.ready || !p1.ready) return;
  launchRoomMatch(room);
}

function launchRoomMatch(room: Room) {
  room.status = 'in_match';
  room.matchId = `${room.kind}_${room.code}_${Date.now()}`;
  const serialized = serializeRoom(room);
  for (let slot = 0; slot < room.players.length; slot++) {
    const p = room.players[slot];
    if (p) {
      p.rematch = false;
      sendJson(p.meta.ws, {
        type: 'match:start',
        room: serialized,
        yourSlot: slot as 0 | 1 | 2,
        matchId: room.matchId,
      });
    }
  }
}

async function bootstrap() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 262_144,
  });

  wss.on('connection', (ws) => {
    const meta: ClientMeta = {
      ws,
      uid: '',
      displayName: 'Fighter',
      friendCode: '000000',
      fighterId: 'goku',
      level: 1,
      extraAbility: null,
      equippedTitle: null,
      roomCode: null,
      slot: null,
      authed: false,
    };

    ws.on('message', (raw) => {
      if (typeof raw !== 'string' && !Buffer.isBuffer(raw)) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'ping') {
        sendJson(ws, { type: 'pong' });
        return;
      }

      if (type === 'auth') {
        const uid = typeof msg.uid === 'string' ? msg.uid.trim().slice(0, 128) : '';
        if (!uid) {
          sendJson(ws, { type: 'lobby:error', message: 'Invalid player identity.' });
          return;
        }
        meta.uid = uid;
        meta.displayName = sanitizeName(msg.displayName);
        meta.friendCode =
          typeof msg.friendCode === 'string' && /^[A-Z0-9]{6}$/.test(msg.friendCode)
            ? msg.friendCode
            : '000000';
        meta.fighterId = sanitizeFighter(msg.fighterId);
        meta.level = sanitizeLevel(msg.level);
        meta.extraAbility = sanitizeExtra(msg.extraAbility);
        meta.equippedTitle = sanitizeTitle(msg.equippedTitle);
        meta.authed = true;
        return;
      }

      if (!meta.authed) {
        sendJson(ws, { type: 'lobby:error', message: 'Sign in first to play online.' });
        return;
      }

      if (type === 'lobby:create') {
        removeClientFromRoom(meta);
        const code = makeRoomCode();
        meta.fighterId = sanitizeFighter(msg.fighterId);
        meta.level = sanitizeLevel(msg.level);
        meta.extraAbility = sanitizeExtra(msg.extraAbility);
        if (msg.equippedTitle !== undefined) meta.equippedTitle = sanitizeTitle(msg.equippedTitle);
        const room: Room = {
          code,
          kind: 'duel',
          maxPlayers: 2,
          isPublic: Boolean(msg.isPublic),
          stageId: sanitizeStage(msg.stageId),
          status: 'waiting',
          players: [{ meta, ready: false, rematch: false }, null],
          matchId: null,
          createdAt: Date.now(),
        };
        meta.roomCode = code;
        meta.slot = 0;
        rooms.set(code, room);
        broadcastRoomState(room);
        return;
      }

      if (type === 'lobby:createRaid') {
        const raidId = sanitizeRaid(msg.raidId);
        if (raidId === 'rabbit_goddess' && msg.tokenSpent !== true) {
          sendJson(ws, {
            type: 'lobby:error',
            message: 'Host must spend 1x Six Paths Seal Token to open The Rabbit Goddess raid.',
          });
          return;
        }
        removeClientFromRoom(meta);
        const code = makeRoomCode();
        meta.fighterId = sanitizeFighter(msg.fighterId);
        meta.level = sanitizeLevel(msg.level);
        meta.extraAbility = sanitizeExtra(msg.extraAbility);
        if (msg.equippedTitle !== undefined) meta.equippedTitle = sanitizeTitle(msg.equippedTitle);
        const defaultStage =
          raidId === 'arising_igris' || raidId === 'rabbit_goddess'
            ? 'mirror'
            : raidId === 'taming_kurama'
              ? 'bamboo'
              : raidId === 'shibuya_incident'
                ? 'shrine'
                : 'crater';
        const maxPlayers: 2 | 3 = raidId === 'final_valley' ? 2 : 3;
        const players: Array<RoomPlayer | null> =
          maxPlayers === 2
            ? [{ meta, ready: true, rematch: false }, null]
            : [{ meta, ready: true, rematch: false }, null, null];
        const room: Room = {
          code,
          kind: 'raid',
          raidId,
          maxPlayers,
          isPublic: false,
          stageId: sanitizeStage(msg.stageId ?? defaultStage),
          status: 'waiting',
          players,
          matchId: null,
          createdAt: Date.now(),
        };
        meta.roomCode = code;
        meta.slot = 0;
        rooms.set(code, room);
        broadcastRoomState(room);
        return;
      }

      if (type === 'lobby:quickmatch') {
        removeClientFromRoom(meta);
        meta.fighterId = sanitizeFighter(msg.fighterId);
        meta.level = sanitizeLevel(msg.level);
        meta.extraAbility = sanitizeExtra(msg.extraAbility);
        if (msg.equippedTitle !== undefined) meta.equippedTitle = sanitizeTitle(msg.equippedTitle);
        // Find an open public waiting duel room hosted by someone else
        let found: Room | null = null;
        for (const r of rooms.values()) {
          if (
            r.kind === 'duel' &&
            r.isPublic &&
            r.status === 'waiting' &&
            r.players[0] &&
            !r.players[1] &&
            r.players[0].meta.uid !== meta.uid
          ) {
            found = r;
            break;
          }
        }
        if (found) {
          found.players[1] = { meta, ready: false, rematch: false };
          meta.roomCode = found.code;
          meta.slot = 1;
          broadcastRoomState(found);
        } else {
          const code = makeRoomCode();
          const room: Room = {
            code,
            kind: 'duel',
            maxPlayers: 2,
            isPublic: true,
            stageId: sanitizeStage(msg.stageId),
            status: 'waiting',
            players: [{ meta, ready: false, rematch: false }, null],
            matchId: null,
            createdAt: Date.now(),
          };
          meta.roomCode = code;
          meta.slot = 0;
          rooms.set(code, room);
          broadcastRoomState(room);
        }
        return;
      }

      if (type === 'lobby:join') {
        const rawCode = typeof msg.roomCode === 'string' ? msg.roomCode.trim().toUpperCase() : '';
        if (!/^[A-Z0-9]{6}$/.test(rawCode)) {
          sendJson(ws, { type: 'lobby:error', message: 'Enter a valid 6-character room code.' });
          return;
        }
        const room = rooms.get(rawCode);
        if (!room) {
          sendJson(ws, { type: 'lobby:error', message: `Room ${rawCode} was not found.` });
          return;
        }
        const existingIdx = room.players.findIndex((p) => p?.meta.uid === meta.uid);
        if (existingIdx !== -1) {
          broadcastRoomState(room);
          return;
        }
        const openIdx = room.players.findIndex((p) => p === null);
        if (openIdx === -1) {
          sendJson(ws, { type: 'lobby:error', message: `Room ${rawCode} is already full.` });
          return;
        }
        removeClientFromRoom(meta);
        meta.fighterId = sanitizeFighter(msg.fighterId);
        meta.level = sanitizeLevel(msg.level);
        meta.extraAbility = sanitizeExtra(msg.extraAbility);
        if (msg.equippedTitle !== undefined) meta.equippedTitle = sanitizeTitle(msg.equippedTitle);
        room.players[openIdx] = { meta, ready: false, rematch: false };
        room.status = 'waiting';
        meta.roomCode = room.code;
        meta.slot = openIdx as 0 | 1 | 2;
        broadcastRoomState(room);
        return;
      }

      if (type === 'lobby:leave') {
        removeClientFromRoom(meta);
        sendJson(ws, { type: 'lobby:left' });
        return;
      }

      if (!meta.roomCode || meta.slot === null) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const myPlayer = room.players[meta.slot];
      if (!myPlayer) return;

      const sendToOthers = (payload: unknown) => {
        for (let i = 0; i < room.players.length; i++) {
          if (i !== meta.slot && room.players[i]) {
            sendJson(room.players[i]!.meta.ws, payload);
          }
        }
      };

      if (type === 'lobby:select') {
        meta.fighterId = sanitizeFighter(msg.fighterId);
        if (msg.level !== undefined) meta.level = sanitizeLevel(msg.level);
        if (msg.extraAbility !== undefined) meta.extraAbility = sanitizeExtra(msg.extraAbility);
        if (msg.equippedTitle !== undefined) meta.equippedTitle = sanitizeTitle(msg.equippedTitle);
        if (room.kind === 'duel') myPlayer.ready = false;
        broadcastRoomState(room);
        return;
      }

      if (type === 'lobby:stage') {
        if (meta.slot === 0) {
          room.stageId = sanitizeStage(msg.stageId);
          broadcastRoomState(room);
        }
        return;
      }

      if (type === 'lobby:ready') {
        myPlayer.ready = Boolean(msg.ready);
        broadcastRoomState(room);
        if (room.kind === 'duel') startMatchIfReady(room);
        return;
      }

      if (type === 'raid:start') {
        if (room.kind === 'raid' && meta.slot === 0) {
          if (room.raidId === 'final_valley' && !hasValidFinalValleyDuo(room)) {
            sendJson(ws, {
              type: 'lobby:error',
              message:
                'The Final Valley requires exactly 2 players: one using NARUTO and the other using MADARA or SASUKE!',
            });
            return;
          }
          launchRoomMatch(room);
        }
        return;
      }

      if (type === 'lobby:rematch') {
        myPlayer.rematch = true;
        myPlayer.ready = true;
        const active = room.players.filter((p): p is RoomPlayer => p !== null);
        if (active.length >= (room.kind === 'raid' ? 1 : 2) && active.every((p) => p.rematch)) {
          if (room.raidId === 'final_valley' && !hasValidFinalValleyDuo(room)) {
            sendJson(ws, {
              type: 'lobby:error',
              message:
                'The Final Valley requires NARUTO + MADARA (or SASUKE) to rematch!',
            });
            broadcastRoomState(room);
          } else {
            launchRoomMatch(room);
          }
        } else {
          broadcastRoomState(room);
        }
        return;
      }

      if (type === 'match:input') {
        const host = room.players[0];
        if (room.kind === 'raid' && meta.slot !== 0 && host) {
          sendJson(host.meta.ws, {
            type: 'match:input',
            fromSlot: meta.slot,
            input: msg.input,
          });
        } else {
          sendToOthers({
            type: 'match:input',
            fromSlot: meta.slot,
            input: msg.input,
          });
        }
        return;
      }

      if (type === 'match:ability') {
        const host = room.players[0];
        if (room.kind === 'raid' && meta.slot !== 0 && host) {
          sendJson(host.meta.ws, {
            type: 'match:ability',
            fromSlot: meta.slot,
            slot: msg.slot,
          });
        } else {
          sendToOthers({
            type: 'match:ability',
            fromSlot: meta.slot,
            slot: msg.slot,
          });
        }
        return;
      }

      if (type === 'match:clashTap') {
        sendToOthers({
          type: 'match:clashTap',
          fromSlot: meta.slot,
        });
        return;
      }

      if (type === 'match:snapshot' && meta.slot === 0) {
        sendToOthers({
          type: 'match:snapshot',
          snapshot: msg.snapshot,
        });
        return;
      }

      if (type === 'match:end' && meta.slot === 0) {
        room.status = 'finished';
        for (const p of room.players) {
          if (p) {
            p.ready = false;
            p.rematch = false;
          }
        }
        const matchId = room.matchId ?? `${room.kind}_${room.code}_${Date.now()}`;
        sendToOthers({
          type: 'match:end',
          winnerSlot: msg.winnerSlot,
          stats: msg.stats,
          matchId,
        });
      }
    });

    ws.on('close', () => {
      removeClientFromRoom(meta);
    });
  });

  // Periodic stale room cleanup (older than 30 min with no active match)
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      if (now - room.createdAt > 30 * 60 * 1000 && room.status !== 'in_match') {
        const hasOpen = room.players.some((p) => p && p.meta.ws.readyState === WebSocket.OPEN);
        if (!hasOpen) rooms.delete(code);
      }
    }
  }, 60_000);

  server.listen(port, '0.0.0.0', () => {
    console.log(`Akatsuki Blade server listening on http://localhost:${port} (WS: /ws)`);
  });
}

void bootstrap();
