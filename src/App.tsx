import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Check,
  Cloud,
  Coins,
  Flame,
  Gift,
  HelpCircle,
  Info,
  Lock,
  PackageOpen,
  RotateCcw,
  Shield,
  Shuffle,
  Swords,
  Target,
  Trophy,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from './firebase';
import {
  buildSaveFingerprint,
  CloudSavePayload,
  loadAndMergeCloudSave,
  persistCloudSave,
} from './online/saveService';
import {
  AbilityHudState,
  AIDifficulty,
  createEmptyInput,
  DEFAULT_TRAINING_CONFIG,
  EXTRA_ABILITIES,
  ExtraAbilityId,
  FighterConfig,
  FighterId,
  FIXED_PAYOUTS,
  GameMode,
  getLevelUpgradeCost,
  HudSnapshot,
  InputState,
  isRaidExclusiveFighter,
  MAX_FIGHTER_LEVEL,
  PackTierConfig,
  PersistentStats,
  RaidId,
  RAIDS,
  RARITY_META,
  Rarity,
  ScreenState,
  StageId,
  STAGES,
  STARTER_UNLOCKED,
  STARTING_COINS,
  TitleId,
  TITLES,
  TITLE_KEY_ART,
  TOKENS,
  TrainingConfig,
} from './game/types';
import { ACTIVE_CODES, formatCodeRewardMessage, normalizeRedeemCode } from './game/codes';
import { FIGHTERS, getFighterConfig } from './game/fighters';
import { FightingGameEngine } from './game/engine';
import { sound } from './game/sound';
import { PixelCanvasPortrait } from './components/PixelCanvasPortrait';
import { BattleHud } from './components/BattleHud';
import { CharactersScreen } from './components/CharactersScreen';
import { CodesModal } from './components/CodesModal';
import { ControlsModal } from './components/ControlsModal';
import { DomainClashOverlay } from './components/DomainClashOverlay';
import { FighterInfoModal } from './components/FighterInfoModal';
import { PackOpeningScreen } from './components/PackOpeningScreen';
import { OnlineHubModal } from './components/OnlineModal';
import { TrainingPanel } from './components/TrainingPanel';
import { OnlineRoomState, ServerWsMessage } from './online/netTypes';
import { wsClient } from './online/wsClient';
import {
  acceptFriendRequest,
  declineFriendRequest,
  ensurePlayerProfile,
  fetchPlayerProfile,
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
  kind: 'duel' | 'raid';
  raidId?: RaidId;
  yourSlot: 0 | 1 | 2;
  p1Uid: string;
  p2Uid: string;
  p1Name: string;
  p2Name: string;
  p1FriendCode: string;
  p2FriendCode: string;
  p1Fighter: FighterId;
  p2Fighter: FighterId;
  p1Level: number;
  p2Level: number;
  p1Extra: ExtraAbilityId | null;
  p2Extra: ExtraAbilityId | null;
  raidAllies: Array<{
    slot: 1 | 2;
    uid: string;
    name: string;
    friendCode: string;
    fighterId: FighterId;
    level: number;
    extraAbility: ExtraAbilityId | null;
  }>;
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
  fighterLevels: {},
  extraUnlocked: {},
  equippedExtra: {},
  unlockedTitles: [],
  equippedTitle: null,
  tokens: {},
  redeemedCodes: [],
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
      fighterLevels:
        parsed.fighterLevels && typeof parsed.fighterLevels === 'object' ? parsed.fighterLevels : {},
      extraUnlocked:
        parsed.extraUnlocked && typeof parsed.extraUnlocked === 'object' ? parsed.extraUnlocked : {},
      equippedExtra:
        parsed.equippedExtra && typeof parsed.equippedExtra === 'object' ? parsed.equippedExtra : {},
      unlockedTitles: Array.isArray(parsed.unlockedTitles)
        ? parsed.unlockedTitles.filter((t): t is TitleId => t in TITLES)
        : [],
      equippedTitle:
        typeof parsed.equippedTitle === 'string' && parsed.equippedTitle in TITLES
          ? (parsed.equippedTitle as TitleId)
          : null,
      tokens: parsed.tokens && typeof parsed.tokens === 'object' ? parsed.tokens : {},
      redeemedCodes: Array.isArray(parsed.redeemedCodes)
        ? Array.from(new Set(parsed.redeemedCodes.filter((c): c is string => typeof c === 'string').map(normalizeRedeemCode)))
        : [],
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
  return 'rare';
}

