import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Coins,
  HelpCircle,
  Info,
  Lock,
  PackageOpen,
  RotateCcw,
  Shuffle,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from './firebase';
import {
  AbilityHudState,
  AIDifficulty,
  createEmptyInput,
  FighterConfig,
  FighterId,
  GameMode,
  HudSnapshot,
  InputState,
  PackTierConfig,
  PersistentStats,
  RARITY_META,
  Rarity,
  ScreenState,
  StageId,
  STAGES,
  STARTER_UNLOCKED,
  STARTING_COINS,
  TITLE_KEY_ART,
} from './game/types';
import { FIGHTERS, getFighterConfig } from './game/fighters';
import { FightingGameEngine } from './game/engine';
import { sound } from './game/sound';
import { PixelCanvasPortrait } from './components/PixelCanvasPortrait';
import { BattleHud } from './components/BattleHud';
import { ControlsModal } from './components/ControlsModal';
import { DomainClashOverlay } from './components/DomainClashOverlay';
import { FighterInfoModal } from './components/FighterInfoModal';
import { PackOpeningScreen } from './components/PackOpeningScreen';
import { OnlineHubModal } from './components/OnlineModal';
import { OnlineRoomState, ServerWsMessage } from './online/netTypes';
import { wsClient } from './online/wsClient';
import {
  acceptFriendRequest,
  declineFriendRequest,
  ensurePlayerProfile,
  FriendRequestDoc,
  FriendshipDoc,
  MatchInviteDoc,
  MatchRecordDoc,
  PlayerProfile,
  recordOnlineMatch,
  removeFriendRequest,
  removeFriendship,
  respondMatchInvite,
  sendFriendRequestByCode,
  sendMatchInvite,
  subscribeFriendRequests,
  subscribeFriends,
  subscribeMatchHistory,
  subscribeMatchInvites,
  updateProfileSettings,
} from './online/socialService';

interface ActiveOnlineMatch {
  roomCode: string;
  matchId: string;
  yourSlot: 0 | 1;
  p1Uid: string;
  p2Uid: string;
  p1Name: string;
  p2Name: string;
  p1Fighter: FighterId;
  p2Fighter: FighterId;
  stageId: StageId;
}

const STATS_KEY = 'akatsuki_blade_stats_v3';

const DEFAULT_STATS: PersistentStats = {
  totalWins: 0,
  winStreak: 0,
  bestStreak: 0,
  bestCombo: 0,
  matchesPlayed: 0,
  coins: STARTING_COINS,
  unlocked: [...STARTER_UNLOCKED],
  packsOpened: 0,
};

function loadStats(): PersistentStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return { ...DEFAULT_STATS, unlocked: [...STARTER_UNLOCKED] };
    const parsed = JSON.parse(raw) as Partial<PersistentStats>;
    const validIds = new Set(FIGHTERS.map((f) => f.id));
    const unlockedRaw = Array.isArray(parsed.unlocked)
      ? parsed.unlocked.filter((id): id is FighterId => validIds.has(id as FighterId))
      : [];
    const mergedUnlocked = Array.from(new Set([...STARTER_UNLOCKED, ...unlockedRaw]));
    return {
      totalWins: Number(parsed.totalWins) || 0,
      winStreak: Number(parsed.winStreak) || 0,
      bestStreak: Number(parsed.bestStreak) || 0,
      bestCombo: Number(parsed.bestCombo) || 0,
      matchesPlayed: Number(parsed.matchesPlayed) || 0,
      coins: typeof parsed.coins === 'number' ? Math.max(0, Math.floor(parsed.coins)) : STARTING_COINS,
      unlocked: mergedUnlocked,
      packsOpened: Number(parsed.packsOpened) || 0,
    };
  } catch {
    return { ...DEFAULT_STATS, unlocked: [...STARTER_UNLOCKED] };
  }
}

function saveStats(stats: PersistentStats) {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

function rollRarity(odds: Record<Rarity, number>): Rarity {
  const roll = Math.random() * 100;
  let acc = 0;
  for (const r of ['mythic', 'legendary', 'epic', 'rare', 'common'] as Rarity[]) {
    acc += odds[r] ?? 0;
    if (roll < acc) return r;
  }
  return 'common';
}

function pullFighterFromPack(tier: PackTierConfig, unlocked: FighterId[]): FighterConfig {
  const targetRarity = rollRarity(tier.odds);
  let pool = FIGHTERS.filter((f) => f.rarity === targetRarity);
  if (pool.length === 0) pool = FIGHTERS;

  const unownedInPool = pool.filter((f) => !unlocked.includes(f.id));
  if (unownedInPool.length > 0 && Math.random() < 0.72) {
    return unownedInPool[Math.floor(Math.random() * unownedInPool.length)];
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

const SAKURA_PETALS = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  left: `${(i * 6.8 + 4) % 98}%`,
  size: i % 3 === 0 ? 8 : 6,
  duration: `${8 + (i % 5) * 2.2}s`,
  delay: `${-(i * 1.1)}s`,
}));

function buildInitialAbilities(c: FighterConfig): AbilityHudState[] {
  return [
    {
      key: '1',
      name: c.skill1.name,
      shortLabel: c.skill1.shortLabel,
      cd: 0,
      maxCd: c.skill1.cooldownFrames,
      ready: true,
      accent: c.skill1.accent,
    },
    {
      key: '2',
      name: c.skill2.name,
      shortLabel: c.skill2.shortLabel,
      cd: 0,
      maxCd: c.skill2.cooldownFrames,
      ready: true,
      accent: c.skill2.accent,
    },
    {
      key: '3',
      name: c.summon.name,
      shortLabel: c.summon.shortLabel,
      roleLabel: c.summon.roleLabel ?? 'SUMMON',
      cd: 0,
      maxCd: c.summon.cooldownFrames,
      ready: true,
      accent: c.summon.color,
    },
    {
      key: '4',
      name: c.domain.name,
      shortLabel: c.domain.shortLabel,
      roleLabel: c.domain.roleLabel ?? (c.domain.isDomain ? 'DOMAIN' : 'ULTIMATE'),
      cd: 0,
      maxCd: c.domain.cooldownFrames,
      ready: true,
      accent: c.domain.accent,
    },
  ];
}

function buildInitialHud(p1Id: FighterId, p2Id: FighterId): HudSnapshot {
  const c1 = getFighterConfig(p1Id);
  const c2 = getFighterConfig(p2Id);
  return {
    p1: {
      id: c1.id,
      name: c1.name,
      series: c1.series,
      formLevel: 0,
      formName: 'Base',
      formBuffLabel: '',
      hp: c1.maxHp,
      displayHp: c1.maxHp,
      maxHp: c1.maxHp,
      awaken: 25,
      wins: 0,
      combo: 0,
      comboDamage: 0,
      guardPct: 100,
      statusBadges: [],
      accent: c1.palette.accent,
      nextFormReady: false,
      nextFormName: c1.form1.shortLabel,
      isMahoragaSwapReady: false,
      isPlayingMahoraga: false,
      abilities: buildInitialAbilities(c1),
    },
    p2: {
      id: c2.id,
      name: c2.name,
      series: c2.series,
      formLevel: 0,
      formName: 'Base',
      formBuffLabel: '',
      hp: c2.maxHp,
      displayHp: c2.maxHp,
      maxHp: c2.maxHp,
      awaken: 25,
      wins: 0,
      combo: 0,
      comboDamage: 0,
      guardPct: 100,
      statusBadges: [],
      accent: c2.palette.accent,
    },
    timer: 99,
    roundNumber: 1,
    phase: 'INTRO',
    activeDomain: null,
    activeSummons: [],
    callout: null,
    cutIn: null,
    domainClash: null,
    matchWinner: null,
    matchStats: null,
  };
}

function StatBlocks({ value, color }: { value: number; color: string }) {
  return (
    <div className="flex items-center gap-1">
      {Array.from({ length: 5 }).map((_, i) => (
        <span
          key={i}
          className="inline-block w-3 h-2 border border-black/60"
          style={{
            backgroundColor: i < value ? color : 'rgba(255,255,255,0.12)',
          }}
        />
      ))}
    </div>
  );
}

