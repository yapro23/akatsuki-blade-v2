import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { FIGHTERS } from '../game/fighters';
import {
  EXTRA_ABILITIES,
  ExtraAbilityId,
  FighterId,
  MAX_FIGHTER_LEVEL,
  PersistentStats,
  StageId,
  STARTER_UNLOCKED,
  TitleId,
  TITLES,
  TokenId,
  TOKENS,
} from '../game/types';

export interface CloudSavePayload {
  stats: PersistentStats;
  selectedFighter: FighterId;
  selectedStage: StageId;
}

const VALID_FIGHTERS = new Set<string>(FIGHTERS.map((f) => f.id));
const VALID_EXTRAS = new Set<string>(Object.keys(EXTRA_ABILITIES));
const VALID_TITLES = new Set<string>(Object.keys(TITLES));
const VALID_TOKENS = new Set<string>(Object.keys(TOKENS));
const VALID_STAGES = new Set<StageId>(['shrine', 'bamboo', 'bridge', 'mirror', 'wisteria', 'crater']);
const LAST_SYNC_UID_KEY = 'akatsuki_blade_last_save_uid_v1';

// Tracks whether userSaves/{uid} is known to exist in Firestore this session
const existingSaveUids = new Set<string>();

function clampInt(raw: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeFighterId(raw: unknown, fallback: FighterId = 'goku'): FighterId {
  if (typeof raw === 'string' && VALID_FIGHTERS.has(raw)) return raw as FighterId;
  return fallback;
}

function sanitizeStageId(raw: unknown, fallback: StageId = 'shrine'): StageId {
  if (typeof raw === 'string' && VALID_STAGES.has(raw as StageId)) return raw as StageId;
  return fallback;
}

function sanitizeUnlocked(raw: unknown): FighterId[] {
  const arr = Array.isArray(raw) ? raw : [];
  const valid = arr.filter((id): id is FighterId => typeof id === 'string' && VALID_FIGHTERS.has(id));
  return Array.from(new Set<FighterId>([...STARTER_UNLOCKED, ...valid])).slice(0, 64);
}

function sanitizeLevels(raw: unknown): Partial<Record<FighterId, number>> {
  const out: Partial<Record<FighterId, number>> = {};
  if (!raw || typeof raw !== 'object') return out;
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 64) break;
    if (!VALID_FIGHTERS.has(k)) continue;
    const lvl = clampInt(v, 1, MAX_FIGHTER_LEVEL, 1);
    if (lvl > 1) {
      out[k as FighterId] = lvl;
      count++;
    }
  }
  return out;
}

function sanitizeExtraUnlocked(raw: unknown): Partial<Record<FighterId, ExtraAbilityId[]>> {
  const out: Partial<Record<FighterId, ExtraAbilityId[]>> = {};
  if (!raw || typeof raw !== 'object') return out;
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 64) break;
    if (!VALID_FIGHTERS.has(k) || !Array.isArray(v)) continue;
    const valid = Array.from(
      new Set(v.filter((id): id is ExtraAbilityId => typeof id === 'string' && VALID_EXTRAS.has(id)))
    ).slice(0, 16);
    if (valid.length > 0) {
      out[k as FighterId] = valid;
      count++;
    }
  }
  return out;
}

function sanitizeEquippedExtra(raw: unknown): Partial<Record<FighterId, ExtraAbilityId | null>> {
  const out: Partial<Record<FighterId, ExtraAbilityId | null>> = {};
  if (!raw || typeof raw !== 'object') return out;
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 64) break;
    if (!VALID_FIGHTERS.has(k)) continue;
    if (v === null) {
      out[k as FighterId] = null;
      count++;
    } else if (typeof v === 'string' && VALID_EXTRAS.has(v)) {
      out[k as FighterId] = v as ExtraAbilityId;
      count++;
    }
  }
  return out;
}

function sanitizeTitles(raw: unknown): TitleId[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(raw.filter((id): id is TitleId => typeof id === 'string' && VALID_TITLES.has(id)))
  ).slice(0, 32);
}

