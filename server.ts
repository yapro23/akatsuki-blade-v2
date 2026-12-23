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
]);
const ALLOWED_STAGES = new Set(['shrine', 'bamboo', 'bridge', 'mirror', 'wisteria', 'crater']);
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface ClientMeta {
  ws: WebSocket;
  uid: string;
  displayName: string;
  friendCode: string;
  fighterId: string;
  roomCode: string | null;
  slot: 0 | 1 | null;
  authed: boolean;
}

interface RoomPlayer {
  meta: ClientMeta;
  ready: boolean;
  rematch: boolean;
}

interface Room {
  code: string;
  isPublic: boolean;
  stageId: string;
  status: 'waiting' | 'in_match' | 'finished';
  players: [RoomPlayer | null, RoomPlayer | null];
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

function serializeRoom(room: Room) {
  return {
    roomCode: room.code,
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
            ready: p.ready,
            connected: p.meta.ws.readyState === WebSocket.OPEN,
          }
        : null
    ) as [unknown, unknown],
  };
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoomState(room: Room) {
  const serialized = serializeRoom(room);
  for (const slot of [0, 1] as const) {
    const p = room.players[slot];
    if (p) {
      sendJson(p.meta.ws, {
        type: 'lobby:state',
        room: serialized,
        yourSlot: slot,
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
  const otherSlot: 0 | 1 = oldSlot === 0 ? 1 : 0;
  const other = room.players[otherSlot];

  if (!other) {
    rooms.delete(room.code);
    return;
  }

  if (room.status === 'in_match' && notifyLeave) {
    room.status = 'waiting';
    room.matchId = null;
    other.ready = false;
    other.rematch = false;
    sendJson(other.meta.ws, {
      type: 'match:opponentLeft',
      message: `${meta.displayName} left the match.`,
    });
  }

  // Promote remaining player to host slot 0 so they can invite someone new
  if (oldSlot === 0) {
    room.players[0] = other;
    room.players[1] = null;
    other.meta.slot = 0;
    other.ready = false;
    other.rematch = false;
  } else {
    other.ready = false;
    other.rematch = false;
  }
  broadcastRoomState(room);
}

function startMatchIfReady(room: Room) {
  const p0 = room.players[0];
  const p1 = room.players[1];
  if (!p0 || !p1) return;
  if (!p0.ready || !p1.ready) return;

  room.status = 'in_match';
  room.matchId = `m_${room.code}_${Date.now()}`;
  p0.rematch = false;
  p1.rematch = false;
  const serialized = serializeRoom(room);
  sendJson(p0.meta.ws, {
    type: 'match:start',
    room: serialized,
    yourSlot: 0,
    matchId: room.matchId,
  });
  sendJson(p1.meta.ws, {
    type: 'match:start',
    room: serialized,
    yourSlot: 1,
    matchId: room.matchId,
  });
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
        const room: Room = {
          code,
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

      if (type === 'lobby:quickmatch') {
        removeClientFromRoom(meta);
        meta.fighterId = sanitizeFighter(msg.fighterId);
        // Find an open public waiting room hosted by someone else
        let found: Room | null = null;
        for (const r of rooms.values()) {
          if (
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
        if (room.players[0]?.meta.uid === meta.uid) {
          broadcastRoomState(room);
          return;
        }
        if (room.players[1]) {
          sendJson(ws, { type: 'lobby:error', message: `Room ${rawCode} is already full.` });
          return;
        }
        removeClientFromRoom(meta);
        meta.fighterId = sanitizeFighter(msg.fighterId);
        room.players[1] = { meta, ready: false, rematch: false };
        room.status = 'waiting';
        meta.roomCode = room.code;
        meta.slot = 1;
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
      const otherSlot: 0 | 1 = meta.slot === 0 ? 1 : 0;
      const otherPlayer = room.players[otherSlot];
      if (!myPlayer) return;

      if (type === 'lobby:select') {
        meta.fighterId = sanitizeFighter(msg.fighterId);
        myPlayer.ready = false;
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
        startMatchIfReady(room);
        return;
      }

      if (type === 'lobby:rematch') {
        myPlayer.rematch = true;
        myPlayer.ready = true;
        if (room.players[0]?.rematch && room.players[1]?.rematch) {
          startMatchIfReady(room);
        } else {
          broadcastRoomState(room);
        }
        return;
      }

      if (type === 'match:input' && otherPlayer) {
        sendJson(otherPlayer.meta.ws, {
          type: 'match:input',
          fromSlot: meta.slot,
          input: msg.input,
        });
        return;
      }

      if (type === 'match:ability' && otherPlayer) {
        sendJson(otherPlayer.meta.ws, {
          type: 'match:ability',
          fromSlot: meta.slot,
          slot: msg.slot,
        });
        return;
      }

      if (type === 'match:clashTap' && otherPlayer) {
        sendJson(otherPlayer.meta.ws, {
          type: 'match:clashTap',
          fromSlot: meta.slot,
        });
        return;
      }

      if (type === 'match:snapshot' && meta.slot === 0 && otherPlayer) {
        sendJson(otherPlayer.meta.ws, {
          type: 'match:snapshot',
          snapshot: msg.snapshot,
        });
        return;
      }

      if (type === 'match:end' && meta.slot === 0) {
        room.status = 'finished';
        if (room.players[0]) {
          room.players[0].ready = false;
          room.players[0].rematch = false;
        }
        if (room.players[1]) {
          room.players[1].ready = false;
          room.players[1].rematch = false;
        }
        const matchId = room.matchId ?? `m_${room.code}_${Date.now()}`;
        if (otherPlayer) {
          sendJson(otherPlayer.meta.ws, {
            type: 'match:end',
            winnerSlot: msg.winnerSlot,
            stats: msg.stats,
            matchId,
          });
        }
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