export default function App() {
  const [screen, setScreen] = useState<ScreenState>('TITLE');
  const [mode, setMode] = useState<GameMode>('1P');
  const [difficulty, setDifficulty] = useState<AIDifficulty>('normal');
  const [p1Id, setP1Id] = useState<FighterId>('goku');
  const [p2Id, setP2Id] = useState<FighterId>('gojo');
  const [selectSlot, setSelectSlot] = useState<0 | 1>(0);
  const [seriesFilter, setSeriesFilter] = useState<string>('All');
  const [stageId, setStageId] = useState<StageId>('shrine');
  const [muted, setMuted] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [infoFighterId, setInfoFighterId] = useState<FighterId | null>(null);
  const [stats, setStats] = useState<PersistentStats>(() => loadStats());

  // Online 1v1 & Friends state
  const [showOnline, setShowOnline] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [wsStatus, setWsStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [room, setRoom] = useState<OnlineRoomState | null>(null);
  const [yourSlot, setYourSlot] = useState<0 | 1 | null>(null);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [friends, setFriends] = useState<FriendshipDoc[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequestDoc[]>([]);
  const [matchInvites, setMatchInvites] = useState<MatchInviteDoc[]>([]);
  const [matchHistory, setMatchHistory] = useState<MatchRecordDoc[]>([]);
  const [onlineMatch, setOnlineMatch] = useState<ActiveOnlineMatch | null>(null);
  const [onlineFighter, setOnlineFighter] = useState<FighterId>('goku');
  const [onlineRematchSent, setOnlineRematchSent] = useState(false);
  const [showOnlineLeaveMenu, setShowOnlineLeaveMenu] = useState(false);
  const [onlineNotice, setOnlineNotice] = useState<string | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(() => buildInitialHud('goku', 'gojo'));
  const [matchResult, setMatchResult] = useState<{
    winner: 0 | 1 | 'draw';
    stats: NonNullable<HudSnapshot['matchStats']>;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<FightingGameEngine | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const mouseButtonsRef = useRef<Set<number>>(new Set());
  const onlineMatchRef = useRef<ActiveOnlineMatch | null>(null);
  const profileRef = useRef<PlayerProfile | null>(null);
  const roomRef = useRef<OnlineRoomState | null>(null);
  const pendingInviteRef = useRef<{ friendUid: string; friendName: string } | null>(null);

  onlineMatchRef.current = onlineMatch;
  profileRef.current = profile;
  roomRef.current = room;

  const p1Config = getFighterConfig(p1Id);
  const p2Config = getFighterConfig(p2Id);

  const incomingFriendRequestsCount = profile
    ? friendRequests.filter((r) => r.toUid === profile.uid).length
    : 0;
  const incomingMatchInvitesCount = profile
    ? matchInvites.filter((inv) => inv.toUid === profile.uid).length
    : 0;
  const onlineBadgeCount = incomingFriendRequestsCount + incomingMatchInvitesCount;

  const syncKeysToEngine = useCallback(() => {
    const engine = engineRef.current;
    const keys = keysRef.current;
    const net = onlineMatchRef.current;

    const p1: InputState = {
      left: keys.has('KeyA') || ((mode === '1P' || net !== null) && keys.has('ArrowLeft')),
      right: keys.has('KeyD') || ((mode === '1P' || net !== null) && keys.has('ArrowRight')),
      up: keys.has('KeyW') || ((mode === '1P' || net !== null) && keys.has('ArrowUp')),
      down: keys.has('KeyS') || ((mode === '1P' || net !== null) && keys.has('ArrowDown')),
      block: keys.has('KeyF'),
      light: keys.has('KeyJ'),
      heavy: keys.has('KeyK'),
      skill1: keys.has('Digit1') || keys.has('KeyE') || keys.has('KeyZ'),
      skill2: keys.has('Digit2') || keys.has('KeyL') || keys.has('KeyX'),
      summon: keys.has('Digit3') || keys.has('KeyC'),
      domain: keys.has('Digit4') || keys.has('KeyV'),
      transform: keys.has('KeyG') || keys.has('KeyR'),
      dash: keys.has('KeyQ') || keys.has('ShiftLeft') || keys.has('Space'),
    };

    if (net) {
      if (net.yourSlot === 1) {
        // Guest uses comfortable P1 bindings and streams them to Host
        wsClient.send({ type: 'match:input', input: p1 });
      } else {
        engine?.setKeyInput(0, p1);
      }
      return;
    }

    if (!engine) return;

    const p2: InputState =
      mode === '2P'
        ? {
            left: keys.has('ArrowLeft'),
            right: keys.has('ArrowRight'),
            up: keys.has('ArrowUp'),
            down: keys.has('ArrowDown'),
            block: keys.has('Numpad5') || keys.has('Quote'),
            light: keys.has('Numpad1') || keys.has('Comma'),
            heavy: keys.has('Numpad2') || keys.has('Period'),
            skill1: keys.has('Numpad3') || keys.has('Slash'),
            skill2: keys.has('Numpad4') || keys.has('Semicolon'),
            summon: keys.has('Numpad7'),
            domain: keys.has('Numpad8'),
            transform: keys.has('Numpad9'),
            dash: keys.has('Numpad0') || keys.has('Enter') || keys.has('ShiftRight'),
          }
        : createEmptyInput();

    engine.setKeyInput(0, p1);
    engine.setKeyInput(1, p2);
  }, [mode]);

  const syncMouseToEngine = useCallback(() => {
    const engine = engineRef.current;
    const btns = mouseButtonsRef.current;
    const net = onlineMatchRef.current;
    if (net && net.yourSlot === 1) {
      const keys = keysRef.current;
      wsClient.send({
        type: 'match:input',
        input: {
          left: keys.has('KeyA') || keys.has('ArrowLeft'),
          right: keys.has('KeyD') || keys.has('ArrowRight'),
          up: keys.has('KeyW') || keys.has('ArrowUp'),
          down: keys.has('KeyS') || keys.has('ArrowDown'),
          block: keys.has('KeyF'),
          light: keys.has('KeyJ') || btns.has(0),
          heavy: keys.has('KeyK') || btns.has(2),
          skill1: keys.has('Digit1') || keys.has('KeyE') || keys.has('KeyZ'),
          skill2: keys.has('Digit2') || keys.has('KeyL') || keys.has('KeyX'),
          summon: keys.has('Digit3') || keys.has('KeyC'),
          domain: keys.has('Digit4') || keys.has('KeyV'),
          transform: keys.has('KeyG') || keys.has('KeyR'),
          dash: keys.has('KeyQ') || keys.has('ShiftLeft') || keys.has('Space'),
        },
      });
      return;
    }
    if (!engine) return;
    engine.setMouseInput({
      light: btns.has(0),
      heavy: btns.has(2),
    });
  }, []);

  const refreshProfileRecord = useCallback(async (uid: string) => {
    try {
      const snap = await getDoc(doc(db, 'profiles', uid));
      if (snap.exists()) {
        setProfile(snap.data() as PlayerProfile);
      }
    } catch {
      // ignore transient refresh error
    }
  }, []);

  const persistOnlineMatchRecord = useCallback(
    async (
      net: ActiveOnlineMatch,
      winnerSlot: 0 | 1 | 'draw',
      matchId: string
    ) => {
      const me = profileRef.current;
      if (!me) return;
      const winnerUid =
        winnerSlot === 'draw' ? 'draw' : winnerSlot === 0 ? net.p1Uid : net.p2Uid;
      await recordOnlineMatch(me, {
        matchId,
        player1Uid: net.p1Uid,
        player2Uid: net.p2Uid,
        player1Name: net.p1Name,
        player2Name: net.p2Name,
        fighter1: net.p1Fighter,
        fighter2: net.p2Fighter,
        winnerUid,
        roomCode: net.roomCode,
      });
      await refreshProfileRecord(me.uid);
    },
    [refreshProfileRecord]
  );

  // Firebase Auth & Firestore Social Subscriptions
  useEffect(() => {
    let cleanupSocial: Array<() => void> = [];
    const clearSocial = () => {
      cleanupSocial.forEach((fn) => fn());
      cleanupSocial = [];
    };

    const unsubAuth = onAuthStateChanged(auth, async (u) => {
      clearSocial();
      setAuthReady(true);
      if (!u) {
        setProfile(null);
        setFriends([]);
        setFriendRequests([]);
        setMatchInvites([]);
        setMatchHistory([]);
        setRoom(null);
        setYourSlot(null);
        wsClient.disconnect();
        return;
      }

      try {
        const prof = await ensurePlayerProfile(u, 'goku');
        setProfile(prof);
        setOnlineFighter(prof.favoriteFighter || 'goku');
        wsClient.send({
          type: 'auth',
          uid: prof.uid,
          displayName: prof.displayName,
          friendCode: prof.friendCode,
          fighterId: prof.favoriteFighter || 'goku',
        });

        cleanupSocial.push(
          subscribeFriends(prof.uid, setFriends),
          subscribeFriendRequests(prof.uid, setFriendRequests),
          subscribeMatchInvites(prof.uid, setMatchInvites),
          subscribeMatchHistory(prof.uid, setMatchHistory)
        );
      } catch (err) {
        console.warn('Could not load online profile:', err);
        setLobbyError('Unable to load your online profile. Please try signing in again.');
      }
    });

    return () => {
      unsubAuth();
      clearSocial();
    };
  }, []);

  // WebSocket Status & Real-Time Message Handling
  useEffect(() => {
    const unsubStatus = wsClient.onStatus((st) => {
      setWsStatus(st);
      if (st === 'connected' && profileRef.current) {
        const p = profileRef.current;
        wsClient.send({
          type: 'auth',
          uid: p.uid,
          displayName: p.displayName,
          friendCode: p.friendCode,
          fighterId: p.favoriteFighter || 'goku',
        });
      }
    });

    const unsubMsg = wsClient.onMessage((msg: ServerWsMessage) => {
      switch (msg.type) {
        case 'lobby:state': {
          setRoom(msg.room);
          setYourSlot(msg.yourSlot);
          setLobbyError(null);
          if (pendingInviteRef.current && profileRef.current) {
            const pending = pendingInviteRef.current;
            pendingInviteRef.current = null;
            void sendMatchInvite(
              profileRef.current,
              pending.friendUid,
              pending.friendName,
              msg.room.roomCode,
              msg.room.stageId
            );
          }
          break;
        }
        case 'lobby:left': {
          setRoom(null);
          setYourSlot(null);
          break;
        }
        case 'lobby:error': {
          setLobbyError(msg.message);
          break;
        }
        case 'match:start': {
          const p1Slot = msg.room.players[0];
          const p2Slot = msg.room.players[1];
          if (!p1Slot || !p2Slot) return;

          sound.unlock();
          sound.menuConfirm();
          engineRef.current?.stop();
          engineRef.current = null;
          keysRef.current.clear();
          mouseButtonsRef.current.clear();

          const nextNet: ActiveOnlineMatch = {
            roomCode: msg.room.roomCode,
            matchId: msg.matchId,
            yourSlot: msg.yourSlot,
            p1Uid: p1Slot.uid,
            p2Uid: p2Slot.uid,
            p1Name: p1Slot.displayName,
            p2Name: p2Slot.displayName,
            p1Fighter: p1Slot.fighterId,
            p2Fighter: p2Slot.fighterId,
            stageId: msg.room.stageId,
          };
          setRoom(msg.room);
          setYourSlot(msg.yourSlot);
          setOnlineMatch(nextNet);
          setOnlineRematchSent(false);
          setShowOnlineLeaveMenu(false);
          setOnlineNotice(null);
          setP1Id(nextNet.p1Fighter);
          setP2Id(nextNet.p2Fighter);
          setStageId(nextNet.stageId);
          setMode('2P');
          setMatchResult(null);
          setShowOnline(false);
          setHud(buildInitialHud(nextNet.p1Fighter, nextNet.p2Fighter));
          setScreen('PLAYING');
          break;
        }
        case 'match:input': {
          const net = onlineMatchRef.current;
          if (net && net.yourSlot === 0 && msg.fromSlot === 1) {
            engineRef.current?.setKeyInput(1, msg.input);
          }
          break;
        }
        case 'match:ability': {
          const net = onlineMatchRef.current;
          if (net && net.yourSlot === 0 && msg.fromSlot === 1) {
            engineRef.current?.triggerAbilityForSlot(1, msg.slot);
          }
          break;
        }
        case 'match:clashTap': {
          const net = onlineMatchRef.current;
          if (net && net.yourSlot === 0 && msg.fromSlot === 1) {
            engineRef.current?.registerClashTap(1);
          }
          break;
        }
        case 'match:snapshot': {
          const net = onlineMatchRef.current;
          if (net && net.yourSlot === 1) {
            engineRef.current?.applyNetSnapshot(msg.snapshot);
          }
          break;
        }
        case 'match:end': {
          const net = onlineMatchRef.current;
          if (net && net.yourSlot === 1) {
            setMatchResult({ winner: msg.winnerSlot, stats: msg.stats });
            setScreen('MATCH_END');
            void persistOnlineMatchRecord(net, msg.winnerSlot, msg.matchId);
          }
          break;
        }
        case 'match:opponentLeft': {
          engineRef.current?.stop();
          engineRef.current = null;
          keysRef.current.clear();
          mouseButtonsRef.current.clear();
          setOnlineMatch(null);
          setOnlineRematchSent(false);
          setShowOnlineLeaveMenu(false);
          setMatchResult(null);
          setOnlineNotice(msg.message);
          setScreen('TITLE');
          setShowOnline(true);
          break;
        }
        case 'pong':
          break;
      }
    });

    return () => {
      unsubStatus();
      unsubMsg();
    };
  }, [persistOnlineMatchRecord]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showOnline) return;
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) &&
        (screen === 'PLAYING' || screen === 'PAUSED')
      ) {
        e.preventDefault();
      }

      if (e.code === 'Escape') {
        if (infoFighterId) {
          setInfoFighterId(null);
          return;
        }
        if (showControls) {
          setShowControls(false);
          return;
        }
        if (onlineMatchRef.current && screen === 'PLAYING') {
          setShowOnlineLeaveMenu((prev) => !prev);
          return;
        }
        if (screen === 'PLAYING') {
          engineRef.current?.setPaused(true);
          setScreen('PAUSED');
        } else if (screen === 'PAUSED') {
          engineRef.current?.setPaused(false);
          setScreen('PLAYING');
        }
        return;
      }

      if (screen === 'PLAYING' && !e.repeat && hud.phase === 'DOMAIN_CLASH') {
        sound.unlock();
        const net = onlineMatchRef.current;
        if (net) {
          if (['Space', 'Enter', 'KeyJ', 'KeyK', 'KeyZ', 'KeyX', 'Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code)) {
            if (net.yourSlot === 1) {
              wsClient.send({ type: 'match:clashTap' });
            } else {
              engineRef.current?.registerClashTap(0);
            }
          }
        } else {
          engineRef.current?.handleClashKeyDown(e.code);
        }
      }

      keysRef.current.add(e.code);
      syncKeysToEngine();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
      syncKeysToEngine();
    };

    const onBlur = () => {
      keysRef.current.clear();
      mouseButtonsRef.current.clear();
      syncKeysToEngine();
      syncMouseToEngine();
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [screen, showControls, infoFighterId, showOnline, hud.phase, syncKeysToEngine, syncMouseToEngine]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (screen !== 'PLAYING' && screen !== 'PAUSED' && screen !== 'MATCH_END') return;

    if (!engineRef.current) {
      const net = onlineMatchRef.current;
      const engine = new FightingGameEngine(
        canvas,
        (snapshot) => setHud(snapshot),
        (winner, mStats) => {
          const activeNet = onlineMatchRef.current;
          if (activeNet && activeNet.yourSlot === 1) return;

          setMatchResult({ winner, stats: mStats });
          setScreen('MATCH_END');

          if (activeNet && activeNet.yourSlot === 0) {
            wsClient.send({
              type: 'match:end',
              winnerSlot: winner,
              stats: mStats,
            });
            void persistOnlineMatchRecord(activeNet, winner, activeNet.matchId);
            return;
          }

          setStats((prev) => {
            const won = winner === 0;
            const newStreak = mode === '1P' ? (won ? prev.winStreak + 1 : 0) : prev.winStreak;
            const next: PersistentStats = {
              ...prev,
              totalWins: prev.totalWins + (won ? 1 : 0),
              winStreak: newStreak,
              bestStreak: Math.max(prev.bestStreak, newStreak),
              bestCombo: Math.max(prev.bestCombo, mStats.p1MaxCombo, mode === '2P' ? mStats.p2MaxCombo : 0),
              matchesPlayed: prev.matchesPlayed + 1,
              coins: prev.coins + mStats.coinsEarned,
            };
            saveStats(next);
            return next;
          });
        }
      );

      if (net) {
        engine.setNetworkMode(
          net.yourSlot === 0 ? 'host' : 'guest',
          net.matchId,
          (snapshot) => {
            wsClient.send({ type: 'match:snapshot', snapshot });
          }
        );
        engine.startMatch(net.p1Fighter, net.p2Fighter, net.stageId, '2P', difficulty);
      } else {
        engine.setNetworkMode('local');
        engine.startMatch(p1Id, p2Id, stageId, mode, difficulty);
      }
      engineRef.current = engine;
    }
  }, [screen, p1Id, p2Id, stageId, mode, difficulty, persistOnlineMatchRecord]);

  const destroyEngine = () => {
    engineRef.current?.stop();
    engineRef.current = null;
    keysRef.current.clear();
    mouseButtonsRef.current.clear();
  };

  useEffect(() => {
    return () => destroyEngine();
  }, []);

  const handleToggleMute = () => {
    setMuted(sound.toggleMute());
  };

  const handleStartFight = (overrideP1?: FighterId) => {
    sound.unlock();
    sound.menuConfirm();
    destroyEngine();
    const chosenP1 = overrideP1 ?? p1Id;
    if (overrideP1) setP1Id(overrideP1);
    setMatchResult(null);
    setHud(buildInitialHud(chosenP1, p2Id));
    setScreen('PLAYING');
  };

  const handleRematch = () => {
    sound.menuConfirm();
    setMatchResult(null);
    setHud(buildInitialHud(p1Id, p2Id));
    if (engineRef.current) {
      engineRef.current.startMatch(p1Id, p2Id, stageId, mode, difficulty);
      setScreen('PLAYING');
    } else {
      setScreen('PLAYING');
    }
  };

  const handlePickFighter = (id: FighterId) => {
    sound.unlock();
    const isUnlocked = stats.unlocked.includes(id);
    if (selectSlot === 0 && !isUnlocked) {
      sound.menuSelect();
      setScreen('PACKS');
      return;
    }
    sound.menuSelect();
    if (selectSlot === 0) {
      setP1Id(id);
      if (mode === '2P') setSelectSlot(1);
    } else {
      setP2Id(id);
    }
  };

  const handleOpenPack = (tier: PackTierConfig) => {
    if (stats.coins < tier.cost) return null;
    const fighter = pullFighterFromPack(tier, stats.unlocked);
    const isNew = !stats.unlocked.includes(fighter.id);
    const refundCoins = isNew ? 0 : RARITY_META[fighter.rarity].dupCoins;

    setStats((prev) => {
      const next: PersistentStats = {
        ...prev,
        coins: Math.max(0, prev.coins - tier.cost + refundCoins),
        unlocked: isNew ? Array.from(new Set([...prev.unlocked, fighter.id])) : prev.unlocked,
        packsOpened: prev.packsOpened + 1,
      };
      saveStats(next);
      return next;
    });

    return { fighter, isNew, refundCoins };
  };

  const handleOpenSelect = () => {
    sound.unlock();
    sound.menuConfirm();
    destroyEngine();
    setMatchResult(null);
    setSelectSlot(0);
    setScreen('SELECT');
  };

  const handleOpenPacks = () => {
    sound.unlock();
    sound.menuConfirm();
    destroyEngine();
    setMatchResult(null);
    setScreen('PACKS');
  };

  const handleBackToTitle = () => {
    sound.menuSelect();
    destroyEngine();
    setMatchResult(null);
    setScreen('TITLE');
  };

  const handleResume = () => {
    sound.menuSelect();
    engineRef.current?.setPaused(false);
    setScreen('PLAYING');
  };

  const handleTouchChange = useCallback((partial: Partial<InputState>) => {
    sound.unlock();
    const net = onlineMatchRef.current;
    if (net && net.yourSlot === 1) {
      const merged: InputState = { ...createEmptyInput(), ...partial };
      wsClient.send({ type: 'match:input', input: merged });
      return;
    }
    engineRef.current?.setTouchInput(partial);
  }, []);

  const handleTriggerAbility = useCallback(
    (slot: 'skill1' | 'skill2' | 'summon' | 'domain' | 'transform') => {
      sound.unlock();
      const net = onlineMatchRef.current;
      if (net && net.yourSlot === 1) {
        wsClient.send({ type: 'match:ability', slot });
        return;
      }
      engineRef.current?.triggerP1Ability(slot);
    },
    []
  );

  const handleArenaMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (screen !== 'PLAYING' || showOnlineLeaveMenu) return;
    if ((e.target as HTMLElement).closest('button,[role="dialog"]')) return;
    sound.unlock();
    if (hud.phase === 'DOMAIN_CLASH') {
      const net = onlineMatchRef.current;
      if (net) {
        if (net.yourSlot === 1) wsClient.send({ type: 'match:clashTap' });
        else engineRef.current?.registerClashTap(0);
      } else {
        engineRef.current?.handleClashClick(e.button);
      }
      return;
    }
    mouseButtonsRef.current.add(e.button);
    syncMouseToEngine();
  };

  const handleArenaMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    mouseButtonsRef.current.delete(e.button);
    syncMouseToEngine();
  };

  const handleArenaMouseLeave = () => {
    mouseButtonsRef.current.clear();
    syncMouseToEngine();
  };

  // Online Hub Actions
  const handleOpenOnline = () => {
    sound.unlock();
    sound.menuConfirm();
    setLobbyError(null);
    setShowOnline(true);
    if (profileRef.current) {
      wsClient.connect();
    }
  };

  const handleSignIn = async () => {
    setSigningIn(true);
    setLobbyError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.warn('Sign-in cancelled or failed:', err);
      setLobbyError('Sign-in was cancelled or blocked. Please allow popups and try again.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    if (profileRef.current) {
      await updateProfileSettings(profileRef.current.uid, { status: 'offline' }).catch(() => {});
    }
    wsClient.send({ type: 'lobby:leave' });
    wsClient.disconnect();
    setOnlineMatch(null);
    setRoom(null);
    setYourSlot(null);
    await signOut(auth);
  };

  const handleUpdateDisplayName = async (name: string) => {
    if (!profileRef.current) return;
    await updateProfileSettings(profileRef.current.uid, { displayName: name });
    const nextProf: PlayerProfile = { ...profileRef.current, displayName: name.slice(0, 24) };
    setProfile(nextProf);
    wsClient.send({
      type: 'auth',
      uid: nextProf.uid,
      displayName: nextProf.displayName,
      friendCode: nextProf.friendCode,
      fighterId: onlineFighter,
    });
  };

  const handleSendFriendRequest = async (code: string) => {
    if (!profileRef.current) return { ok: false, message: 'Sign in first.' };
    try {
      return await sendFriendRequestByCode(profileRef.current, code);
    } catch (err) {
      console.warn(err);
      return { ok: false, message: 'Could not send request. Double-check the code and try again.' };
    }
  };

  const handleQuickMatch = () => {
    sound.menuConfirm();
    setLobbyError(null);
    wsClient.send({ type: 'lobby:quickmatch', stageId, fighterId: onlineFighter });
  };

  const handleCreateRoom = (isPublic: boolean) => {
    sound.menuConfirm();
    setLobbyError(null);
    wsClient.send({ type: 'lobby:create', isPublic, stageId, fighterId: onlineFighter });
  };

  const handleJoinRoom = (code: string) => {
    sound.menuConfirm();
    setLobbyError(null);
    wsClient.send({ type: 'lobby:join', roomCode: code.toUpperCase(), fighterId: onlineFighter });
  };

  const handleLeaveRoom = () => {
    sound.menuSelect();
    wsClient.send({ type: 'lobby:leave' });
    setRoom(null);
    setYourSlot(null);
  };

  const handleSelectOnlineFighter = (id: FighterId) => {
    sound.menuSelect();
    setOnlineFighter(id);
    if (roomRef.current) {
      wsClient.send({ type: 'lobby:select', fighterId: id });
    }
    if (profileRef.current) {
      void updateProfileSettings(profileRef.current.uid, { favoriteFighter: id });
    }
  };

  const handleSelectOnlineStage = (id: StageId) => {
    sound.menuSelect();
    setStageId(id);
    if (roomRef.current && yourSlot === 0) {
      wsClient.send({ type: 'lobby:stage', stageId: id });
    }
  };

  const handleToggleReady = (ready: boolean) => {
    sound.menuConfirm();
    wsClient.send({ type: 'lobby:ready', ready });
  };

  const handleInviteFriend = async (friendUid: string, friendName: string) => {
    if (!profileRef.current) return;
    if (roomRef.current) {
      await sendMatchInvite(
        profileRef.current,
        friendUid,
        friendName,
        roomRef.current.roomCode,
        roomRef.current.stageId
      );
    } else {
      pendingInviteRef.current = { friendUid, friendName };
      wsClient.send({ type: 'lobby:create', isPublic: false, stageId, fighterId: onlineFighter });
    }
  };

  const handleAcceptInvite = async (inv: MatchInviteDoc) => {
    await respondMatchInvite(inv.id, 'accepted');
    handleJoinRoom(inv.roomCode);
  };

  const handleDeclineInvite = async (invId: string) => {
    await respondMatchInvite(invId, 'declined');
  };

  const handleOnlineRematch = () => {
    sound.menuConfirm();
    setOnlineRematchSent(true);
    wsClient.send({ type: 'lobby:rematch' });
  };

  const handleLeaveOnlineMatch = () => {
    sound.menuSelect();
    destroyEngine();
    setOnlineMatch(null);
    setOnlineRematchSent(false);
    setShowOnlineLeaveMenu(false);
    setMatchResult(null);
    wsClient.send({ type: 'lobby:leave' });
    setScreen('TITLE');
    setShowOnline(true);
  };

  const handleReturnToOnlineLobby = () => {
    sound.menuSelect();
    destroyEngine();
    setOnlineMatch(null);
    setOnlineRematchSent(false);
    setShowOnlineLeaveMenu(false);
    setMatchResult(null);
    setScreen('TITLE');
    setShowOnline(true);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0b0610] text-[#f5efe6]">
      {/* TITLE SCREEN */}
      {screen === 'TITLE' && (
        <div className="relative h-full w-full overflow-hidden">
          <img
            src={TITLE_KEY_ART}
            alt="Two anime legends clashing under a crimson dusk sky"
            referrerPolicy="no-referrer"
            className="pixelated absolute inset-0 h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0b0610]/92 via-[#0b0610]/50 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0b0610]/85 via-transparent to-[#0b0610]/35" />

          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            {SAKURA_PETALS.map((p) => (
              <span
                key={p.id}
                className="animate-sakura absolute top-[-12px] bg-[#ffc4d1]/85"
                style={{
                  left: p.left,
                  width: p.size,
                  height: p.size,
                  animationDuration: p.duration,
                  animationDelay: p.delay,
                }}
              />
            ))}
          </div>

          <div className="relative z-10 flex items-center justify-between px-6 py-4 sm:px-10">
            <div className="flex items-center gap-3 text-xs sm:text-sm text-stone-200/90">
              <span className="inline-flex items-center gap-1.5 font-mono-num font-bold text-amber-300">
                <Coins className="w-4 h-4" />
                {stats.coins}
              </span>
              <span aria-hidden="true">·</span>
              <span>Roster {stats.unlocked.length}/{FIGHTERS.length}</span>
              <span aria-hidden="true">·</span>
              <span className="hidden sm:inline">Wins {stats.totalWins}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleOpenOnline}
                className="relative flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold text-sky-200 hover:text-white border border-sky-400/55 bg-[#101c2d]/85 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Users className="w-4 h-4" />
                <span>Friends</span>
                {onlineBadgeCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-400 text-[#120914] leading-none">
                    {onlineBadgeCount}
                  </span>
                )}
              </button>
              <button
                onClick={handleOpenPacks}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold text-amber-200 hover:text-white border border-amber-400/50 bg-[#1c1026]/80 transition-colors cursor-pointer whitespace-nowrap"
              >
                <PackageOpen className="w-4 h-4" />
                <span>Packs</span>
              </button>
              <button
                onClick={() => setShowControls(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-stone-200 hover:text-amber-300 border border-white/20 bg-[#120917]/65 transition-colors cursor-pointer whitespace-nowrap"
              >
                <HelpCircle className="w-4 h-4" />
                <span className="hidden sm:inline">Controls</span>
              </button>
              <button
                onClick={handleToggleMute}
                className="p-2 text-stone-200 hover:text-amber-300 border border-white/20 bg-[#120917]/65 transition-colors cursor-pointer"
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="relative z-10 flex h-[calc(100%-76px)] flex-col justify-center px-6 sm:px-12 lg:px-16 max-w-2xl">
            <p className="font-pixel text-[10px] sm:text-xs text-amber-300 tracking-[0.14em] mb-3 text-stroke-sm leading-relaxed">
              20 Legends · Gojo · Sukuna · Saitama · Broly · Aizen · Tanjiro · Levi · Goku · Naruto · Luffy
            </p>
            <h1 className="font-display text-6xl sm:text-8xl font-extrabold leading-[0.88] tracking-tight text-white text-stroke-dark">
              AKATSUKI
              <br />
              <span className="text-rose-500">BLADE</span>
            </h1>
            <p className="mt-4 text-base sm:text-lg text-stone-200/90 max-w-md leading-relaxed">
              Fast arena battles with 4-hit M1 combos, perfect parries, canon anime ultimates, JJK Domain Expansions &amp; Domain Clashes, and awakened forms like Super Saiyan, Gear 5th, and Infinity.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <div className="inline-flex border border-white/25 bg-[#120917]/80 p-1">
                <button
                  onClick={() => {
                    sound.unlock();
                    sound.menuSelect();
                    setMode('1P');
                  }}
                  className={`px-4 py-1.5 text-sm font-bold tracking-wide transition-colors cursor-pointer whitespace-nowrap ${
                    mode === '1P' ? 'bg-rose-600 text-white' : 'text-stone-300 hover:text-white'
                  }`}
                >
                  1P vs AI
                </button>
                <button
                  onClick={() => {
                    sound.unlock();
                    sound.menuSelect();
                    setMode('2P');
                  }}
                  className={`px-4 py-1.5 text-sm font-bold tracking-wide transition-colors cursor-pointer whitespace-nowrap ${
                    mode === '2P' ? 'bg-rose-600 text-white' : 'text-stone-300 hover:text-white'
                  }`}
                >
                  2P Local
                </button>
              </div>

              {mode === '1P' && (
                <div className="inline-flex border border-white/20 bg-[#120917]/80 p-1">
                  {(['easy', 'normal', 'hard'] as AIDifficulty[]).map((d) => (
                    <button
                      key={d}
                      onClick={() => {
                        sound.unlock();
                        sound.menuSelect();
                        setDifficulty(d);
                      }}
                      className={`px-3 py-1.5 text-sm font-semibold capitalize transition-colors cursor-pointer whitespace-nowrap ${
                        difficulty === d ? 'bg-amber-400 text-[#120914]' : 'text-stone-300 hover:text-white'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                onClick={handleOpenSelect}
                className="inline-flex items-center gap-2.5 bg-rose-600 hover:bg-rose-500 active:translate-y-0.5 text-white font-display text-2xl font-extrabold tracking-wider px-8 py-3 border-2 border-amber-200/80 shadow-[0_6px_0_#520a18] transition-all cursor-pointer whitespace-nowrap"
              >
                <Swords className="w-5 h-5" />
                <span>Play</span>
              </button>
              <button
                onClick={handleOpenOnline}
                className="relative inline-flex items-center gap-2 px-6 py-3 text-lg font-bold tracking-wide text-sky-100 hover:text-white border-2 border-sky-400/75 bg-[#0f1f36]/90 hover:bg-[#162d4d] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Users className="w-5 h-5" />
                <span>Online 1v1</span>
                {onlineBadgeCount > 0 && (
                  <span className="px-1.5 py-0.5 text-xs font-bold bg-amber-400 text-[#120914] leading-none">
                    {onlineBadgeCount}
                  </span>
                )}
              </button>
              <button
                onClick={handleOpenPacks}
                className="inline-flex items-center gap-2 px-6 py-3 text-lg font-bold tracking-wide text-amber-200 hover:text-white border-2 border-amber-400/60 bg-[#1b1026]/85 transition-colors cursor-pointer whitespace-nowrap"
              >
                <PackageOpen className="w-5 h-5" />
                <span>Open Packs</span>
              </button>
              <button
                onClick={() => handleStartFight()}
                className="px-5 py-3 text-lg font-bold tracking-wide text-stone-100 hover:text-amber-300 border border-white/30 bg-[#120917]/75 transition-colors cursor-pointer whitespace-nowrap"
              >
                Quick Duel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PACK OPENING SCREEN */}
      {screen === 'PACKS' && (
        <PackOpeningScreen
          coins={stats.coins}
          unlocked={stats.unlocked}
          packsOpened={stats.packsOpened}
          onBack={handleBackToTitle}
          onOpenPack={handleOpenPack}
          onEquipAndPlay={(id) => handleStartFight(id)}
        />
      )}

      {/* CHARACTER & STAGE SELECT */}
      {screen === 'SELECT' && (
        <div className="relative h-full w-full flex flex-col bg-[#0f0916] overflow-y-auto">
          <div className="flex items-center justify-between px-5 py-3 sm:px-8 border-b border-white/10 bg-[#140d1d] shrink-0">
            <div className="flex items-center gap-4">
              <button
                onClick={handleBackToTitle}
                className="inline-flex items-center gap-1.5 text-sm text-stone-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
              <span className="text-white/20" aria-hidden="true">|</span>
              <h2 className="font-display text-2xl font-bold tracking-wide text-white">
                Select Legend &amp; Stage
              </h2>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={handleOpenPacks}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-bold text-amber-200 border border-amber-400/50 bg-[#1c1026] hover:bg-[#2a1838] cursor-pointer whitespace-nowrap"
              >
                <PackageOpen className="w-4 h-4" />
                <span className="font-mono-num">{stats.coins}</span>
                <span>Packs</span>
              </button>
              <button
                onClick={() => setShowControls(true)}
                className="px-3 py-1.5 text-sm text-stone-200 hover:text-amber-300 border border-white/15 cursor-pointer whitespace-nowrap"
              >
                Controls
              </button>
              <button
                onClick={handleToggleMute}
                className="p-2 text-stone-200 hover:text-amber-300 border border-white/15 cursor-pointer"
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex-1 mx-auto w-full max-w-6xl px-5 py-3.5 sm:px-8 flex flex-col justify-between gap-3.5">
            {/* P1 vs P2 Preview Row */}
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-stretch gap-3">
              <button
                onClick={() => setSelectSlot(0)}
                className={`text-left flex items-center gap-3.5 p-3 border-2 transition-colors cursor-pointer ${
                  selectSlot === 0 ? 'bg-[#1d1229] border-rose-500' : 'bg-[#160e1f] border-white/15 hover:border-white/35'
                }`}
              >
                <div
                  className="w-20 h-20 shrink-0 border-2 overflow-hidden bg-[#0e0814]"
                  style={{ borderColor: p1Config.palette.accent }}
                >
                  <PixelCanvasPortrait fighterId={p1Id} facing={1} size={80} className="w-full h-full" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-pixel text-[10px] text-rose-400">Player 1</span>
                    <span aria-hidden="true">·</span>
                    <span style={{ color: RARITY_META[p1Config.rarity].color }}>
                      {RARITY_META[p1Config.rarity].label}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-stone-400 truncate">{p1Config.series}</span>
                  </div>
                  <div className="font-display text-3xl font-extrabold leading-tight text-white">
                    {p1Config.name}
                  </div>
                  <div className="text-[11px] text-stone-300 mb-1.5 truncate">
                    {p1Config.summon.shortLabel} · {p1Config.domain.shortLabel} · {p1Config.form2.shortLabel}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-4">
                      <div className="flex items-center gap-1.5">
                        <span className="text-stone-400">PWR</span>
                        <StatBlocks value={p1Config.stats.power} color={p1Config.palette.accent} />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-stone-400">SPD</span>
                        <StatBlocks value={p1Config.stats.speed} color={p1Config.palette.accent} />
                      </div>
                      <span className="font-mono-num text-[11px] text-emerald-300 font-semibold">
                        {p1Config.maxHp} HP
                      </span>
                    </div>
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        sound.menuSelect();
                        setInfoFighterId(p1Id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          setInfoFighterId(p1Id);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold text-amber-200 border border-amber-300/45 bg-black/45 hover:bg-amber-950/60 transition-colors cursor-pointer"
                    >
                      <Info className="w-3 h-3" />
                      <span>Stats &amp; Moves</span>
                    </span>
                  </div>
                </div>
              </button>

              <div className="flex md:flex-col items-center justify-center gap-1.5 px-1">
                <span className="font-pixel text-lg text-amber-300 text-stroke-sm">VS</span>
                <button
                  onClick={() => {
                    sound.unlock();
                    sound.menuSelect();
                    if (!stats.unlocked.includes(p2Id)) {
                      setInfoFighterId(p2Id);
                      return;
                    }
                    setP1Id(p2Id);
                    setP2Id(p1Id);
                  }}
                  title={
                    stats.unlocked.includes(p2Id)
                      ? 'Swap Player 1 and Opponent'
                      : 'Unlock P2 in Packs to swap (click to view stats)'
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold text-stone-200 border border-white/20 bg-[#170f21] hover:border-amber-300/60 hover:text-amber-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  <span>Swap</span>
                </button>
              </div>

              <button
                onClick={() => setSelectSlot(1)}
                className={`text-right flex flex-row-reverse items-center gap-3.5 p-3 border-2 transition-colors cursor-pointer ${
                  selectSlot === 1 ? 'bg-[#1d1229] border-sky-400' : 'bg-[#160e1f] border-white/15 hover:border-white/35'
                }`}
              >
                <div
                  className="w-20 h-20 shrink-0 border-2 overflow-hidden bg-[#0e0814]"
                  style={{ borderColor: p2Config.palette.accent }}
                >
                  <PixelCanvasPortrait fighterId={p2Id} facing={-1} size={80} className="w-full h-full" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-row-reverse items-center gap-2 text-xs">
                    <span className="font-pixel text-[10px] text-sky-400">
                      {mode === '1P' ? `Opponent (${difficulty})` : 'Player 2'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span style={{ color: RARITY_META[p2Config.rarity].color }}>
                      {RARITY_META[p2Config.rarity].label}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-stone-400 truncate">{p2Config.series}</span>
                  </div>
                  <div className="font-display text-3xl font-extrabold leading-tight text-white">
                    {p2Config.name}
                  </div>
                  <div className="text-[11px] text-stone-300 mb-1.5 truncate">
                    {p2Config.summon.shortLabel} · {p2Config.domain.shortLabel} · {p2Config.form2.shortLabel}
                  </div>
                  <div className="flex flex-row-reverse flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-row-reverse items-center gap-4">
                      <div className="flex items-center gap-1.5">
                        <StatBlocks value={p2Config.stats.power} color={p2Config.palette.accent} />
                        <span className="text-stone-400">PWR</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <StatBlocks value={p2Config.stats.speed} color={p2Config.palette.accent} />
                        <span className="text-stone-400">SPD</span>
                      </div>
                      <span className="font-mono-num text-[11px] text-emerald-300 font-semibold">
                        {p2Config.maxHp} HP
                      </span>
                    </div>
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        sound.menuSelect();
                        setInfoFighterId(p2Id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          setInfoFighterId(p2Id);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold text-amber-200 border border-amber-300/45 bg-black/45 hover:bg-amber-950/60 transition-colors cursor-pointer"
                    >
                      <Info className="w-3 h-3" />
                      <span>Stats &amp; Moves</span>
                    </span>
                  </div>
                </div>
              </button>
            </div>

            {/* 20-Fighter All-Star Roster Grid */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs sm:text-sm">
                <div className="flex flex-wrap items-center gap-1.5">
                  {([
                    'All',
                    'Domains',
                    'Jujutsu Kaisen',
                    'Naruto',
                    'Dragon Ball',
                    'One Piece',
                    'Bleach',
                    'Demon Slayer',
                    'Attack on Titan',
                    'One Punch Man',
                  ] as const).map((sf) => (
                    <button
                      key={sf}
                      onClick={() => {
                        sound.menuSelect();
                        setSeriesFilter(sf);
                      }}
                      className={`px-2.5 py-1 text-[11px] font-bold tracking-wide border transition-colors cursor-pointer whitespace-nowrap ${
                        seriesFilter === sf
                          ? sf === 'Domains'
                            ? 'bg-purple-500 text-white border-purple-300'
                            : 'bg-amber-400 text-[#120914] border-amber-300'
                          : 'bg-[#160e1f] text-stone-300 border-white/15 hover:border-white/40 hover:text-white'
                      }`}
                    >
                      {sf === 'Jujutsu Kaisen'
                        ? 'JJK'
                        : sf === 'Dragon Ball'
                          ? 'DBZ'
                          : sf === 'Attack on Titan'
                            ? 'AOT'
                            : sf === 'One Punch Man'
                              ? 'OPM'
                              : sf}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => {
                      sound.unlock();
                      sound.menuSelect();
                      const pool =
                        selectSlot === 0
                          ? FIGHTERS.filter((f) => stats.unlocked.includes(f.id))
                          : FIGHTERS;
                      if (pool.length === 0) return;
                      const pick = pool[Math.floor(Math.random() * pool.length)];
                      if (selectSlot === 0) setP1Id(pick.id);
                      else setP2Id(pick.id);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-amber-200 border border-amber-400/45 bg-[#1b1026] hover:bg-[#2c193f] cursor-pointer whitespace-nowrap"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>Random</span>
                  </button>
                  <span className="hidden sm:inline text-stone-400 text-xs">
                    {stats.unlocked.length}/{FIGHTERS.length} Unlocked
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                {FIGHTERS.filter((f) =>
                  seriesFilter === 'All'
                    ? true
                    : seriesFilter === 'Domains'
                      ? Boolean(f.domain.isDomain)
                      : f.series === seriesFilter
                ).map((f) => {
                  const isUnlocked = stats.unlocked.includes(f.id);
                  const lockedForSlot = selectSlot === 0 && !isUnlocked;
                  const isP1 = p1Id === f.id;
                  const isP2 = p2Id === f.id;
                  const rMeta = RARITY_META[f.rarity];
                  return (
                    <button
                      key={f.id}
                      onClick={() => handlePickFighter(f.id)}
                      className={`group relative flex flex-col gap-1.5 p-2 border-2 bg-[#160e1f] text-left transition-all cursor-pointer ${
                        isP1 && selectSlot === 0
                          ? 'border-rose-500'
                          : isP2 && selectSlot === 1
                            ? 'border-sky-400'
                            : 'border-white/15 hover:border-amber-300/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <div
                          className="relative w-12 h-12 shrink-0 border overflow-hidden bg-[#0e0814]"
                          style={{ borderColor: rMeta.color }}
                        >
                          <PixelCanvasPortrait
                            fighterId={f.id}
                            facing={1}
                            size={48}
                            className={`h-full w-full ${lockedForSlot ? 'grayscale brightness-40' : ''}`}
                          />
                          {lockedForSlot && (
                            <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                              <Lock className="w-4 h-4 text-amber-300" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-display text-lg font-bold leading-none text-white truncate">
                              {f.name}
                            </span>
                            {(isP1 || isP2) && (
                              <span
                                className={`font-pixel text-[7px] px-1 py-0.5 text-white shrink-0 ${
                                  isP1 ? 'bg-rose-600' : 'bg-sky-500'
                                }`}
                              >
                                {isP1 ? 'P1' : 'P2'}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-semibold mt-0.5 truncate" style={{ color: rMeta.color }}>
                            {lockedForSlot ? `Locked · ${rMeta.label}` : rMeta.label}
                          </div>
                          <div className="text-[10px] text-stone-400 truncate">{f.series}</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-stone-300/90 border-t border-white/10 pt-1">
                        <span className="truncate">
                          {f.maxHp} HP · {f.domain.shortLabel}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {f.domain.isDomain && (
                            <span className="font-pixel text-[6px] text-amber-300">CLASH</span>
                          )}
                          <span
                            role="button"
                            tabIndex={0}
                            title={`View ${f.name} stats & moves`}
                            aria-label={`View ${f.name} stats and moves`}
                            onClick={(e) => {
                              e.stopPropagation();
                              sound.menuSelect();
                              setInfoFighterId(f.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                setInfoFighterId(f.id);
                              }
                            }}
                            className="inline-flex items-center justify-center w-4 h-4 text-amber-200/90 hover:text-white bg-black/50 border border-white/20 hover:border-amber-300/70 transition-colors cursor-pointer"
                          >
                            <Info className="w-2.5 h-2.5" />
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Stage Select + Fight Button */}
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-4 items-end">
              <div>
                <h3 className="text-sm font-semibold text-stone-300 mb-1.5">Arena ({STAGES.length})</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {STAGES.map((st) => {
                    const active = stageId === st.id;
                    return (
                      <button
                        key={st.id}
                        onClick={() => {
                          sound.menuSelect();
                          setStageId(st.id);
                        }}
                        className={`relative overflow-hidden border-2 text-left transition-all cursor-pointer ${
                          active ? 'border-amber-400' : 'border-white/15 hover:border-white/40'
                        }`}
                      >
                        <img
                          src={st.imagePath}
                          alt={st.name}
                          referrerPolicy="no-referrer"
                          className="pixelated h-20 w-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                        <div className="absolute bottom-1.5 left-2 right-2">
                          <div className="font-display text-base font-bold leading-none text-white truncate">
                            {st.name}
                          </div>
                          <div className="text-[11px] text-stone-300 truncate">{st.subtitle}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                onClick={() => handleStartFight()}
                className="w-full lg:w-auto inline-flex items-center justify-center gap-2.5 bg-rose-600 hover:bg-rose-500 active:translate-y-0.5 text-white font-display text-3xl font-extrabold tracking-wider px-12 py-5 border-2 border-amber-200/85 shadow-[0_6px_0_#520a18] transition-all cursor-pointer whitespace-nowrap"
              >
                <Swords className="w-6 h-6" />
                <span>Fight</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE FIGHT / PAUSED / MATCH END VIEWPORT */}
      {(screen === 'PLAYING' || screen === 'PAUSED' || screen === 'MATCH_END') && (
        <div
          className="relative h-full w-full flex items-center justify-center bg-[#08040c]"
          onMouseDown={handleArenaMouseDown}
          onMouseUp={handleArenaMouseUp}
          onMouseLeave={handleArenaMouseLeave}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="relative w-full h-full flex items-center justify-center">
            <canvas
              ref={canvasRef}
              className="pixelated w-full h-full max-w-[177.78vh] max-h-[56.25vw] block"
              aria-label="Akatsuki Blade fighting arena"
            />
          </div>

          {onlineMatch && (
            <div className="pointer-events-none fixed top-2 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-1 bg-black/65 border border-sky-400/45 text-[10px] font-mono-num text-sky-100">
              <span className="text-rose-300 font-bold truncate max-w-[100px]">{onlineMatch.p1Name}</span>
              <span className="text-stone-400">vs</span>
              <span className="text-sky-300 font-bold truncate max-w-[100px]">{onlineMatch.p2Name}</span>
              <span className="text-white/25">|</span>
              <span className="text-amber-200">
                {onlineMatch.roomCode} · {onlineMatch.yourSlot === 0 ? 'P1' : 'P2'}
              </span>
            </div>
          )}

          <BattleHud
            hud={hud}
            muted={muted}
            onToggleMute={handleToggleMute}
            onPause={() => {
              if (onlineMatch) {
                setShowOnlineLeaveMenu(true);
                return;
              }
              engineRef.current?.setPaused(true);
              setScreen('PAUSED');
            }}
            onOpenControls={() => {
              if (!onlineMatch) {
                engineRef.current?.setPaused(true);
                setScreen('PAUSED');
              }
              setShowControls(true);
            }}
            onTouchChange={handleTouchChange}
            onTriggerAbility={handleTriggerAbility}
          />

          {screen === 'PLAYING' && hud.domainClash && (
            <DomainClashOverlay
              clash={hud.domainClash}
              mode={mode}
              onTap={(slot) => {
                sound.unlock();
                if (onlineMatch) {
                  if (onlineMatch.yourSlot === 1) wsClient.send({ type: 'match:clashTap' });
                  else engineRef.current?.registerClashTap(0);
                } else {
                  engineRef.current?.registerClashTap(slot);
                }
              }}
              onSkipIntro={() => {
                if (!onlineMatch || onlineMatch.yourSlot === 0) {
                  engineRef.current?.skipDomainClashIntro();
                }
              }}
            />
          )}

          {/* Online Leave / Menu Overlay (does not pause physics for opponent) */}
          {screen === 'PLAYING' && onlineMatch && showOnlineLeaveMenu && !showControls && !infoFighterId && (
            <div
              className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Online match menu"
            >
              <div className="w-full max-w-sm bg-[#140d1a] border-2 border-sky-400/55 p-6 text-center shadow-2xl">
                <div className="font-pixel text-[9px] text-sky-300 uppercase tracking-widest mb-1">
                  Live Online 1v1 · Room {onlineMatch.roomCode}
                </div>
                <h2 className="font-display text-3xl font-extrabold text-white tracking-wide mb-4">
                  Match Menu
                </h2>
                <p className="text-xs text-stone-400 mb-5">
                  The battle keeps running live while this menu is open.
                </p>
                <div className="flex flex-col gap-2.5">
                  <button
                    onClick={() => setShowOnlineLeaveMenu(false)}
                    className="w-full py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-display text-xl font-bold tracking-wide cursor-pointer"
                  >
                    Back to Battle
                  </button>
                  <button
                    onClick={() => setShowControls(true)}
                    className="w-full py-2.5 bg-[#20142c] hover:bg-[#2c1c3d] text-stone-100 font-display text-lg font-bold border border-white/15 cursor-pointer"
                  >
                    Controls
                  </button>
                  <button
                    onClick={handleLeaveOnlineMatch}
                    className="w-full py-2.5 bg-rose-950/70 hover:bg-rose-900/80 text-rose-200 font-display text-lg font-bold border border-rose-400/40 cursor-pointer"
                  >
                    Leave Online Match
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Pause Modal */}
          {screen === 'PAUSED' && !showControls && !infoFighterId && (
            <div
              className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Game paused"
            >
              <div className="w-full max-w-sm bg-[#140d1a] border-2 border-amber-300/45 p-6 text-center shadow-2xl">
                <h2 className="font-display text-4xl font-extrabold text-white tracking-wide mb-5">
                  Paused
                </h2>
                <div className="flex flex-col gap-2.5">
                  <button
                    onClick={handleResume}
                    className="w-full py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-display text-xl font-bold tracking-wide cursor-pointer"
                  >
                    Resume
                  </button>
                  <button
                    onClick={() => setInfoFighterId(hud.p1.id)}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#20142c] hover:bg-[#2c1c3d] text-amber-200 font-display text-lg font-bold border border-amber-300/35 cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>Fighter Guide ({hud.p1.name})</span>
                  </button>
                  <button
                    onClick={() => setShowControls(true)}
                    className="w-full py-2.5 bg-[#20142c] hover:bg-[#2c1c3d] text-stone-100 font-display text-lg font-bold border border-white/15 cursor-pointer"
                  >
                    Controls
                  </button>
                  <button
                    onClick={handleRematch}
                    className="w-full py-2.5 bg-[#20142c] hover:bg-[#2c1c3d] text-stone-100 font-display text-lg font-bold border border-white/15 cursor-pointer"
                  >
                    Restart Match
                  </button>
                  <button
                    onClick={handleOpenSelect}
                    className="w-full py-2.5 bg-[#20142c] hover:bg-[#2c1c3d] text-stone-100 font-display text-lg font-bold border border-white/15 cursor-pointer"
                  >
                    Change Fighter
                  </button>
                  <button
                    onClick={handleBackToTitle}
                    className="w-full py-2 text-stone-400 hover:text-white text-sm cursor-pointer mt-1"
                  >
                    Return to Title
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Match End Summary Modal */}
          {screen === 'MATCH_END' && matchResult && (
            <div
              className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Match result"
            >
              <div className="w-full max-w-md bg-[#140d1a] border-2 border-amber-300/60 p-6 shadow-2xl">
                <div className="flex flex-col items-center text-center mb-4">
                  <Trophy className="w-8 h-8 text-amber-300 mb-2" />
                  <div className="font-pixel text-xs text-amber-300 tracking-widest">
                    {matchResult.stats.perfectWin ? 'PERFECT VICTORY' : 'MATCH COMPLETE'}
                  </div>
                  <h2 className="font-display text-5xl font-extrabold text-white tracking-wide leading-none mt-1">
                    {matchResult.winner === 'draw' ? 'DRAW' : `${matchResult.stats.winnerName} WINS`}
                  </h2>
                  <div className="mt-2 inline-flex items-center gap-1.5 text-sm font-mono-num font-bold text-amber-300">
                    <Coins className="w-4 h-4" />
                    <span>+{matchResult.stats.coinsEarned} Coins (Total {stats.coins})</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 border-y border-white/10 py-4 mb-5 text-sm">
                  <div className="text-left">
                    <div className="font-pixel text-[10px] text-rose-400 mb-1">{hud.p1.name}</div>
                    <div className="text-stone-300 font-mono-num">Damage: {matchResult.stats.p1Damage}</div>
                    <div className="text-stone-300 font-mono-num">Max Combo: {matchResult.stats.p1MaxCombo}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-pixel text-[10px] text-sky-400 mb-1">{hud.p2.name}</div>
                    <div className="text-stone-300 font-mono-num">Damage: {matchResult.stats.p2Damage}</div>
                    <div className="text-stone-300 font-mono-num">Max Combo: {matchResult.stats.p2MaxCombo}</div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  {onlineMatch ? (
                    <>
                      <button
                        onClick={handleOnlineRematch}
                        disabled={onlineRematchSent}
                        className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white font-display text-xl font-bold tracking-wide cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>{onlineRematchSent ? 'Waiting…' : 'Rematch'}</span>
                      </button>
                      <button
                        onClick={handleReturnToOnlineLobby}
                        className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-display text-xl font-bold tracking-wide cursor-pointer"
                      >
                        <Users className="w-4 h-4" />
                        <span>Back to Lobby</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={handleRematch}
                        className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-display text-xl font-bold tracking-wide cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>Rematch</span>
                      </button>
                      <button
                        onClick={handleOpenPacks}
                        className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 bg-amber-500 hover:bg-amber-400 text-[#120914] font-display text-xl font-extrabold tracking-wide cursor-pointer"
                      >
                        <PackageOpen className="w-4 h-4" />
                        <span>Open Packs</span>
                      </button>
                    </>
                  )}
                </div>
                <div className="flex items-center justify-center gap-4 mt-3">
                  {onlineMatch ? (
                    <button
                      onClick={handleLeaveOnlineMatch}
                      className="py-1 text-sm text-stone-400 hover:text-white cursor-pointer"
                    >
                      Leave Room
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={handleOpenSelect}
                        className="py-1 text-sm text-stone-300 hover:text-white cursor-pointer"
                      >
                        Change Fighter
                      </button>
                      <span className="text-white/20" aria-hidden="true">·</span>
                      <button
                        onClick={handleBackToTitle}
                        className="py-1 text-sm text-stone-400 hover:text-white cursor-pointer"
                      >
                        Title
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {showOnline && (
        <OnlineHubModal
          authReady={authReady}
          signingIn={signingIn}
          profile={profile}
          wsStatus={wsStatus}
          room={room}
          yourSlot={yourSlot}
          lobbyError={onlineNotice ?? lobbyError}
          friends={friends}
          friendRequests={friendRequests}
          matchInvites={matchInvites}
          matchHistory={matchHistory}
          selectedFighter={onlineFighter}
          selectedStage={stageId}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
          onUpdateName={handleUpdateDisplayName}
          onSendFriendRequest={handleSendFriendRequest}
          onAcceptRequest={async (req) => {
            if (profileRef.current) await acceptFriendRequest(profileRef.current, req);
          }}
          onDeclineRequest={declineFriendRequest}
          onCancelRequest={removeFriendRequest}
          onRemoveFriend={removeFriendship}
          onQuickMatch={handleQuickMatch}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
          onSelectFighter={handleSelectOnlineFighter}
          onSelectStage={handleSelectOnlineStage}
          onToggleReady={handleToggleReady}
          onInviteFriend={handleInviteFriend}
          onAcceptInvite={handleAcceptInvite}
          onDeclineInvite={handleDeclineInvite}
          onClose={() => {
            setOnlineNotice(null);
            setShowOnline(false);
          }}
        />
      )}
      {showControls && <ControlsModal onClose={() => setShowControls(false)} />}
      {infoFighterId && (
        <FighterInfoModal
          fighterId={infoFighterId}
          onSelectFighter={setInfoFighterId}
          onClose={() => setInfoFighterId(null)}
        />
      )}
    </div>
  );
}