function sanitizeEquippedTitle(raw: unknown, unlocked: TitleId[]): TitleId | null {
  if (typeof raw === 'string' && VALID_TITLES.has(raw) && unlocked.includes(raw as TitleId)) {
    return raw as TitleId;
  }
  return null;
}

function sanitizeTokens(raw: unknown): Partial<Record<TokenId, number>> {
  const out: Partial<Record<TokenId, number>> = {};
  if (!raw || typeof raw !== 'object') return out;
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 16) break;
    if (!VALID_TOKENS.has(k)) continue;
    const qty = clampInt(v, 0, 999, 0);
    if (qty > 0) {
      out[k as TokenId] = qty;
      count++;
    }
  }
  return out;
}

function sanitizeRedeemedCodes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .filter((c): c is string => typeof c === 'string')
        .map((c) => c.trim().toUpperCase())
        .filter((c) => c.length >= 1 && c.length <= 40 && /^[A-Z0-9_-]+$/.test(c))
    )
  ).slice(0, 128);
}

export function sanitizeSavePayload(payload: CloudSavePayload): {
  totalWins: number;
  winStreak: number;
  bestStreak: number;
  bestCombo: number;
  matchesPlayed: number;
  coins: number;
  packsOpened: number;
  unlocked: FighterId[];
  fighterLevels: Partial<Record<FighterId, number>>;
  extraUnlocked: Partial<Record<FighterId, ExtraAbilityId[]>>;
  equippedExtra: Partial<Record<FighterId, ExtraAbilityId | null>>;
  unlockedTitles: TitleId[];
  equippedTitle: TitleId | null;
  tokens: Partial<Record<TokenId, number>>;
  redeemedCodes: string[];
  selectedFighter: FighterId;
  selectedStage: StageId;
} {
  const s = payload.stats;
  const unlockedTitles = sanitizeTitles(s.unlockedTitles);
  return {
    totalWins: clampInt(s.totalWins, 0, 1_000_000),
    winStreak: clampInt(s.winStreak, 0, 1_000_000),
    bestStreak: clampInt(s.bestStreak, 0, 1_000_000),
    bestCombo: clampInt(s.bestCombo, 0, 10_000),
    matchesPlayed: clampInt(s.matchesPlayed, 0, 1_000_000),
    coins: clampInt(s.coins, 0, 100_000_000),
    packsOpened: clampInt(s.packsOpened, 0, 1_000_000),
    unlocked: sanitizeUnlocked(s.unlocked),
    fighterLevels: sanitizeLevels(s.fighterLevels),
    extraUnlocked: sanitizeExtraUnlocked(s.extraUnlocked),
    equippedExtra: sanitizeEquippedExtra(s.equippedExtra),
    unlockedTitles,
    equippedTitle: sanitizeEquippedTitle(s.equippedTitle, unlockedTitles),
    tokens: sanitizeTokens(s.tokens),
    redeemedCodes: sanitizeRedeemedCodes(s.redeemedCodes),
    selectedFighter: sanitizeFighterId(payload.selectedFighter, 'goku'),
    selectedStage: sanitizeStageId(payload.selectedStage, 'shrine'),
  };
}

export function buildSaveFingerprint(payload: CloudSavePayload): string {
  const clean = sanitizeSavePayload(payload);
  return JSON.stringify(clean);
}

function getLastSyncUid(): string | null {
  try {
    return localStorage.getItem(LAST_SYNC_UID_KEY);
  } catch {
    return null;
  }
}

function setLastSyncUid(uid: string): void {
  try {
    localStorage.setItem(LAST_SYNC_UID_KEY, uid);
  } catch {
    // ignore storage errors
  }
}