function pullFighterFromPack(tier: PackTierConfig): FighterConfig {
  const packPool = FIGHTERS.filter((f) => !isRaidExclusiveFighter(f.id));
  const targetRarity = rollRarity(tier.odds);
  let pool = packPool.filter((f) => f.rarity === targetRarity);
  if (pool.length === 0) pool = packPool;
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
  const [showCodes, setShowCodes] = useState(false);
  const [infoFighterId, setInfoFighterId] = useState<FighterId | null>(null);
  const [trainingConfig, setTrainingConfig] = useState<TrainingConfig>(() => ({
    ...DEFAULT_TRAINING_CONFIG,
  }));
  const [showTrainingPanel, setShowTrainingPanel] = useState(true);
  const [stats, setStats] = useState<PersistentStats>(() => loadStats());

  // Online 1v1 & Friends state
  const [showOnline, setShowOnline] = useState(false);
  const [onlineInitialTab, setOnlineInitialTab] = useState<'arena' | 'raids' | 'friends' | 'history'>('arena');
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [wsStatus, setWsStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [room, setRoom] = useState<OnlineRoomState | null>(null);
  const [yourSlot, setYourSlot] = useState<0 | 1 | 2 | null>(null);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [friends, setFriends] = useState<FriendshipDoc[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequestDoc[]>([]);
  const [matchInvites, setMatchInvites] = useState<MatchInviteDoc[]>([]);
  const [matchHistory, setMatchHistory] = useState<MatchRecordDoc[]>([]);
  const [onlineMatch, setOnlineMatch] = useState<ActiveOnlineMatch | null>(null);
  const [onlineFighter, setOnlineFighter] = useState<FighterId>('goku');
  const [soloRaidId, setSoloRaidId] = useState<RaidId>('taming_mahoraga');
  const [onlineRematchSent, setOnlineRematchSent] = useState(false);
  const [showOnlineLeaveMenu, setShowOnlineLeaveMenu] = useState(false);
  const [onlineNotice, setOnlineNotice] = useState<string | null>(null);
  const [liveFriendMsg, setLiveFriendMsg] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'guest' | 'loading' | 'saved' | 'saving' | 'error'>('guest');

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
  const cloudSaveReadyRef = useRef(false);
  const lastSavedFingerprintRef = useRef('');
  const saveTimerRef = useRef<number | null>(null);
  const latestSavePayloadRef = useRef<CloudSavePayload>({
    stats,
    selectedFighter: p1Id,
    selectedStage: stageId,
  });

  onlineMatchRef.current = onlineMatch;
  profileRef.current = profile;
  roomRef.current = room;
  latestSavePayloadRef.current = { stats, selectedFighter: p1Id, selectedStage: stageId };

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
      left: keys.has('KeyA') || ((mode === '1P' || mode === 'TRAINING' || net !== null) && keys.has('ArrowLeft')),
      right: keys.has('KeyD') || ((mode === '1P' || mode === 'TRAINING' || net !== null) && keys.has('ArrowRight')),
      up: keys.has('KeyW') || ((mode === '1P' || mode === 'TRAINING' || net !== null) && keys.has('ArrowUp')),
      down: keys.has('KeyS') || ((mode === '1P' || mode === 'TRAINING' || net !== null) && keys.has('ArrowDown')),
      block: keys.has('KeyF'),
      light: keys.has('KeyJ'),
      heavy: keys.has('KeyK'),
      skill1: keys.has('Digit1') || keys.has('KeyE') || keys.has('KeyZ'),
      skill2: keys.has('Digit2') || keys.has('KeyL') || keys.has('KeyX'),
      summon: keys.has('Digit3') || keys.has('KeyC'),
      domain: keys.has('Digit4') || keys.has('KeyV'),
      transform: keys.has('KeyG') || keys.has('KeyR'),
      dash: keys.has('KeyQ') || keys.has('ShiftLeft') || keys.has('Space'),
      extra: keys.has('Digit5') || keys.has('KeyU'),
    };

    if (net) {
      if (net.yourSlot !== 0) {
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
            extra: keys.has('Numpad6'),
          }
        : createEmptyInput();

    engine.setKeyInput(0, p1);
    engine.setKeyInput(1, p2);
  }, [mode]);

  const syncMouseToEngine = useCallback(() => {
    const engine = engineRef.current;
    const btns = mouseButtonsRef.current;
    const net = onlineMatchRef.current;
    if (net && net.yourSlot !== 0) {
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
          extra: keys.has('Digit5') || keys.has('KeyU'),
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
        if (saveTimerRef.current !== null) {
          window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        cloudSaveReadyRef.current = false;
        lastSavedFingerprintRef.current = '';
        setSaveStatus('guest');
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
        setSaveStatus('loading');
        const prof = await ensurePlayerProfile(u, 'goku');
        setProfile(prof);
        setOnlineFighter(prof.favoriteFighter || 'goku');

        // Load and merge permanent cloud save right on sign-in
        let syncedTitle = prof.equippedTitle ?? latestSavePayloadRef.current.stats.equippedTitle ?? null;
        try {
          const merged = await loadAndMergeCloudSave(prof.uid, latestSavePayloadRef.current);
          setStats(merged.payload.stats);
          saveStats(merged.payload.stats);
          setP1Id(merged.payload.selectedFighter);
          setStageId(merged.payload.selectedStage);
          if (merged.payload.stats.unlocked.includes(merged.payload.selectedFighter)) {
            setOnlineFighter(merged.payload.selectedFighter);
          }
          syncedTitle = merged.payload.stats.equippedTitle ?? prof.equippedTitle ?? null;
          lastSavedFingerprintRef.current = merged.fingerprint;
          cloudSaveReadyRef.current = true;
          setSaveStatus('saved');
        } catch (saveErr) {
          console.warn('Could not sync cloud save on sign-in:', saveErr);
          cloudSaveReadyRef.current = false;
          setSaveStatus('error');
        }

        wsClient.send({
          type: 'auth',
          uid: prof.uid,
          displayName: prof.displayName,
          friendCode: prof.friendCode,
          fighterId: prof.favoriteFighter || 'goku',
          equippedTitle: syncedTitle,
        });

        cleanupSocial.push(
          subscribeFriends(prof.uid, setFriends),
          subscribeFriendRequests(prof.uid, setFriendRequests),
          subscribeMatchInvites(prof.uid, setMatchInvites),
          subscribeMatchHistory(prof.uid, setMatchHistory)
        );
      } catch (err) {
        console.warn('Could not load online profile:', err);
        setSaveStatus('error');
        setLobbyError('Unable to load your online profile. Please try signing in again.');
      }
    });

    return () => {
      unsubAuth();
      clearSocial();
    };
  }, []);

  // Debounced auto-save to Firestore whenever progress or selections change
  useEffect(() => {
    const uid = profile?.uid;
    if (!uid || !cloudSaveReadyRef.current) return;
    const payload: CloudSavePayload = { stats, selectedFighter: p1Id, selectedStage: stageId };
    const fp = buildSaveFingerprint(payload);
    if (fp === lastSavedFingerprintRef.current) return;

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    setSaveStatus('saving');
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      const current = latestSavePayloadRef.current;
      const currentFp = buildSaveFingerprint(current);
      if (currentFp === lastSavedFingerprintRef.current) {
        setSaveStatus('saved');
        return;
      }
      void persistCloudSave(uid, current)
        .then(() => {
          lastSavedFingerprintRef.current = currentFp;
          setSaveStatus('saved');
        })
        .catch((err) => {
          console.warn('Cloud save failed:', err);
          setSaveStatus('error');
        });
    }, 1200);
  }, [profile?.uid, stats, p1Id, stageId]);

  // Flush any pending cloud save immediately when closing/hiding the tab
  useEffect(() => {
    const flushNow = () => {
      const uid = profileRef.current?.uid;
      if (!uid || !cloudSaveReadyRef.current) return;
      const current = latestSavePayloadRef.current;
      const fp = buildSaveFingerprint(current);
      if (fp === lastSavedFingerprintRef.current) return;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      lastSavedFingerprintRef.current = fp;
      void persistCloudSave(uid, current).catch(() => {});
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };

    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', onVisibility);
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
          equippedTitle: latestSavePayloadRef.current.stats.equippedTitle ?? p.equippedTitle ?? null,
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
          const isRaid = msg.room.kind === 'raid';
          const p1Slot = msg.room.players[0];
          const p2Slot = msg.room.players[1] ?? null;
          if (!p1Slot || (!isRaid && !p2Slot)) return;

          sound.unlock();
          sound.menuConfirm();
          engineRef.current?.stop();
          engineRef.current = null;
          keysRef.current.clear();
          mouseButtonsRef.current.clear();

          const raidAllies = isRaid
            ? msg.room.players
                .slice(1)
                .map((p, idx) =>
                  p
                    ? {
                        slot: (idx + 1) as 1 | 2,
                        uid: p.uid,
                        name: p.displayName,
                        friendCode: p.friendCode,
                        fighterId: p.fighterId,
                        level: p.level ?? 1,
                        extraAbility: p.extraAbility ?? null,
                      }
                    : null
                )
                .filter((x): x is NonNullable<typeof x> => x !== null)
            : [];

          const raidId: RaidId = msg.room.raidId ?? 'taming_mahoraga';
          const raidBossFighter: FighterId =
            raidId === 'arising_igris'
              ? 'jinwoo'
              : raidId === 'taming_kurama'
                ? 'naruto'
                : raidId === 'shibuya_incident'
                  ? 'kenjaku'
                  : raidId === 'final_valley'
                    ? 'madara'
                    : raidId === 'rabbit_goddess'
                      ? 'kaguya'
                      : raidId === 'destruction_of_konoha'
                        ? 'pain'
                        : 'megumi';
          const raidBossName =
            raidId === 'arising_igris'
              ? 'COMMANDER IGRIS'
              : raidId === 'taming_kurama'
                ? 'KURAMA BOSS'
                : raidId === 'shibuya_incident'
                  ? 'SHIBUYA CURSES'
                  : raidId === 'final_valley'
                    ? 'TEN-TAILS MADARA'
                    : raidId === 'rabbit_goddess'
                      ? 'KAGUYA OTSUTSUKI'
                      : raidId === 'destruction_of_konoha'
                        ? 'SIX PATHS OF PAIN'
                        : 'MAHORAGA BOSS';

          const nextNet: ActiveOnlineMatch = {
            roomCode: msg.room.roomCode,
            matchId: msg.matchId,
            kind: isRaid ? 'raid' : 'duel',
            raidId: isRaid ? raidId : undefined,
            yourSlot: msg.yourSlot,
            p1Uid: p1Slot.uid,
            p2Uid: isRaid ? 'raid_boss' : p2Slot!.uid,
            p1Name: p1Slot.displayName,
            p2Name: isRaid ? raidBossName : p2Slot!.displayName,
            p1FriendCode: p1Slot.friendCode,
            p2FriendCode: isRaid ? '' : p2Slot!.friendCode,
            p1Fighter: p1Slot.fighterId,
            p2Fighter: isRaid ? raidBossFighter : p2Slot!.fighterId,
            p1Level: p1Slot.level ?? 1,
            p2Level: isRaid ? 6 : (p2Slot!.level ?? 1),
            p1Extra: p1Slot.extraAbility ?? null,
            p2Extra: isRaid ? null : (p2Slot!.extraAbility ?? null),
            raidAllies,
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
          setMode(isRaid ? 'RAID' : '2P');
          setMatchResult(null);
          setShowOnline(false);
          setHud(buildInitialHud(nextNet.p1Fighter, nextNet.p2Fighter));
          setScreen('PLAYING');
          break;
        }
        case 'match:input': {
          const net = onlineMatchRef.current;
          if (net && net.yourSlot === 0) {
            if (net.kind === 'raid' && (msg.fromSlot === 1 || msg.fromSlot === 2)) {
              engineRef.current?.setRaidAllyInput(msg.fromSlot, msg.input);
            } else if (msg.fromSlot === 1) {
              engineRef.current?.setKeyInput(1, msg.input);
            }
          }
          break;
        }
        case 'match:ability': {
          const net = onlineMatchRef.current;
          if (net && net.yourSlot === 0) {
            if (net.kind === 'raid' && (msg.fromSlot === 1 || msg.fromSlot === 2)) {
              engineRef.current?.triggerRaidAllyAbility(msg.fromSlot, msg.slot);
            } else if (msg.fromSlot === 1) {
              engineRef.current?.triggerAbilityForSlot(1, msg.slot);
            }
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
          if (net && net.yourSlot !== 0) {
            engineRef.current?.applyNetSnapshot(msg.snapshot);
          }
          break;
        }
        case 'match:end': {
          const net = onlineMatchRef.current;
          if (net && net.yourSlot !== 0) {
            const myFighterId =
              net.kind === 'raid'
                ? (net.raidAllies.find((a) => a.slot === net.yourSlot)?.fighterId ?? onlineFighter)
                : net.p2Fighter;
            const raidId: RaidId = msg.stats.raidId ?? net.raidId ?? 'taming_mahoraga';
            const raidCfg = RAIDS[raidId];
            const raidCleared = net.kind === 'raid' && Boolean(msg.stats.raidCleared);
            const seriesOk =
              !raidCfg.requiredSeries || getFighterConfig(myFighterId).series === raidCfg.requiredSeries;
            const unlockedReward: ExtraAbilityId | null =
              raidCleared && raidCfg.requiredFighter && raidCfg.rewardId && myFighterId === raidCfg.requiredFighter
                ? raidCfg.rewardId
                : null;
            const unlockedFighterId: FighterId | null =
              raidCleared && seriesOk && raidCfg.unlockFighterId ? raidCfg.unlockFighterId : null;
            const unlockedTitleId: TitleId | null =
              raidCleared && seriesOk && raidCfg.unlockTitleId ? raidCfg.unlockTitleId : null;
            const myCoins =
              net.kind === 'raid'
                ? raidCleared
                  ? FIXED_PAYOUTS.raid.win
                  : FIXED_PAYOUTS.raid.loss
                : msg.winnerSlot === 'draw'
                  ? FIXED_PAYOUTS.online.draw
                  : msg.winnerSlot === 1
                    ? FIXED_PAYOUTS.online.win
                    : FIXED_PAYOUTS.online.loss;
            setStats((prev) => {
              let nextExtraUnlocked = prev.extraUnlocked;
              if (unlockedReward && raidCfg.requiredFighter) {
                const targetFighter = raidCfg.requiredFighter;
                const prevExtras = prev.extraUnlocked[targetFighter] ?? [];
                if (!prevExtras.includes(unlockedReward)) {
                  nextExtraUnlocked = {
                    ...prev.extraUnlocked,
                    [targetFighter]: [...prevExtras, unlockedReward],
                  };
                }
              }
              const nextUnlocked =
                unlockedFighterId && !prev.unlocked.includes(unlockedFighterId)
                  ? [...prev.unlocked, unlockedFighterId]
                  : prev.unlocked;
              const prevTitles = prev.unlockedTitles ?? [];
              const nextUnlockedTitles =
                unlockedTitleId && !prevTitles.includes(unlockedTitleId)
                  ? [...prevTitles, unlockedTitleId]
                  : prevTitles;
              const nextEquippedTitle =
                prev.equippedTitle ?? unlockedTitleId ?? null;
              const rewardTokenId = raidCleared && seriesOk ? (raidCfg.rewardTokenId ?? null) : null;
              const rewardTokenQty = rewardTokenId ? (raidCfg.rewardTokenQty ?? 1) : 0;
              const nextTokens = rewardTokenId
                ? {
                    ...(prev.tokens ?? {}),
                    [rewardTokenId]: (prev.tokens?.[rewardTokenId] ?? 0) + rewardTokenQty,
                  }
                : prev.tokens;
              if (unlockedTitleId && profileRef.current && prev.equippedTitle == null) {
                void updateProfileSettings(profileRef.current.uid, { equippedTitle: unlockedTitleId });
              }
              const next: PersistentStats = {
                ...prev,
                coins: prev.coins + myCoins,
                unlocked: nextUnlocked,
                totalWins: prev.totalWins + (msg.winnerSlot === (net.kind === 'raid' ? 0 : 1) ? 1 : 0),
                matchesPlayed: prev.matchesPlayed + 1,
                extraUnlocked: nextExtraUnlocked,
                unlockedTitles: nextUnlockedTitles,
                equippedTitle: nextEquippedTitle,
                tokens: nextTokens,
              };
              saveStats(next);
              return next;
            });
            setMatchResult({
              winner: msg.winnerSlot,
              stats: {
                ...msg.stats,
                coinsEarned: myCoins,
                raidId,
                usedFighterId: myFighterId,
                usedSukuna: myFighterId === 'sukuna',
                unlockedReward,
                unlockedFighterId,
                unlockedTitleId,
                rewardTokenId: raidCleared && seriesOk ? (raidCfg.rewardTokenId ?? null) : null,
                rewardTokenQty: raidCleared && seriesOk ? (raidCfg.rewardTokenQty ?? 0) : 0,
              },
            });
            setScreen('MATCH_END');
            if (net.kind === 'duel') {
              void persistOnlineMatchRecord(net, msg.winnerSlot, msg.matchId);
            }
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
      // Prevent focused <select> dropdowns (e.g. Training Lab) from hijacking WASD/A -> Aizen typeahead!
      if (screen === 'PLAYING' && document.activeElement instanceof HTMLSelectElement) {
        if (
          [
            'KeyW', 'KeyA', 'KeyS', 'KeyD',
            'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
            'Space', 'KeyJ', 'KeyK', 'KeyG', 'KeyQ', 'KeyF', 'KeyT', 'KeyY',
            'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'ShiftLeft', 'ShiftRight',
          ].includes(e.code)
        ) {
          document.activeElement.blur();
        }
      }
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

      if (screen === 'PLAYING' && !e.repeat && hud.beamClash?.phase === 'CLASH') {
        sound.unlock();
        const net = onlineMatchRef.current;
        if (['Space', 'Enter', 'KeyJ', 'KeyK', 'KeyZ', 'KeyX', 'Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code)) {
          if (net && net.yourSlot !== 0) {
            wsClient.send({ type: 'match:clashTap' });
          } else {
            const p2Key =
              mode === '2P' &&
              (e.code.startsWith('Arrow') || e.code === 'Enter' || e.code === 'Slash' || e.code === 'Period');
            engineRef.current?.tapBeamClash(p2Key ? 1 : 0);
          }
          return;
        }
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

      if (screen === 'PLAYING' && mode === 'TRAINING' && !onlineMatchRef.current && !e.repeat) {
        if (e.code === 'Tab') {
          e.preventDefault();
          setShowTrainingPanel((prev) => !prev);
          return;
        }
        if (e.code === 'KeyT') {
          engineRef.current?.resetTrainingPositions();
          return;
        }
        if (e.code === 'KeyY') {
          engineRef.current?.triggerDummyDomainNow();
          return;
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
  }, [screen, mode, showControls, infoFighterId, showOnline, hud.phase, syncKeysToEngine, syncMouseToEngine]);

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
          if (activeNet && activeNet.yourSlot !== 0) return;
          if (mode === 'TRAINING' && !activeNet) return;

          setMatchResult({ winner, stats: mStats });
          setScreen('MATCH_END');

          const isRaidClear = Boolean(mStats.isRaid && mStats.raidCleared);
          const raidId: RaidId = mStats.raidId ?? activeNet?.raidId ?? soloRaidId;
          const raidCfg = RAIDS[raidId];
          const usedFighterId: FighterId = mStats.usedFighterId ?? (activeNet ? activeNet.p1Fighter : p1Id);
          const seriesOk =
            !raidCfg.requiredSeries || getFighterConfig(usedFighterId).series === raidCfg.requiredSeries;
          const unlockedRewardNow: ExtraAbilityId | null =
            isRaidClear && raidCfg.requiredFighter && raidCfg.rewardId && usedFighterId === raidCfg.requiredFighter
              ? raidCfg.rewardId
              : null;
          const unlockedFighterNow: FighterId | null =
            isRaidClear && seriesOk && raidCfg.unlockFighterId ? raidCfg.unlockFighterId : null;
          const unlockedTitleNow: TitleId | null =
            isRaidClear && seriesOk && raidCfg.unlockTitleId ? raidCfg.unlockTitleId : null;

          setStats((prev) => {
            const won = winner === 0;
            const newStreak = mode === '1P' ? (won ? prev.winStreak + 1 : 0) : prev.winStreak;
            let nextExtraUnlocked = prev.extraUnlocked;
            if (unlockedRewardNow && raidCfg.requiredFighter) {
              const targetFighter = raidCfg.requiredFighter;
              const prevExtras = prev.extraUnlocked[targetFighter] ?? [];
              if (!prevExtras.includes(unlockedRewardNow)) {
                nextExtraUnlocked = {
                  ...prev.extraUnlocked,
                  [targetFighter]: [...prevExtras, unlockedRewardNow],
                };
              }
            }
            const nextUnlocked =
              unlockedFighterNow && !prev.unlocked.includes(unlockedFighterNow)
                ? [...prev.unlocked, unlockedFighterNow]
                : prev.unlocked;
            const prevTitles = prev.unlockedTitles ?? [];
            const nextUnlockedTitles =
              unlockedTitleNow && !prevTitles.includes(unlockedTitleNow)
                ? [...prevTitles, unlockedTitleNow]
                : prevTitles;
            const nextEquippedTitle =
              prev.equippedTitle ?? unlockedTitleNow ?? null;
            const rewardTokenId = mStats.rewardTokenId ?? null;
            const rewardTokenQty = mStats.rewardTokenQty ?? 0;
            const nextTokens = rewardTokenId && rewardTokenQty > 0
              ? {
                  ...(prev.tokens ?? {}),
                  [rewardTokenId]: (prev.tokens?.[rewardTokenId] ?? 0) + rewardTokenQty,
                }
              : prev.tokens;
            if (unlockedTitleNow && profileRef.current && prev.equippedTitle == null) {
              void updateProfileSettings(profileRef.current.uid, { equippedTitle: unlockedTitleNow });
            }
            const next: PersistentStats = {
              ...prev,
              unlocked: nextUnlocked,
              totalWins: prev.totalWins + (won ? 1 : 0),
              winStreak: newStreak,
              bestStreak: Math.max(prev.bestStreak, newStreak),
              bestCombo: Math.max(prev.bestCombo, mStats.p1MaxCombo, mode === '2P' ? mStats.p2MaxCombo : 0),
              matchesPlayed: prev.matchesPlayed + 1,
              coins: prev.coins + mStats.coinsEarned,
              extraUnlocked: nextExtraUnlocked,
              unlockedTitles: nextUnlockedTitles,
              equippedTitle: nextEquippedTitle,
              tokens: nextTokens,
            };
            saveStats(next);
            return next;
          });

          if (activeNet && activeNet.yourSlot === 0) {
            wsClient.send({
              type: 'match:end',
              winnerSlot: winner,
              stats: mStats,
            });
            if (activeNet.kind === 'duel') {
              void persistOnlineMatchRecord(activeNet, winner, activeNet.matchId);
            }
          }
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
        engine.setGuestViewSlot(net.yourSlot);
        if (net.kind === 'raid') {
          engine.startRaid(
            net.raidId ?? 'taming_mahoraga',
            net.stageId,
            net.p1Fighter,
            net.p1Level,
            net.p1Extra,
            net.raidAllies.map((a) => ({
              slot: a.slot,
              name: a.name,
              fighterId: a.fighterId,
              level: a.level,
              extraAbility: a.extraAbility,
            })),
            net.yourSlot === 0 ? (stats.equippedTitle ?? null) : null
          );
        } else {
          engine.startMatch(net.p1Fighter, net.p2Fighter, net.stageId, '2P', difficulty, {
            p1Level: net.p1Level,
            p2Level: net.p2Level,
            p1ExtraAbility: net.p1Extra,
            p2ExtraAbility: net.p2Extra,
            p1Title: net.yourSlot === 0 ? (stats.equippedTitle ?? null) : null,
            p2Title: net.yourSlot === 1 ? (stats.equippedTitle ?? null) : null,
          });
        }
      } else {
        engine.setNetworkMode('local');
        engine.setGuestViewSlot(0);
        if (mode === 'RAID') {
          const lv = stats.fighterLevels[p1Id] ?? 1;
          const ex = stats.equippedExtra[p1Id] ?? null;
          engine.startRaid(soloRaidId, stageId, p1Id, lv, ex, [], stats.equippedTitle ?? null);
        } else {
          engine.startMatch(p1Id, p2Id, stageId, mode, difficulty, {
            p1Level: stats.fighterLevels[p1Id] ?? 1,
            p2Level: mode === '2P' ? (stats.fighterLevels[p2Id] ?? 1) : 1,
            p1ExtraAbility: stats.equippedExtra[p1Id] ?? null,
            p2ExtraAbility: mode === '2P' ? (stats.equippedExtra[p2Id] ?? null) : null,
            p1Title: stats.equippedTitle ?? null,
          });
        }
        if (mode === 'TRAINING') {
          engine.setTrainingConfig(trainingConfig);
        }
      }
      engineRef.current = engine;
    }
  }, [screen, p1Id, p2Id, stageId, mode, difficulty, soloRaidId, trainingConfig, stats.fighterLevels, stats.equippedExtra, stats.equippedTitle, persistOnlineMatchRecord]);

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
      if (mode === 'TRAINING') {
        engineRef.current.setTrainingConfig(trainingConfig);
      }
      setScreen('PLAYING');
    } else {
      setScreen('PLAYING');
    }
  };

  const handleOpenTraining = () => {
    sound.unlock();
    sound.menuConfirm();
    destroyEngine();
    setMode('TRAINING');
    setShowTrainingPanel(true);
    setMatchResult(null);
    setSelectSlot(0);
    setScreen('SELECT');
  };

  const handleTrainingConfigChange = (partial: Partial<TrainingConfig>) => {
    sound.unlock();
    sound.menuSelect();
    setTrainingConfig((prev) => {
      const next = { ...prev, ...partial };
      engineRef.current?.setTrainingConfig(partial);
      return next;
    });
  };

  const handleTrainingSwapFighter = (slot: 0 | 1, fighterId: FighterId) => {
    sound.unlock();
    if (slot === 0) setP1Id(fighterId);
    else setP2Id(fighterId);
    const lv = Math.max(1, stats.fighterLevels[fighterId] ?? 1);
    const ex = stats.equippedExtra[fighterId] ?? null;
    engineRef.current?.setTrainingFighter(slot, fighterId, lv, ex);
  };

  const handlePickFighter = (id: FighterId) => {
    sound.unlock();
    const isUnlocked = mode === 'TRAINING' || stats.unlocked.includes(id);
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
    const fighter = pullFighterFromPack(tier);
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

  const handleUpgradeFighter = (fighterId: FighterId) => {
    sound.unlock();
    setStats((prev) => {
      if (!prev.unlocked.includes(fighterId)) return prev;
      const curLv = Math.max(1, prev.fighterLevels[fighterId] ?? 1);
      if (curLv >= MAX_FIGHTER_LEVEL) return prev;
      const cost = getLevelUpgradeCost(curLv);
      if (prev.coins < cost) return prev;
      sound.menuConfirm();
      const next: PersistentStats = {
        ...prev,
        coins: prev.coins - cost,
        fighterLevels: { ...prev.fighterLevels, [fighterId]: curLv + 1 },
      };
      saveStats(next);
      return next;
    });
  };

  const handleEquipTitle = (titleId: TitleId | null) => {
    sound.unlock();
    sound.menuSelect();
    setStats((prev) => {
      const next: PersistentStats = {
        ...prev,
        equippedTitle: titleId,
      };
      saveStats(next);
      return next;
    });
    if (profileRef.current) {
      setProfile((prev) => (prev ? { ...prev, equippedTitle: titleId } : prev));
      void updateProfileSettings(profileRef.current.uid, { equippedTitle: titleId });
    }
    if (roomRef.current) {
      const chosen = stats.unlocked.includes(onlineFighter) ? onlineFighter : (stats.unlocked[0] ?? 'goku');
      wsClient.send({
        type: 'lobby:select',
        fighterId: chosen,
        level: stats.fighterLevels[chosen] ?? 1,
        extraAbility: stats.equippedExtra[chosen] ?? null,
        equippedTitle: titleId,
      });
    }
  };

  const handleRedeemCode = (
    rawCode: string
  ): { ok: boolean; status: 'success' | 'already' | 'invalid'; message: string } => {
    const code = normalizeRedeemCode(rawCode);
    if (!code || !(code in ACTIVE_CODES)) {
      sound.menuSelect();
      return { ok: false, status: 'invalid', message: 'Invalid Code!' };
    }
    const already = (stats.redeemedCodes ?? []).includes(code);
    if (already) {
      sound.menuSelect();
      return { ok: false, status: 'already', message: 'Code Already Redeemed!' };
    }
    const reward = ACTIVE_CODES[code];
    sound.menuConfirm();
    setStats((prev) => {
      const prevRedeemed = prev.redeemedCodes ?? [];
      if (prevRedeemed.includes(code)) return prev;
      const prevTitles = prev.unlockedTitles ?? [];
      const nextTitles =
        reward.titleId && !prevTitles.includes(reward.titleId)
          ? [...prevTitles, reward.titleId]
          : prevTitles;
      const nextTokens =
        reward.tokenId && (reward.tokenQty ?? 1) > 0
          ? {
              ...(prev.tokens ?? {}),
              [reward.tokenId]: (prev.tokens?.[reward.tokenId] ?? 0) + (reward.tokenQty ?? 1),
            }
          : prev.tokens;
      const next: PersistentStats = {
        ...prev,
        coins: prev.coins + (reward.coins ?? 0),
        unlockedTitles: nextTitles,
        tokens: nextTokens,
        redeemedCodes: [...prevRedeemed, code],
      };
      saveStats(next);
      return next;
    });
    return { ok: true, status: 'success', message: formatCodeRewardMessage(reward) };
  };

  const handleEquipExtra = (fighterId: FighterId, extraId: ExtraAbilityId | null) => {
    sound.unlock();
    if (extraId !== null) {
      const cfg = EXTRA_ABILITIES[extraId];
      const lv = Math.max(1, stats.fighterLevels[fighterId] ?? 1);
      if (cfg?.requiredLevel && lv < cfg.requiredLevel) {
        sound.menuSelect();
        setOnlineNotice(`${cfg.name} requires ${getFighterConfig(fighterId).name} to be LV ${cfg.requiredLevel} (currently LV ${lv}).`);
        return;
      }
    }
    sound.menuSelect();
    setStats((prev) => {
      const next: PersistentStats = {
        ...prev,
        equippedExtra: { ...prev.equippedExtra, [fighterId]: extraId },
      };
      saveStats(next);
      return next;
    });
  };

  const handleOpenCharacters = () => {
    sound.unlock();
    sound.menuConfirm();
    destroyEngine();
    setMatchResult(null);
    setScreen('CHARACTERS');
  };

  const handleOpenRaids = () => {
    sound.unlock();
    sound.menuConfirm();
    setOnlineInitialTab('raids');
    setShowOnline(true);
  };

  const handleStartSoloRaid = (raidId: RaidId = 'taming_mahoraga') => {
    sound.unlock();
    sound.menuConfirm();
    destroyEngine();
    setOnlineMatch(null);
    setShowOnline(false);
    setMatchResult(null);
    const chosen = stats.unlocked.includes(onlineFighter)
      ? onlineFighter
      : stats.unlocked.includes(p1Id)
        ? p1Id
        : (stats.unlocked[0] ?? 'goku');
    const raidCfg = RAIDS[raidId];
    if (raidCfg.requiresDuo === 'naruto_uchiha') {
      setOnlineNotice('The Final Valley requires 2 players: Naruto + Madara (or Sasuke).');
      return;
    }
    if (raidCfg.entryTokenId && (raidCfg.entryTokenCost ?? 0) > 0) {
      const cost = raidCfg.entryTokenCost ?? 1;
      const have = stats.tokens?.[raidCfg.entryTokenId] ?? 0;
      if (have < cost) {
        setOnlineNotice(`Need ${cost}x ${TOKENS[raidCfg.entryTokenId].name} to enter "${raidCfg.title}".`);
        return;
      }
      setStats((prev) => {
        const next: PersistentStats = {
          ...prev,
          tokens: {
            ...(prev.tokens ?? {}),
            [raidCfg.entryTokenId!]: Math.max(0, (prev.tokens?.[raidCfg.entryTokenId!] ?? 0) - cost),
          },
        };
        saveStats(next);
        return next;
      });
    }
    const bossFighter: FighterId =
      raidId === 'arising_igris'
        ? 'jinwoo'
        : raidId === 'taming_kurama'
          ? 'naruto'
          : raidId === 'shibuya_incident'
            ? 'kenjaku'
            : raidId === 'final_valley'
              ? 'madara'
              : raidId === 'rabbit_goddess'
                ? 'kaguya'
                : raidId === 'destruction_of_konoha'
                  ? 'pain'
                  : 'megumi';
    setSoloRaidId(raidId);
    setP1Id(chosen);
    setP2Id(bossFighter);
    setStageId(raidCfg.stageId);
    setMode('RAID');
    setHud(buildInitialHud(chosen, bossFighter));
    setScreen('PLAYING');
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
    if (net && net.yourSlot !== 0) {
      const merged: InputState = { ...createEmptyInput(), ...partial };
      wsClient.send({ type: 'match:input', input: merged });
      return;
    }
    engineRef.current?.setTouchInput(partial);
  }, []);

  const handleTriggerAbility = useCallback(
    (slot: 'skill1' | 'skill2' | 'summon' | 'domain' | 'transform' | 'extra') => {
      sound.unlock();
      const net = onlineMatchRef.current;
      if (net && net.yourSlot !== 0) {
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
    if (hud.beamClash?.phase === 'CLASH') {
      const net = onlineMatchRef.current;
      if (net && net.yourSlot !== 0) wsClient.send({ type: 'match:clashTap' });
      else engineRef.current?.tapBeamClash(0);
      return;
    }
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
      if (cloudSaveReadyRef.current) {
        const current = latestSavePayloadRef.current;
        const fp = buildSaveFingerprint(current);
        if (fp !== lastSavedFingerprintRef.current) {
          await persistCloudSave(profileRef.current.uid, current).catch(() => {});
          lastSavedFingerprintRef.current = fp;
        }
      }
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
      equippedTitle: stats.equippedTitle ?? nextProf.equippedTitle ?? null,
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
    const chosen = stats.unlocked.includes(onlineFighter) ? onlineFighter : (stats.unlocked[0] ?? 'goku');
    wsClient.send({
      type: 'lobby:quickmatch',
      stageId,
      fighterId: chosen,
      level: stats.fighterLevels[chosen] ?? 1,
      extraAbility: stats.equippedExtra[chosen] ?? null,
      equippedTitle: stats.equippedTitle ?? null,
    });
  };

  const handleCreateRoom = (isPublic: boolean) => {
    sound.menuConfirm();
    setLobbyError(null);
    const chosen = stats.unlocked.includes(onlineFighter) ? onlineFighter : (stats.unlocked[0] ?? 'goku');
    wsClient.send({
      type: 'lobby:create',
      isPublic,
      stageId,
      fighterId: chosen,
      level: stats.fighterLevels[chosen] ?? 1,
      extraAbility: stats.equippedExtra[chosen] ?? null,
      equippedTitle: stats.equippedTitle ?? null,
    });
  };

  const handleCreateRaid = (raidId: RaidId = 'taming_mahoraga') => {
    sound.menuConfirm();
    setLobbyError(null);
    const chosen = stats.unlocked.includes(onlineFighter) ? onlineFighter : (stats.unlocked[0] ?? 'goku');
    const raidCfg = RAIDS[raidId];
    let tokenSpent = false;
    if (raidCfg.entryTokenId && (raidCfg.entryTokenCost ?? 0) > 0) {
      const cost = raidCfg.entryTokenCost ?? 1;
      const have = stats.tokens?.[raidCfg.entryTokenId] ?? 0;
      if (have < cost) {
        setLobbyError(`Need ${cost}x ${TOKENS[raidCfg.entryTokenId].name} to host "${raidCfg.title}".`);
        return;
      }
      setStats((prev) => {
        const next: PersistentStats = {
          ...prev,
          tokens: {
            ...(prev.tokens ?? {}),
            [raidCfg.entryTokenId!]: Math.max(0, (prev.tokens?.[raidCfg.entryTokenId!] ?? 0) - cost),
          },
        };
        saveStats(next);
        return next;
      });
      tokenSpent = true;
    }
    wsClient.send({
      type: 'lobby:createRaid',
      raidId,
      stageId: raidCfg.stageId,
      fighterId: chosen,
      level: stats.fighterLevels[chosen] ?? 1,
      extraAbility: stats.equippedExtra[chosen] ?? null,
      equippedTitle: stats.equippedTitle ?? null,
      tokenSpent,
    });
  };

  const handleStartRaid = () => {
    sound.menuConfirm();
    wsClient.send({ type: 'raid:start' });
  };

  const handleJoinRoom = (code: string) => {
    sound.menuConfirm();
    setLobbyError(null);
    const chosen = stats.unlocked.includes(onlineFighter) ? onlineFighter : (stats.unlocked[0] ?? 'goku');
    wsClient.send({
      type: 'lobby:join',
      roomCode: code.toUpperCase(),
      fighterId: chosen,
      level: stats.fighterLevels[chosen] ?? 1,
      extraAbility: stats.equippedExtra[chosen] ?? null,
      equippedTitle: stats.equippedTitle ?? null,
    });
  };

  const handleLeaveRoom = () => {
    sound.menuSelect();
    wsClient.send({ type: 'lobby:leave' });
    setRoom(null);
    setYourSlot(null);
  };

  const handleSelectOnlineFighter = (id: FighterId) => {
    if (!stats.unlocked.includes(id)) return;
    sound.menuSelect();
    setOnlineFighter(id);
    if (roomRef.current) {
      wsClient.send({
        type: 'lobby:select',
        fighterId: id,
        level: stats.fighterLevels[id] ?? 1,
        extraAbility: stats.equippedExtra[id] ?? null,
        equippedTitle: stats.equippedTitle ?? null,
      });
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
      wsClient.send({
        type: 'lobby:create',
        isPublic: false,
        stageId,
        fighterId: onlineFighter,
        equippedTitle: stats.equippedTitle ?? null,
      });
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
              {profile ? (
                <button
                  onClick={() => {
                    if (saveStatus === 'error' && profileRef.current) {
                      const uid = profileRef.current.uid;
                      setSaveStatus('saving');
                      const run = cloudSaveReadyRef.current
                        ? persistCloudSave(uid, latestSavePayloadRef.current).then(() => {
                            lastSavedFingerprintRef.current = buildSaveFingerprint(latestSavePayloadRef.current);
                          })
                        : loadAndMergeCloudSave(uid, latestSavePayloadRef.current).then((merged) => {
                            setStats(merged.payload.stats);
                            saveStats(merged.payload.stats);
                            setP1Id(merged.payload.selectedFighter);
                            setStageId(merged.payload.selectedStage);
                            lastSavedFingerprintRef.current = merged.fingerprint;
                            cloudSaveReadyRef.current = true;
                          });
                      void run.then(() => setSaveStatus('saved')).catch(() => setSaveStatus('error'));
                    } else {
                      handleOpenOnline();
                    }
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold text-emerald-200 hover:text-white border border-emerald-400/50 bg-[#0d1f1a]/85 transition-colors cursor-pointer whitespace-nowrap"
                  title="Your progress is saved permanently to your Google account"
                >
                  {saveStatus === 'saved' ? (
                    <Check className="w-4 h-4 text-emerald-300" />
                  ) : (
                    <Cloud className="w-4 h-4 text-emerald-300" />
                  )}
                  <span className="hidden sm:inline">
                    {saveStatus === 'saving'
                      ? 'Saving...'
                      : saveStatus === 'loading'
                        ? 'Syncing...'
                        : saveStatus === 'error'
                          ? 'Save Retry'
                          : 'Cloud Saved'}
                  </span>
                </button>
              ) : (
                <button
                  onClick={() => void handleSignIn()}
                  disabled={signingIn}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold text-emerald-200 hover:text-white border border-emerald-400/55 bg-[#0f241f]/85 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                  title="Sign in with Google to save your progress permanently across devices"
                >
                  <Cloud className="w-4 h-4" />
                  <span>{signingIn ? 'Signing In...' : 'Save Progress'}</span>
                </button>
              )}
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
                <button
                  onClick={() => {
                    sound.unlock();
                    sound.menuSelect();
                    setMode('TRAINING');
                  }}
                  className={`px-4 py-1.5 text-sm font-bold tracking-wide transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'TRAINING' ? 'bg-cyan-500 text-[#0b0610]' : 'text-stone-300 hover:text-white'
                  }`}
                >
                  Training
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
              {mode === 'TRAINING' && (
                <span className="px-3 py-1.5 text-xs font-semibold text-cyan-200 border border-cyan-400/45 bg-cyan-950/60">
                  ∞ HP · Hit Dummy · Domain Dummy
                </span>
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
                onClick={handleOpenCharacters}
                className="inline-flex items-center gap-2 px-6 py-3 text-lg font-bold tracking-wide text-emerald-100 hover:text-white border-2 border-emerald-400/70 bg-[#0d241c]/90 hover:bg-[#13352a] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Shield className="w-5 h-5 text-emerald-300" />
                <span>Characters</span>
              </button>
              <button
                onClick={handleOpenRaids}
                className="inline-flex items-center gap-2 px-6 py-3 text-lg font-bold tracking-wide text-amber-100 hover:text-white border-2 border-amber-400/80 bg-[#2a1407]/90 hover:bg-[#3c1d0a] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Flame className="w-5 h-5 text-amber-300" />
                <span>Raids</span>
              </button>
              <button
                onClick={handleOpenPacks}
                className="inline-flex items-center gap-2 px-6 py-3 text-lg font-bold tracking-wide text-amber-200 hover:text-white border-2 border-amber-400/60 bg-[#1b1026]/85 transition-colors cursor-pointer whitespace-nowrap"
              >
                <PackageOpen className="w-5 h-5" />
                <span>Open Packs</span>
              </button>
              <button
                onClick={() => {
                  sound.unlock();
                  sound.menuSelect();
                  setShowCodes(true);
                }}
                className="inline-flex items-center gap-2 px-5 py-3 text-lg font-bold tracking-wide text-purple-100 hover:text-white border-2 border-purple-400/70 bg-[#1d1030]/90 hover:bg-[#2a1746] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Gift className="w-5 h-5 text-purple-300" />
                <span>Codes</span>
              </button>
              <button
                onClick={handleOpenTraining}
                className="inline-flex items-center gap-2 px-5 py-3 text-lg font-bold tracking-wide text-cyan-100 hover:text-white border-2 border-cyan-400/70 bg-[#0b1f29]/90 hover:bg-[#113140] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Target className="w-5 h-5 text-cyan-300" />
                <span>Training</span>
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

      {/* CHARACTERS / LEVELING & EXTRA ABILITIES SCREEN */}
      {screen === 'CHARACTERS' && (
        <CharactersScreen
          stats={stats}
          onUpgradeFighter={handleUpgradeFighter}
          onEquipExtra={handleEquipExtra}
          onEquipTitle={handleEquipTitle}
          onOpenRaid={handleOpenRaids}
          onOpenPacks={handleOpenPacks}
          onBack={handleBackToTitle}
        />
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
                {mode === 'TRAINING' ? 'Training Lab — All Legends Unlocked' : 'Select Legend & Stage'}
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
                    if (mode !== 'TRAINING' && !stats.unlocked.includes(p2Id)) {
                      setInfoFighterId(p2Id);
                      return;
                    }
                    setP1Id(p2Id);
                    setP2Id(p1Id);
                  }}
                  title={
                    mode === 'TRAINING' || stats.unlocked.includes(p2Id)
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
                      {mode === '1P' ? `Opponent (${difficulty})` : mode === 'TRAINING' ? 'Training Dummy' : 'Player 2'}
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
                        selectSlot === 0 && mode !== 'TRAINING'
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
                  const isUnlocked = mode === 'TRAINING' || stats.unlocked.includes(f.id);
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
                className={`w-full lg:w-auto inline-flex items-center justify-center gap-2.5 active:translate-y-0.5 font-display text-3xl font-extrabold tracking-wider px-12 py-5 border-2 transition-all cursor-pointer whitespace-nowrap ${
                  mode === 'TRAINING'
                    ? 'bg-cyan-500 hover:bg-cyan-400 text-[#0b0610] border-cyan-100/90 shadow-[0_6px_0_#0e4f63]'
                    : 'bg-rose-600 hover:bg-rose-500 text-white border-amber-200/85 shadow-[0_6px_0_#520a18]'
                }`}
              >
                {mode === 'TRAINING' ? <Target className="w-6 h-6" /> : <Swords className="w-6 h-6" />}
                <span>{mode === 'TRAINING' ? 'Start Lab' : 'Fight'}</span>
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

          {screen === 'PLAYING' && mode === 'TRAINING' && !onlineMatch && !hud.domainClash && (
            <TrainingPanel
              config={trainingConfig}
              p1Id={hud.p1.id}
              p2Id={hud.p2.id}
              open={showTrainingPanel}
              onToggleOpen={() => setShowTrainingPanel((prev) => !prev)}
              onChangeConfig={handleTrainingConfigChange}
              onSwapFighter={handleTrainingSwapFighter}
              onTriggerDummyDomain={() => engineRef.current?.triggerDummyDomainNow()}
              onResetPositions={() => engineRef.current?.resetTrainingPositions()}
              onResetMeters={() => engineRef.current?.resetTrainingMeters()}
            />
          )}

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

          {/* Beam Clash Tug-of-War Overlay */}
          {screen === 'PLAYING' && hud.beamClash && (
            <div
              className="fixed inset-x-0 top-20 z-30 flex flex-col items-center px-4 pointer-events-none"
              role="status"
              aria-live="polite"
            >
              <div className="pointer-events-auto w-full max-w-lg rounded-2xl border-2 border-amber-300/90 bg-[#0d0816]/90 px-4 py-3 shadow-[0_0_40px_rgba(251,191,36,0.45)] backdrop-blur-sm">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="font-display text-3xl font-extrabold tracking-widest text-amber-300 animate-pulse leading-none">
                    CLASH!
                  </span>
                  <span className="rounded bg-black/70 border border-amber-300/40 px-2 py-0.5 font-mono-num text-sm font-bold text-white">
                    {hud.beamClash.phase === 'CLASH' ? `${hud.beamClash.remainingSec.toFixed(1)}s` : 'OVERPOWERED!'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                  <span style={{ color: hud.beamClash.p1Bright }} className="truncate">
                    {hud.beamClash.p1Name}: {hud.beamClash.p1BeamName} ({hud.beamClash.p1Taps})
                  </span>
                  <span style={{ color: hud.beamClash.p2Bright }} className="truncate">
                    ({hud.beamClash.p2Taps}) {hud.beamClash.p2BeamName}: {hud.beamClash.p2Name}
                  </span>
                </div>
                <div className="relative h-5 w-full rounded-full overflow-hidden border border-white/35 bg-slate-950">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${Math.max(0, Math.min(100, hud.beamClash.meter))}%`,
                      background: `linear-gradient(90deg, ${hud.beamClash.p1Color}, ${hud.beamClash.p1Bright})`,
                    }}
                  />
                  {/* 25% and 75% instant-win threshold markers */}
                  <div className="absolute top-0 bottom-0 left-1/4 w-0.5 bg-white/60" />
                  <div className="absolute top-0 bottom-0 left-3/4 w-0.5 bg-white/60" />
                  <div
                    className="absolute top-0 bottom-0 w-1.5 -ml-[3px] bg-white shadow-[0_0_10px_#fff]"
                    style={{ left: `${Math.max(0, Math.min(100, hud.beamClash.meter))}%` }}
                  />
                </div>
                {hud.beamClash.phase === 'CLASH' && (
                  <button
                    type="button"
                    onClick={() => {
                      sound.unlock();
                      const net = onlineMatchRef.current;
                      if (net && net.yourSlot !== 0) wsClient.send({ type: 'match:clashTap' });
                      else engineRef.current?.tapBeamClash(0);
                    }}
                    className="mt-2.5 w-full rounded-xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 py-1.5 font-display text-xl font-extrabold uppercase tracking-widest text-slate-950 shadow cursor-pointer active:scale-[0.98]"
                  >
                    MASH SPACE / TAP / CLICK!
                  </button>
                )}
              </div>
            </div>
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
                  {/* Live Add Friend inside active online 1v1 or raid! */}
                  {(() => {
                    const targets =
                      onlineMatch.kind === 'raid'
                        ? [
                            ...(onlineMatch.yourSlot !== 0
                              ? [{ uid: onlineMatch.p1Uid, name: onlineMatch.p1Name, code: onlineMatch.p1FriendCode }]
                              : []),
                            ...onlineMatch.raidAllies
                              .filter((a) => a.slot !== onlineMatch.yourSlot)
                              .map((a) => ({ uid: a.uid, name: a.name, code: a.friendCode })),
                          ]
                        : [
                            onlineMatch.yourSlot === 0
                              ? { uid: onlineMatch.p2Uid, name: onlineMatch.p2Name, code: onlineMatch.p2FriendCode }
                              : { uid: onlineMatch.p1Uid, name: onlineMatch.p1Name, code: onlineMatch.p1FriendCode },
                          ];
                    return targets
                      .filter((t) => t.code && !friends.some((fr) => fr.uidA === t.uid || fr.uidB === t.uid))
                      .map((t) => (
                        <button
                          key={t.uid}
                          onClick={() => {
                            void handleSendFriendRequest(t.code).then((res) => {
                              setLiveFriendMsg(res.message);
                              window.setTimeout(() => setLiveFriendMsg(null), 2600);
                            });
                          }}
                          className="w-full inline-flex items-center justify-center gap-2 py-2 bg-sky-950/75 hover:bg-sky-900/80 text-sky-100 font-display text-lg font-bold border border-sky-400/50 cursor-pointer"
                        >
                          <UserPlus className="w-4 h-4" />
                          <span>Add Friend: {t.name}</span>
                        </button>
                      ));
                  })()}
                  {liveFriendMsg && (
                    <div className="text-xs text-emerald-300 font-semibold">{liveFriendMsg}</div>
                  )}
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
                  {matchResult.stats.isRaid && matchResult.stats.raidCleared && (() => {
                    const rId: RaidId = matchResult.stats.raidId ?? 'taming_mahoraga';
                    const rCfg = RAIDS[rId];
                    const reqName = rCfg.requiredFighter
                      ? getFighterConfig(rCfg.requiredFighter).name.toUpperCase()
                      : null;
                    const unlockedId = matchResult.stats.unlockedReward ?? null;
                    const unlockedName = unlockedId ? EXTRA_ABILITIES[unlockedId].name : null;
                    const isForm = unlockedId ? EXTRA_ABILITIES[unlockedId].kind === 'form' : false;
                    const unlockedFighterId = matchResult.stats.unlockedFighterId ?? null;
                    const unlockedTitleId = matchResult.stats.unlockedTitleId ?? null;
                    const rewardTokenId = matchResult.stats.rewardTokenId ?? null;
                    const rewardTokenQty = matchResult.stats.rewardTokenQty ?? 0;
                    if (rewardTokenId && rewardTokenQty > 0) {
                      return (
                        <div className="mt-2 px-3 py-1.5 border border-yellow-400/75 bg-yellow-500/20 text-xs font-bold text-yellow-100">
                          {`REWARD: +${rewardTokenQty}x ${TOKENS[rewardTokenId].name}! Use it to unlock "The Rabbit Goddess".`}
                        </div>
                      );
                    }
                    if (!reqName && (unlockedFighterId || unlockedTitleId)) {
                      const fName = unlockedFighterId ? getFighterConfig(unlockedFighterId).name.toUpperCase() : '';
                      const tName = unlockedTitleId ? TITLES[unlockedTitleId].label : '';
                      return (
                        <div className="mt-2 px-3 py-1.5 border border-purple-400/70 bg-purple-500/20 text-xs font-bold text-purple-100">
                          {`UNLOCKED: ${[fName, tName ? `"${tName}" TITLE` : ''].filter(Boolean).join(' & ')} (Equip Title in Characters)!`}
                        </div>
                      );
                    }
                    if (!reqName && rCfg.requiredSeries) {
                      return (
                        <div className="mt-2 px-3 py-1.5 border border-purple-400/60 bg-purple-500/15 text-xs font-bold text-purple-200">
                          {`Clear "${rCfg.title}" using a ${rCfg.requiredSeries} fighter to unlock ${rCfg.rewardLabel}.`}
                        </div>
                      );
                    }
                    return (
                      <div className="mt-2 px-3 py-1.5 border border-amber-400/60 bg-amber-500/15 text-xs font-bold text-amber-200">
                        {unlockedName
                          ? isForm
                            ? `UNLOCKED FOR ${reqName}: ${unlockedName} (Equip in Characters at LV ${EXTRA_ABILITIES[unlockedId!].requiredLevel ?? 15})!`
                            : `UNLOCKED FOR ${reqName}: ${unlockedName} (Characters → Key 5)!`
                          : `Clear "${rCfg.title}" using ${reqName} to unlock ${rCfg.rewardLabel}.`}
                      </div>
                    );
                  })()}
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
          unlockedFighters={stats.unlocked}
          fighterLevels={stats.fighterLevels}
          tokens={stats.tokens ?? {}}
          onFetchProfile={fetchPlayerProfile}
          initialTab={onlineInitialTab}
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
          onCreateRaid={handleCreateRaid}
          onStartRaid={handleStartRaid}
          onStartSoloRaid={handleStartSoloRaid}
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
            setOnlineInitialTab('arena');
          }}
        />
      )}
      {showCodes && (
        <CodesModal
          redeemedCount={(stats.redeemedCodes ?? []).length}
          onRedeem={handleRedeemCode}
          onClose={() => setShowCodes(false)}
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