function mergeStats(
  local: PersistentStats,
  cloud: ReturnType<typeof sanitizeSavePayload>,
  isSameBrowserAccount: boolean
): PersistentStats {
  // Always keep the union of unlocked fighters, extra abilities, and max fighter levels
  const unlocked = Array.from(new Set<FighterId>([...STARTER_UNLOCKED, ...local.unlocked, ...cloud.unlocked])).slice(0, 64);

  const fighterLevels: Partial<Record<FighterId, number>> = { ...cloud.fighterLevels };
  for (const [fid, lvl] of Object.entries(local.fighterLevels) as Array<[FighterId, number]>) {
    if (VALID_FIGHTERS.has(fid) && typeof lvl === 'number') {
      fighterLevels[fid] = Math.max(fighterLevels[fid] ?? 1, clampInt(lvl, 1, MAX_FIGHTER_LEVEL, 1));
    }
  }

  const extraUnlocked: Partial<Record<FighterId, ExtraAbilityId[]>> = {};
  const extraKeys = new Set<string>([
    ...Object.keys(cloud.extraUnlocked),
    ...Object.keys(local.extraUnlocked),
  ]);
  for (const fid of extraKeys) {
    if (!VALID_FIGHTERS.has(fid)) continue;
    const merged = Array.from(
      new Set<ExtraAbilityId>([
        ...(cloud.extraUnlocked[fid as FighterId] ?? []),
        ...(local.extraUnlocked[fid as FighterId] ?? []),
      ])
    ).filter((id) => VALID_EXTRAS.has(id));
    if (merged.length > 0) extraUnlocked[fid as FighterId] = merged.slice(0, 16);
  }

  const equippedExtra: Partial<Record<FighterId, ExtraAbilityId | null>> = {
    ...local.equippedExtra,
    ...cloud.equippedExtra,
  };

  // Avoid reviving spent coins on fresh browsers:
  // pick the save with more total gameplay activity (matches + packs + upgrades) for mutable counters.
  const localLevelSum = Object.values(local.fighterLevels).reduce((a, b) => a + Math.max(0, (b ?? 1) - 1), 0);
  const cloudLevelSum = Object.values(cloud.fighterLevels).reduce((a, b) => a + Math.max(0, (b ?? 1) - 1), 0);
  const localScore = local.matchesPlayed + local.packsOpened + localLevelSum;
  const cloudScore = cloud.matchesPlayed + cloud.packsOpened + cloudLevelSum;
  const preferLocalCounters = isSameBrowserAccount ? localScore > cloudScore : localScore > cloudScore && local.matchesPlayed + local.packsOpened > 0;

  const unlockedTitles = Array.from(
    new Set<TitleId>([...(local.unlockedTitles ?? []), ...cloud.unlockedTitles])
  ).filter((id) => VALID_TITLES.has(id)).slice(0, 32);
  const equippedTitle = sanitizeEquippedTitle(
    cloud.equippedTitle ?? local.equippedTitle ?? null,
    unlockedTitles
  );

  return {
    totalWins: Math.max(local.totalWins, cloud.totalWins),
    winStreak: preferLocalCounters ? local.winStreak : cloud.winStreak,
    bestStreak: Math.max(local.bestStreak, cloud.bestStreak),
    bestCombo: Math.max(local.bestCombo, cloud.bestCombo),
    matchesPlayed: Math.max(local.matchesPlayed, cloud.matchesPlayed),
    coins: preferLocalCounters ? clampInt(local.coins, 0, 100_000_000) : cloud.coins,
    unlocked,
    packsOpened: Math.max(local.packsOpened, cloud.packsOpened),
    fighterLevels,
    extraUnlocked,
    equippedExtra,
    unlockedTitles,
    equippedTitle,
    tokens: preferLocalCounters ? sanitizeTokens(local.tokens) : cloud.tokens,
    redeemedCodes: Array.from(
      new Set<string>([...sanitizeRedeemedCodes(local.redeemedCodes), ...cloud.redeemedCodes])
    ).slice(0, 128),
  };
}

export async function loadAndMergeCloudSave(
  uid: string,
  localPayload: CloudSavePayload
): Promise<{ payload: CloudSavePayload; fingerprint: string; createdNew: boolean }> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    return {
      payload: localPayload,
      fingerprint: buildSaveFingerprint(localPayload),
      createdNew: false,
    };
  }

  const path = `userSaves/${uid}`;
  const ref = doc(db, 'userSaves', uid);
  let snap;
  try {
    snap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (!snap.exists()) {
    const clean = sanitizeSavePayload(localPayload);
    try {
      await setDoc(ref, {
        uid,
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      existingSaveUids.add(uid);
      setLastSyncUid(uid);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
    const payload: CloudSavePayload = {
      stats: {
        totalWins: clean.totalWins,
        winStreak: clean.winStreak,
        bestStreak: clean.bestStreak,
        bestCombo: clean.bestCombo,
        matchesPlayed: clean.matchesPlayed,
        coins: clean.coins,
        unlocked: clean.unlocked,
        packsOpened: clean.packsOpened,
        fighterLevels: clean.fighterLevels,
        extraUnlocked: clean.extraUnlocked,
        equippedExtra: clean.equippedExtra,
        unlockedTitles: clean.unlockedTitles,
        equippedTitle: clean.equippedTitle,
        tokens: clean.tokens,
        redeemedCodes: clean.redeemedCodes,
      },
      selectedFighter: clean.selectedFighter,
      selectedStage: clean.selectedStage,
    };
    return { payload, fingerprint: JSON.stringify(clean), createdNew: true };
  }

  existingSaveUids.add(uid);
  const raw = snap.data() as Record<string, unknown>;
  const cloudClean = sanitizeSavePayload({
    stats: {
      totalWins: Number(raw.totalWins) || 0,
      winStreak: Number(raw.winStreak) || 0,
      bestStreak: Number(raw.bestStreak) || 0,
      bestCombo: Number(raw.bestCombo) || 0,
      matchesPlayed: Number(raw.matchesPlayed) || 0,
      coins: typeof raw.coins === 'number' ? raw.coins : 0,
      unlocked: Array.isArray(raw.unlocked) ? (raw.unlocked as FighterId[]) : [...STARTER_UNLOCKED],
      packsOpened: Number(raw.packsOpened) || 0,
      fighterLevels: (raw.fighterLevels as Partial<Record<FighterId, number>>) ?? {},
      extraUnlocked: (raw.extraUnlocked as Partial<Record<FighterId, ExtraAbilityId[]>>) ?? {},
      equippedExtra: (raw.equippedExtra as Partial<Record<FighterId, ExtraAbilityId | null>>) ?? {},
      unlockedTitles: sanitizeTitles(raw.unlockedTitles),
      equippedTitle:
        typeof raw.equippedTitle === 'string' && VALID_TITLES.has(raw.equippedTitle)
          ? (raw.equippedTitle as TitleId)
          : null,
      tokens: sanitizeTokens(raw.tokens),
      redeemedCodes: sanitizeRedeemedCodes(raw.redeemedCodes),
    },
    selectedFighter: raw.selectedFighter as FighterId,
    selectedStage: raw.selectedStage as StageId,
  });

  const isSameBrowser = getLastSyncUid() === uid;
  const mergedStats = mergeStats(localPayload.stats, cloudClean, isSameBrowser);
  const mergedPayload: CloudSavePayload = {
    stats: mergedStats,
    selectedFighter: cloudClean.selectedFighter || localPayload.selectedFighter,
    selectedStage: cloudClean.selectedStage || localPayload.selectedStage,
  };

  setLastSyncUid(uid);
  const cloudFp = JSON.stringify(cloudClean);
  const mergedFp = buildSaveFingerprint(mergedPayload);

  // If local had additional unlocks/levels/progress that cloud didn't have yet, push the merged save up immediately
  if (mergedFp !== cloudFp) {
    await persistCloudSave(uid, mergedPayload);
  }

  return { payload: mergedPayload, fingerprint: mergedFp, createdNew: false };
}

export async function persistCloudSave(uid: string, payload: CloudSavePayload): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  const path = `userSaves/${uid}`;
  const ref = doc(db, 'userSaves', uid);
  const clean = sanitizeSavePayload(payload);

  try {
    if (existingSaveUids.has(uid)) {
      await updateDoc(ref, {
        ...clean,
        updatedAt: serverTimestamp(),
      });
    } else {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        existingSaveUids.add(uid);
        await updateDoc(ref, {
          ...clean,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          uid,
          ...clean,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        existingSaveUids.add(uid);
      }
    }
    setLastSyncUid(uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
