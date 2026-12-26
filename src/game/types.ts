export type ScreenState = 'TITLE' | 'SELECT' | 'PACKS' | 'CHARACTERS' | 'PLAYING' | 'PAUSED' | 'MATCH_END';

export type RoundPhase = 'INTRO' | 'FIGHT' | 'CUTIN' | 'DOMAIN_CLASH' | 'ROUND_END';

export type GameMode = '1P' | '2P' | 'TRAINING' | 'RAID';

export type RaidId =
  | 'taming_mahoraga'
  | 'arising_igris'
  | 'taming_kurama'
  | 'shibuya_incident'
  | 'final_valley'
  | 'rabbit_goddess'
  | 'destruction_of_konoha';

export type TitleId =
  | 'special_grade'
  | 'progenitor_of_chakra'
  | 'rogue_ninja'
  | 'divine_general'
  | 'god_of_amegakure';

export type TokenId = 'six_paths_seal';

export interface TokenConfig {
  id: TokenId;
  name: string;
  shortLabel: string;
  color: string;
  bg: string;
  border: string;
  sourceLabel: string;
}

export const TOKENS: Record<TokenId, TokenConfig> = {
  six_paths_seal: {
    id: 'six_paths_seal',
    name: 'Six Paths Seal Token',
    shortLabel: 'Six Paths Seal',
    color: '#fef08a',
    bg: 'rgba(113, 63, 18, 0.85)',
    border: '#facc15',
    sourceLabel: 'Clear "The Final Valley" 2-player raid (Naruto + Madara/Sasuke)',
  },
};

export interface TitleConfig {
  id: TitleId;
  label: string;
  color: string;
  bg: string;
  border: string;
  sourceLabel: string;
}

export const TITLES: Record<TitleId, TitleConfig> = {
  special_grade: {
    id: 'special_grade',
    label: 'SPECIAL GRADE',
    color: '#e9d5ff',
    bg: 'rgba(88, 28, 135, 0.88)',
    border: '#c084fc',
    sourceLabel: 'Clear "The Shibuya Incident" Raid with a JJK fighter',
  },
  progenitor_of_chakra: {
    id: 'progenitor_of_chakra',
    label: 'PROGENITOR OF CHAKRA',
    color: '#fee2e2',
    bg: 'rgba(76, 5, 25, 0.92)',
    border: '#f43f5e',
    sourceLabel: 'Clear "The Rabbit Goddess" 3-Phase Raid',
  },
  rogue_ninja: {
    id: 'rogue_ninja',
    label: 'ROGUE NINJA',
    color: '#fca5a5',
    bg: 'rgba(69, 10, 10, 0.92)',
    border: '#ef4444',
    sourceLabel: 'Redeem code "AKATSUKI"',
  },
  divine_general: {
    id: 'divine_general',
    label: 'DIVINE GENERAL',
    color: '#fef08a',
    bg: 'rgba(66, 32, 6, 0.92)',
    border: '#facc15',
    sourceLabel: 'Redeem code "MAHORAGA"',
  },
  god_of_amegakure: {
    id: 'god_of_amegakure',
    label: 'GOD OF AMEGAKURE',
    color: '#e9d5ff',
    bg: 'rgba(59, 7, 100, 0.94)',
    border: '#a855f7',
    sourceLabel: 'Clear "The Destruction of Konoha" 3-Phase Raid',
  },
};

export type ExtraAbilityId = 'summon_mahoraga' | 'summon_igris' | 'kurama_link_mode';

export interface ExtraAbilityConfig {
  id: ExtraAbilityId;
  name: string;
  shortLabel: string;
  description: string;
  sourceLabel: string;
  raidId: RaidId;
  kind: 'ability' | 'form';
  requiredLevel?: number;
  allowedFighters: FighterId[];
  cooldownFrames: number;
  durationFrames: number;
  color: string;
  brightColor: string;
}

export interface RaidConfig {
  id: RaidId;
  title: string;
  subtitle: string;
  stageId: StageId;
  phase1Title: string;
  phase2Title: string;
  phase3Title?: string;
  description: string;
  requiredFighter: FighterId | null;
  requiredSeries?: string;
  maxPlayers?: 2 | 3;
  requiresDuo?: 'naruto_uchiha';
  entryTokenId?: TokenId;
  entryTokenCost?: number;
  rewardTokenId?: TokenId;
  rewardTokenQty?: number;
  rewardId: ExtraAbilityId | null;
  unlockFighterId?: FighterId;
  unlockTitleId?: TitleId;
  rewardLabel: string;
  rewardBadge: string;
  accent: string;
  border: string;
  bgGradient: string;
}

export const EXTRA_ABILITIES: Record<ExtraAbilityId, ExtraAbilityConfig> = {
  summon_mahoraga: {
    id: 'summon_mahoraga',
    name: 'Summon Mahoraga',
    shortLabel: 'Mahoraga',
    description:
      'Calls forth the Eight-Handled Sword Divergent Sila Divine General. Actively uses Wheel Adaptation (heals & grants armor while breaking domain stun), Dharma Slash waves, Judgment Slams, and sword combos.',
    sourceLabel: 'Clear "Taming Mahoraga" Raid as Sukuna',
    raidId: 'taming_mahoraga',
    kind: 'ability',
    allowedFighters: ['sukuna'],
    cooldownFrames: 540,
    durationFrames: 480,
    color: '#f8fafc',
    brightColor: '#fde047',
  },
  summon_igris: {
    id: 'summon_igris',
    name: 'Summon Igris',
    shortLabel: 'Shadow Igris',
    description:
      'Arises Shadow Igris in dark purple/black shadow armor to fight beside you with Shadow Dash Slashes, Monarch Combo Cleaves, Shadow Crescent Waves, and Rising Uppercuts.',
    sourceLabel: 'Clear "Arising Igris" Raid as Sung Jin-Woo',
    raidId: 'arising_igris',
    kind: 'ability',
    allowedFighters: ['jinwoo'],
    cooldownFrames: 520,
    durationFrames: 480,
    color: '#4c1d95',
    brightColor: '#c084fc',
  },
  kurama_link_mode: {
    id: 'kurama_link_mode',
    name: 'Kurama Link Mode',
    shortLabel: 'KLM Form',
    description:
      'Unlocks a blazing 3rd Final Form (press G after Form 2 when Awaken is 100%). Turns Naruto into radiant golden-yellow chakra with black magatama cloak, fox-ear horns & 5 swaying tails (+35% speed, +45% damage). Replaces moveset with Chakra Claw Rush, Mini Tailed Beast Bomb, Planetary Rasengan, and Kurama Avatar Roar.',
    sourceLabel: 'Clear "Taming Kurama" Raid as Naruto (Equip at LV 15)',
    raidId: 'taming_kurama',
    kind: 'form',
    requiredLevel: 15,
    allowedFighters: ['naruto'],
    cooldownFrames: 0,
    durationFrames: 0,
    color: '#facc15',
    brightColor: '#fef08a',
  },
};

export const RAIDS: Record<RaidId, RaidConfig> = {
  taming_mahoraga: {
    id: 'taming_mahoraga',
    title: 'Taming Mahoraga',
    subtitle: 'Phase 1: Megumi · Phase 2: Divine General Mahoraga',
    stageId: 'crater',
    phase1Title: 'Megumi',
    phase2Title: 'Mahoraga',
    description:
      'Team up solo or with up to 2 friends! Defeat Megumi to trigger Phase 2 against the towering Eight-Handled Sword Divine General Mahoraga.',
    requiredFighter: 'sukuna',
    rewardId: 'summon_mahoraga',
    rewardLabel: 'Summon Mahoraga (Key 5)',
    rewardBadge: 'SUKUNA ONLY',
    accent: '#fbbf24',
    border: 'border-amber-400/75',
    bgGradient: 'from-[#231208] via-[#1b0f22] to-[#0f172a]',
  },
  arising_igris: {
    id: 'arising_igris',
    title: 'Arising Igris',
    subtitle: 'Phase 1: 3x Castle Knights · Phase 2: Blood-Red Commander Igris',
    stageId: 'mirror',
    phase1Title: 'Castle Knights',
    phase2Title: 'Commander Igris',
    description:
      'Cut down the Castle Knights guarding the throne hall, then face Blood-Red Commander Igris with blazing dash slashes and greatsword combos.',
    requiredFighter: 'jinwoo',
    rewardId: 'summon_igris',
    rewardLabel: 'Summon Igris (Key 5)',
    rewardBadge: 'JIN-WOO ONLY',
    accent: '#f43f5e',
    border: 'border-rose-500/75',
    bgGradient: 'from-[#250a15] via-[#150c24] to-[#0b1120]',
  },
  taming_kurama: {
    id: 'taming_kurama',
    title: 'Taming Kurama',
    subtitle: 'Phase 1: Dark Naruto · Phase 2: Kurama (The Nine-Tails)',
    stageId: 'bamboo',
    phase1Title: 'Dark Naruto',
    phase2Title: 'Kurama',
    description:
      'Overcome your inner shadow, Dark Naruto, then subdue the towering Nine-Tails fox Kurama unleashing claw swipes and explosive Tailed Beast Bombs.',
    requiredFighter: 'naruto',
    rewardId: 'kurama_link_mode',
    rewardLabel: 'Kurama Link Mode (LV 15 Form)',
    rewardBadge: 'NARUTO ONLY',
    accent: '#fb923c',
    border: 'border-orange-400/75',
    bgGradient: 'from-[#261106] via-[#1e0c18] to-[#0f172a]',
  },
  shibuya_incident: {
    id: 'shibuya_incident',
    title: 'The Shibuya Incident',
    subtitle: 'P1: Jogo & Hanami · P2: Mahito · P3: Kenjaku',
    stageId: 'shrine',
    phase1Title: 'Jogo & Hanami',
    phase2Title: 'Mahito',
    phase3Title: 'Kenjaku',
    description:
      'Any fighter can join the raid, but ONLY Jujutsu Kaisen fighters unlock Kenjaku & the "Special Grade" title! Defeat Jogo and Hanami, survive Mahito & his transfigured minions, then topple Kenjaku.',
    requiredFighter: null,
    requiredSeries: 'Jujutsu Kaisen',
    rewardId: null,
    unlockFighterId: 'kenjaku',
    unlockTitleId: 'special_grade',
    rewardLabel: 'Kenjaku + "Special Grade" Title',
    rewardBadge: 'JJK ONLY',
    accent: '#c084fc',
    border: 'border-purple-400/80',
    bgGradient: 'from-[#1f0729] via-[#130820] to-[#080d1c]',
  },
  final_valley: {
    id: 'final_valley',
    title: 'The Final Valley',
    subtitle: 'P1: Ten-Tails Madara · P2: Susanoo-Cloaked Kurama',
    stageId: 'crater',
    phase1Title: 'Ten-Tails Madara',
    phase2Title: 'Susanoo Kurama',
    description:
      'Strictly 2-Player Co-Op! Only starts when one player uses NARUTO and the other uses MADARA or SASUKE. Clear both phases to earn 1x Six Paths Seal Token for BOTH players!',
    requiredFighter: null,
    maxPlayers: 2,
    requiresDuo: 'naruto_uchiha',
    rewardId: null,
    rewardTokenId: 'six_paths_seal',
    rewardTokenQty: 1,
    rewardLabel: '1x Six Paths Seal Token',
    rewardBadge: 'NARUTO + UCHIHA DUO',
    accent: '#facc15',
    border: 'border-yellow-400/80',
    bgGradient: 'from-[#281b05] via-[#1c1026] to-[#090d1b]',
  },
  rabbit_goddess: {
    id: 'rabbit_goddess',
    title: 'The Rabbit Goddess',
    subtitle: 'P1: Black & White Zetsu · P2: Kaguya · P3: Rabbit Beast',
    stageId: 'mirror',
    phase1Title: 'Zetsu Swarm',
    phase2Title: 'Kaguya Otsutsuki',
    phase3Title: 'Rabbit Tailed Beast',
    description:
      'Requires the host to spend 1x Six Paths Seal Token to open the lobby (any fighter can join once unlocked!). Defeat Zetsu, Kaguya (Ice/Lava shifts), and the Unstable Rabbit Beast to unlock Kaguya & "Progenitor of Chakra"!',
    requiredFighter: null,
    maxPlayers: 3,
    entryTokenId: 'six_paths_seal',
    entryTokenCost: 1,
    rewardId: null,
    unlockFighterId: 'kaguya',
    unlockTitleId: 'progenitor_of_chakra',
    rewardLabel: 'Kaguya + "Progenitor of Chakra" Title',
    rewardBadge: '1× SEAL TOKEN',
    accent: '#f43f5e',
    border: 'border-rose-400/85',
    bgGradient: 'from-[#2c0618] via-[#1b0b2b] to-[#090814]',
  },
  destruction_of_konoha: {
    id: 'destruction_of_konoha',
    title: 'The Destruction of Konoha',
    subtitle: 'P1: Asura & Animal Path · P2: Deva Path Pain · P3: Emaciated Nagato',
    stageId: 'crater',
    phase1Title: 'Asura & Animal Path',
    phase2Title: 'Deva Path Pain',
    phase3Title: 'Emaciated Nagato',
    description:
      'Any fighter can join! Defeat the Asura Path missile barrage and Animal Path charging beasts together, survive Deva Path Pain’s Almighty Push & Universal Pull, then overcome Emaciated Nagato wielding all Six Paths at once!',
    requiredFighter: null,
    maxPlayers: 3,
    rewardId: null,
    unlockFighterId: 'pain',
    unlockTitleId: 'god_of_amegakure',
    rewardLabel: 'Pain (Deva Path) + "God of Amegakure" Title',
    rewardBadge: 'ANY FIGHTER · RAID ONLY',
    accent: '#a855f7',
    border: 'border-purple-400/85',
    bgGradient: 'from-[#230a2e] via-[#150c20] to-[#1a090d]',
  },
};

/**
 * Automatically derived map of every fighter unlocked via a Raid.
 * Raid-exclusive fighters can NEVER be pulled from packs—only earned by clearing their raid.
 */
export const RAID_EXCLUSIVE_FIGHTERS: Partial<Record<FighterId, RaidConfig>> = Object.values(
  RAIDS
).reduce<Partial<Record<FighterId, RaidConfig>>>((acc, raid) => {
  if (raid.unlockFighterId) acc[raid.unlockFighterId] = raid;
  return acc;
}, {});

export function getRaidForFighter(id: FighterId): RaidConfig | null {
  return RAID_EXCLUSIVE_FIGHTERS[id] ?? null;
}

export function isRaidExclusiveFighter(id: FighterId): boolean {
  return id in RAID_EXCLUSIVE_FIGHTERS;
}

export const MAX_FIGHTER_LEVEL = 15;
export const FORM1_UNLOCK_LEVEL = 5;
export const FORM2_UNLOCK_LEVEL = 10;

export function getForm1UnlockLevel(id: FighterId): number {
  return id === 'kenjaku' || id === 'kaguya' || id === 'pain' ? 8 : FORM1_UNLOCK_LEVEL;
}

export function getForm2UnlockLevel(id: FighterId): number {
  return id === 'kenjaku' || id === 'kaguya' || id === 'pain' ? 15 : FORM2_UNLOCK_LEVEL;
}

export function getLevelUpgradeCost(currentLevel: number): number {
  if (currentLevel >= MAX_FIGHTER_LEVEL) return 0;
  return Math.round(90 + (currentLevel - 1) * 55 + Math.max(0, currentLevel - 4) * 30);
}

export function getLevelHpMult(level: number): number {
  const clamped = Math.max(1, Math.min(MAX_FIGHTER_LEVEL, level));
  return 1 + (clamped - 1) * 0.04;
}

export function getLevelDmgMult(level: number): number {
  const clamped = Math.max(1, Math.min(MAX_FIGHTER_LEVEL, level));
  return 1 + (clamped - 1) * 0.035;
}

export const FIXED_PAYOUTS = {
  bot: {
    easy: { win: 50, loss: 15 },
    normal: { win: 100, loss: 25 },
    hard: { win: 180, loss: 40 },
  },
  online: {
    win: 150,
    loss: 60,
    draw: 90,
  },
  raid: {
    win: 500,
    loss: 150,
  },
} as const;

export type DummyBehavior = 'stand' | 'block' | 'hit' | 'domain' | 'ai';

export interface TrainingConfig {
  dummyInfiniteHp: boolean;
  playerInfiniteHp: boolean;
  infiniteAwaken: boolean;
  zeroCooldowns: boolean;
  dummyBehavior: DummyBehavior;
  domainIntervalSec: number;
}

export const DEFAULT_TRAINING_CONFIG: TrainingConfig = {
  dummyInfiniteHp: true,
  playerInfiniteHp: true,
  infiniteAwaken: true,
  zeroCooldowns: true,
  dummyBehavior: 'stand',
  domainIntervalSec: 6,
};

export type AIDifficulty = 'easy' | 'normal' | 'hard';

export type FighterId =
  | 'goku'
  | 'naruto'
  | 'luffy'
  | 'ichigo'
  | 'sasuke'
  | 'megumi'
  | 'yuta'
  | 'itachi'
  | 'sukuna'
  | 'gojo'
  | 'yuji'
  | 'zoro'
  | 'vegeta'
  | 'madara'
  | 'toji'
  | 'tanjiro'
  | 'levi'
  | 'saitama'
  | 'broly'
  | 'aizen'
  | 'mahoraga'
  | 'killua'
  | 'jinwoo'
  | 'rengoku'
  | 'escanor'
  | 'kenjaku'
  | 'kaguya'
  | 'pain';

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

export type PackTierId = 'standard' | 'gold' | 'mythic' | 'vault';

export type StageId = 'shrine' | 'bamboo' | 'bridge' | 'mirror' | 'wisteria' | 'crater';

export type SummonKind =
  | 'mahoraga'
  | 'rika'
  | 'susanoo_purple'
  | 'susanoo_red'
  | 'kurama'
  | 'igris'
  | 'ganesha'
  | 'vegeta_assist'
  | 'zoro_assist'
  | 'hollow_clone'
  | 'shrine_spirit';

export type DomainKind =
  | 'void'
  | 'shrine'
  | 'shadow_garden'
  | 'mutual_love'
  | 'benevolent_shrine'
  | 'monarch_domain'
  | 'tsukuyomi'
  | 'ui_arena'
  | 'gear5_sky'
  | 'baryon_realm'
  | 'soul_storm'
  | 'susanoo_eclipse'
  | 'womb_profusion'
  | 'self_embodiment';

export type FighterState =
  | 'idle'
  | 'walk'
  | 'jump'
  | 'dash'
  | 'backdash'
  | 'block'
  | 'm1_1'
  | 'm1_2'
  | 'm1_3'
  | 'm1_4'
  | 'heavy'
  | 'airAttack'
  | 'skill1'
  | 'skill2'
  | 'summonCast'
  | 'domainCast'
  | 'transform'
  | 'hitstun'
  | 'knockdown'
  | 'getup'
  | 'victory'
  | 'ko';

export const LOGICAL_WIDTH = 480;
export const LOGICAL_HEIGHT = 270;
export const GROUND_Y = 242;
export const STAGE_LEFT = 22;
export const STAGE_RIGHT = 458;
export const GRAVITY = 0.44;
export const ROUND_TIME = 99;
export const MAX_AWAKEN = 100;
export const WINS_NEEDED = 2;

export const STARTER_UNLOCKED: FighterId[] = ['goku', 'naruto', 'luffy', 'yuji', 'tanjiro'];
export const STARTING_COINS = 420;

export const RARITY_META: Record<
  Rarity,
  { label: string; color: string; glow: string; bg: string; dupCoins: number }
> = {
  common: {
    label: 'Common',
    color: '#d6d3d1',
    glow: 'rgba(214,211,209,0.45)',
    bg: '#292524',
    dupCoins: 45,
  },
  rare: {
    label: 'Rare',
    color: '#38bdf8',
    glow: 'rgba(56,189,248,0.65)',
    bg: '#0c2740',
    dupCoins: 75,
  },
  epic: {
    label: 'Epic',
    color: '#c084fc',
    glow: 'rgba(192,132,252,0.75)',
    bg: '#2c1244',
    dupCoins: 115,
  },
  legendary: {
    label: 'Legendary',
    color: '#fbbf24',
    glow: 'rgba(251,191,36,0.85)',
    bg: '#3f2205',
    dupCoins: 165,
  },
  mythic: {
    label: 'Mythic',
    color: '#fb7185',
    glow: 'rgba(244,63,94,0.9)',
    bg: '#3b0b2a',
    dupCoins: 240,
  },
};

export interface PackTierConfig {
  id: PackTierId;
  name: string;
  subtitle: string;
  cost: number;
  accent: string;
  secondary: string;
  guaranteeLabel: string;
  odds: Record<Rarity, number>;
}

export const PACK_TIERS: PackTierConfig[] = [
  {
    id: 'standard',
    name: 'All-Star Scroll',
    subtitle: '1 Random Anime Legend',
    cost: 100,
    accent: '#38bdf8',
    secondary: '#1e3a5f',
    guaranteeLabel: '60% R · 30% E · 7% L · 3% M',
    odds: { common: 0, rare: 60, epic: 30, legendary: 7, mythic: 3 },
  },
  {
    id: 'gold',
    name: 'Awakened Capsule',
    subtitle: 'Guaranteed Epic+',
    cost: 220,
    accent: '#fbbf24',
    secondary: '#78350f',
    guaranteeLabel: '65% E · 25% L · 10% M',
    odds: { common: 0, rare: 0, epic: 65, legendary: 25, mythic: 10 },
  },
  {
    id: 'mythic',
    name: 'Domain Expansion Box',
    subtitle: 'Boosted Legendary & Mythic',
    cost: 360,
    accent: '#c084fc',
    secondary: '#4c1d95',
    guaranteeLabel: '40% E · 42% L · 18% M',
    odds: { common: 0, rare: 0, epic: 40, legendary: 42, mythic: 18 },
  },
  {
    id: 'vault',
    name: 'Legend Vault',
    subtitle: 'Guaranteed Legendary or Mythic',
    cost: 480,
    accent: '#fb7185',
    secondary: '#881337',
    guaranteeLabel: '70% L · 30% M',
    odds: { common: 0, rare: 0, epic: 0, legendary: 70, mythic: 30 },
  },
];

export interface StageConfig {
  id: StageId;
  name: string;
  subtitle: string;
  imagePath: string;
  particleType: 'sakura' | 'rain' | 'embers';
  ambientTint: string;
  shadowColor: string;
}

export const TITLE_KEY_ART = '/src/assets/images/title_key_art_1797891212081.jpg';

export const DOMAIN_POSE_ART: Partial<Record<FighterId, string>> = {
  gojo: '/src/assets/images/gojo_domain_pose_1797895178227.jpg',
  sukuna: '/src/assets/images/sukuna_domain_pose_1797895177295.jpg',
  megumi: '/src/assets/images/megumi_domain_pose_1797896038926.jpg',
  yuta: '/src/assets/images/yuta_domain_pose_1797896038307.jpg',
  yuji: '/src/assets/images/yuji_domain_pose_1797897481677.jpg',
};

export const DOMAIN_EYES_ART: Partial<Record<FighterId, string>> = {
  gojo: '/src/assets/images/gojo_eyes_closeup_1797896037241.jpg',
  sukuna: '/src/assets/images/sukuna_eyes_closeup_1797896035709.jpg',
  megumi: '/src/assets/images/megumi_domain_pose_1797896038926.jpg',
  yuta: '/src/assets/images/yuta_domain_pose_1797896038307.jpg',
  yuji: '/src/assets/images/yuji_domain_pose_1797897481677.jpg',
};

export const DOMAIN_BACKDROP_ART: Partial<Record<DomainKind, string>> = {
  void: '/src/assets/images/gojo_void_backdrop_1797896038388.jpg',
  shrine: '/src/assets/images/sukuna_shrine_backdrop_1797896038925.jpg',
  shadow_garden: '/src/assets/images/megumi_domain_pose_1797896038926.jpg',
  mutual_love: '/src/assets/images/yuta_domain_pose_1797896038307.jpg',
  benevolent_shrine: '/src/assets/images/yuji_shrine_backdrop_1797897481392.jpg',
};

export const STAGES: StageConfig[] = [
  {
    id: 'shrine',
    name: 'Crimson Shrine',
    subtitle: 'Dusk Courtyard',
    imagePath: '/src/assets/images/stage_crimson_shrine_1797891211225.jpg',
    particleType: 'sakura',
    ambientTint: 'rgba(255, 110, 120, 0.08)',
    shadowColor: 'rgba(18, 8, 22, 0.48)',
  },
  {
    id: 'bamboo',
    name: 'Bamboo Storm',
    subtitle: 'Midnight Temple',
    imagePath: '/src/assets/images/stage_bamboo_storm_1797891211411.jpg',
    particleType: 'rain',
    ambientTint: 'rgba(80, 140, 210, 0.08)',
    shadowColor: 'rgba(8, 14, 24, 0.52)',
  },
  {
    id: 'bridge',
    name: 'Ember Bridge',
    subtitle: 'Cloud Fortress',
    imagePath: '/src/assets/images/stage_dawn_bridge_1797891211948.jpg',
    particleType: 'embers',
    ambientTint: 'rgba(255, 165, 65, 0.09)',
    shadowColor: 'rgba(28, 14, 8, 0.5)',
  },
  {
    id: 'mirror',
    name: 'Mirror Shrine',
    subtitle: 'Twilight Horizon',
    imagePath: '/src/assets/images/yuji_shrine_backdrop_1797897481392.jpg',
    particleType: 'sakura',
    ambientTint: 'rgba(251, 191, 36, 0.07)',
    shadowColor: 'rgba(14, 18, 28, 0.48)',
  },
  {
    id: 'wisteria',
    name: 'Wisteria Temple',
    subtitle: 'Moonlit Sanctuary',
    imagePath: '/src/assets/images/stage_wisteria_temple_1798017273209.jpg',
    particleType: 'sakura',
    ambientTint: 'rgba(192, 132, 252, 0.09)',
    shadowColor: 'rgba(16, 10, 28, 0.5)',
  },
  {
    id: 'crater',
    name: 'Shattered Crater',
    subtitle: 'Boss Horizon',
    imagePath: '/src/assets/images/stage_shattered_crater_1798017271794.jpg',
    particleType: 'embers',
    ambientTint: 'rgba(74, 222, 128, 0.07)',
    shadowColor: 'rgba(18, 16, 12, 0.5)',
  },
];

export interface FighterPalette {
  outline: string;
  skin: string;
  skinShadow: string;
  hair: string;
  hairHighlight: string;
  primary: string;
  primaryShadow: string;
  secondary: string;
  secondaryShadow: string;
  accent: string;
  accentBright: string;
  scarf: string;
  scarfShadow: string;
  weaponBlade: string;
  weaponEdge: string;
  eye: string;
}

export type FormPerk =
  | 'auto_dodge'
  | 'infinity_shield'
  | 'lifesteal'
  | 'toon_armor'
  | 'baryon_drain'
  | 'mugetsu_wave'
  | 'adapt_armor'
  | 'parry_master'
  | 'shadow_swap';

export interface FormConfig {
  level: 1 | 2;
  name: string;
  shortLabel: string;
  hairColor: string;
  hairHighlight: string;
  eyeColor: string;
  auraColor: string;
  auraBright: string;
  speedMult: number;
  damageMult: number;
  hpBonus?: number;
  healAmount?: number;
  cooldownMult?: number;
  buffTag?: string;
  perk?: FormPerk;
  showHalo?: boolean;
  showCloudScarf?: boolean;
  showRibcage?: boolean;
}

export interface AttackData {
  damage: number;
  chipDamage: number;
  startup: number;
  active: number;
  recovery: number;
  reachX: number;
  hitY: number;
  hitH: number;
  knockbackX: number;
  knockbackY: number;
  hitstun: number;
  blockstun: number;
  hitstop: number;
  awakenGain: number;
  isLauncher?: boolean;
  isHeavy?: boolean;
}

export interface SkillMeta {
  name: string;
  shortLabel: string;
  cooldownFrames: number;
  accent: string;
}

export interface FighterConfig {
  id: FighterId;
  name: string;
  series: string;
  title: string;
  rarity: Rarity;
  maxHp: number;
  walkSpeed: number;
  dashSpeed: number;
  jumpForce: number;
  hurtboxW: number;
  hurtboxH: number;
  stats: {
    power: number;
    speed: number;
    range: number;
  };
  palette: FighterPalette;
  form1: FormConfig;
  form2: FormConfig;
  skill1: SkillMeta;
  skill2: SkillMeta;
  summon: {
    kind: SummonKind;
    name: string;
    shortLabel: string;
    roleLabel?: 'SUMMON' | 'SPECIAL' | 'AVATAR' | 'TECHNIQUE' | 'ADAPT';
    behavior?: 'summon' | 'technique' | 'adapt';
    cooldownFrames: number;
    durationFrames: number;
    color: string;
    brightColor: string;
  };
  domain: {
    kind: DomainKind;
    name: string;
    shortLabel: string;
    roleLabel?: 'DOMAIN' | 'ULTIMATE' | 'GENJUTSU';
    isDomain?: boolean;
    cooldownFrames: number;
    durationFrames: number;
    skyTop: string;
    skyBottom: string;
    accent: string;
    bright: string;
  };
  moves: {
    m1_1: AttackData;
    m1_2: AttackData;
    m1_3: AttackData;
    m1_4: AttackData;
    heavy: AttackData;
    airAttack: AttackData;
    skill1: AttackData;
    skill2: AttackData;
  };
}

export interface RibbonNode {
  x: number;
  y: number;
}

export interface Afterimage {
  x: number;
  y: number;
  facing: 1 | -1;
  state: FighterState;
  stateFrame: number;
  color: string;
  alpha: number;
  formLevel: 0 | 1 | 2 | 3;
}

export interface FighterRuntime {
  slot: 0 | 1;
  config: FighterConfig;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  displayHp: number;
  maxHpCurrent: number;
  awaken: number; // 0 to 100
  formLevel: 0 | 1 | 2 | 3; // 0 Base, 1 Form 1, 2 Form 2, 3 Extra Final Form (e.g. KLM)
  baseConfig?: FighterConfig;
  mahoragaUnlocked?: boolean;
  isPlayingMahoraga?: boolean;
  dodgeCooldown: number;
  infinityShieldCooldown: number;
  adaptBuffFrames: number;
  domainStunnedFrames: number;
  domainSlowFrames: number;
  domainSilencedFrames: number;
  guardHp: number;
  guardBrokenFrames: number;
  groundStunFrames: number;
  counterFrames: number;
  counterColor: string;
  counterDmg: number;
  counterTitle: string;
  burnFrames: number;
  burnOwner: 0 | 1;
  delayedHitFrames: number;
  delayedHitDmg: number;
  delayedHitOwner: 0 | 1;
  delayedHitColor: string;
  statusText: string | null;
  statusTimer: number;
  statusColor: string;
  state: FighterState;
  stateFrame: number;
  stunFrames: number;
  jumpsLeft: number;
  attackHasHit: boolean;
  chainBuffered: 'm1_2' | 'm1_3' | 'm1_4' | 'heavy' | null;
  cdSkill1: number;
  cdSkill2: number;
  cdSummon: number;
  cdDomain: number;
  cdExtra: number;
  extraAbility: ExtraAbilityId | null;
  level: number;
  title?: TitleId | null;
  isKlmActive?: boolean;
  visualVariant?:
    | 'normal'
    | 'dark_shadow'
    | 'crimson_igris'
    | 'kurama_boss'
    | 'mahito_boss'
    | 'juubi_madara'
    | 'susanoo_kurama'
    | 'black_zetsu'
    | 'kaguya_boss'
    | 'rabbit_beast'
    | 'asura_path'
    | 'pain_deva'
    | 'nagato_six_paths';
  comboCount: number;
  comboDamage: number;
  comboTimer: number;
  maxComboMatch: number;
  damageDealtMatch: number;
  invulnFrames: number;
  flashFrames: number;
  wins: number;
  dashCooldown: number;
  perfectParryFrames: number;
  ribbon: RibbonNode[];
  afterimages: Afterimage[];
  lastTapDir: -1 | 0 | 1;
  lastTapTime: number;
  prevLeft: boolean;
  prevRight: boolean;
  prevJump: boolean;
  prevLight: boolean;
  prevHeavy: boolean;
  prevSkill1: boolean;
  prevSkill2: boolean;
  prevSummon: boolean;
  prevDomain: boolean;
  prevTransform: boolean;
  prevDash: boolean;
  prevExtra: boolean;
}

export interface RaidMinion {
  id: number;
  kind?:
    | 'knight'
    | 'jogo'
    | 'hanami'
    | 'mahito_minion'
    | 'cursed_spirit'
    | 'white_zetsu'
    | 'asura_path'
    | 'animal_path'
    | 'konoha_rhino'
    | 'konoha_hound';
  name?: string;
  isBoss?: boolean;
  x: number;
  y: number;
  vx: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  state: 'idle' | 'walk' | 'windup' | 'swing' | 'hitstun' | 'ko';
  stateFrame: number;
  flashFrames: number;
  attackCd: number;
  specialCd?: number;
}

export interface SummonRuntime {
  id: number;
  owner: 0 | 1;
  kind: SummonKind;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  color: string;
  brightColor: string;
  life: number;
  maxLife: number;
  attackCooldown: number;
  attackAnim: number;
  frame: number;
  isExtraSummon?: boolean;
  shadowTint?: boolean;
  specialCooldown?: number;
  specialStep?: number;
}

export interface DomainSlash {
  x: number;
  y: number;
  angle: number;
  len: number;
  color: string;
  bright: string;
  life: number;
  maxLife: number;
  width: number;
}

export interface DomainRuntime {
  owner: 0 | 1;
  kind: DomainKind;
  name: string;
  effectLabel: string;
  skyTop: string;
  skyBottom: string;
  accent: string;
  bright: string;
  timer: number;
  maxTimer: number;
  tickFrame: number;
  slashes: DomainSlash[];
}

export interface Projectile {
  id: number;
  owner: 0 | 1;
  fighterId: FighterId;
  kind:
    | 'beam'
    | 'orb'
    | 'shuriken'
    | 'fist'
    | 'getsuga'
    | 'slashWave'
    | 'arrow'
    | 'lightning'
    | 'crow'
    | 'bajrangFist'
    | 'meteor'
    | 'explosionDome'
    | 'blackFlames'
    | 'shadowPool'
    | 'blackFlash'
    | 'wheelJudgment'
    | 'flameWall'
    | 'waterDragon'
    | 'sunWheel'
    | 'thunderSpear'
    | 'odmSlashArc'
    | 'chainSpear'
    | 'seriousShockCone'
    | 'brolyOrbBurst'
    | 'kurohitsugi'
    | 'kyokaShatter'
    | 'dharmaSlash'
    | 'chidoriBolt'
    | 'rubberWhip'
    | 'baryonClaw'
    | 'sukunaDismantle'
    | 'kiVolley'
    | 'katanaRush'
    | 'dragonTwister'
    | 'playfulCloud'
    | 'fluxDragon'
    | 'consecFists'
    | 'adaptCharge'
    | 'yoyoArc'
    | 'lightningPalm'
    | 'daggerRecall'
    | 'flameRing'
    | 'flameDragon'
    | 'cruelSun'
    | 'rhittaCleave'
    | 'chakraClawRush'
    | 'miniBijuuBomb'
    | 'planetaryRasengan'
    | 'kuramaRoar'
    | 'igrisCrimsonSlash'
    | 'cursedSwarm'
    | 'centipedeTrap'
    | 'gravityCrush'
    | 'ganeshaStomp'
    | 'cursedBarrage'
    | 'maximumUzumaki'
    | 'miniUzumaki'
    | 'barrierShatter'
    | 'jogoFireBlast'
    | 'jogoMeteor'
    | 'hanamiRoots'
    | 'mahitoBladeDash'
    | 'mahitoBodyRepel'
    | 'juubiLightningBeam'
    | 'susanooPurpleSlash'
    | 'ashBone'
    | 'byakuganPulse'
    | 'hairNeedle'
    | 'vacuumFists'
    | 'iceWorldPrison'
    | 'lavaWorldEruption'
    | 'kaguyaGravityCrush'
    | 'godTreeRoots'
    | 'expansiveTso'
    | 'almightyPush'
    | 'universalPull'
    | 'multiHeadedDog'
    | 'chakraRodCombo'
    | 'asuraMissile'
    | 'pretaBarrier'
    | 'humanSoulRip'
    | 'superAlmightyPush'
    | 'chibakuTensei'
    | 'kingOfHellRevival'
    | 'asuraLaserCannon'
    | 'sixPathsCataclysm'
    | 'animalRhinoCharge';
  x: number;
  y: number;
  originX: number;
  originY: number;
  targetX?: number;
  targetY?: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  damage: number;
  chipDamage: number;
  knockbackX: number;
  knockbackY: number;
  hitstun: number;
  life: number;
  maxLife: number;
  color: string;
  brightColor: string;
  hasHit: boolean;
  impactDone?: boolean;
  multiHit?: boolean;
  pullTarget?: boolean;
  delayFrames?: number;
  guardBreak?: boolean;
  frame: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  kind: 'spark' | 'dust' | 'petal' | 'rain' | 'ember' | 'ring' | 'slashLine' | 'voidDot';
  angle?: number;
}

export interface CalloutBanner {
  text: string;
  subtext?: string;
  tone: 'crimson' | 'gold' | 'ice' | 'purple' | 'neutral';
  id: number;
  ttl: number;
}

export interface CutInBanner {
  slot: 0 | 1;
  fighterId: FighterId;
  fighterName: string;
  headline: string;
  kicker: string;
  accent: string;
  timer: number;
  maxTimer: number;
  isDomain?: boolean;
  domainKind?: DomainKind;
}

export interface AbilityHudState {
  key: string;
  name: string;
  shortLabel: string;
  roleLabel?: string;
  cd: number;
  maxCd: number;
  ready: boolean;
  accent: string;
  active?: boolean;
  awakened?: boolean;
}

export type CloneVariant =
  | 'shadow'
  | 'limbo'
  | 'mirage'
  | 'crow'
  | 'monarch'
  | 'speed'
  | 'haki'
  | 'cursed';

export type ClonePhase = 'charge' | 'punch' | 'grab_throw' | 'launch' | 'poof';

export interface CloneActor {
  id: number;
  owner: 0 | 1;
  target: 0 | 1;
  fighterId: FighterId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  state: FighterState;
  stateFrame: number;
  formLevel: 0 | 1 | 2 | 3;
  variant: CloneVariant;
  role: 'charger' | 'puncher' | 'thrower' | 'launcher';
  phase: ClonePhase;
  color: string;
  bright: string;
  alpha: number;
  life: number;
  maxLife: number;
  delayFrames: number;
  hitsLeft: number;
  hitCooldown: number;
  damage: number;
  slamDamage: number;
  stunFrames: number;
  hasThrown: boolean;
  poofTimer: number;
  throwDir: 1 | -1;
  spawnLabel?: string;
}

export type SequenceArchetype =
  | 'rush_beatdown'
  | 'clone_assault'
  | 'blink_behind_upper'
  | 'swap_strike'
  | 'pull_punch'
  | 'chain_yank'
  | 'freeze_shout'
  | 'shadow_dive'
  | 'floor_shatter'
  | 'flank_clones'
  | 'meteor_slam'
  | 'cross_slash'
  | 'grapple_slam'
  | 'whirlwind_pull'
  | 'counter_stance'
  | 'time_stop_slashes'
  | 'bounce_pinball'
  | 'push_repulse'
  | 'hollow_nuke'
  | 'heal_burst'
  | 'gatling_barrage'
  | 'gravity_crush'
  | 'dash_grab_drag'
  | 'black_flash_timing'
  | 'amaterasu_burn'
  | 'teleport_chain_strikes'
  | 'shadow_pack'
  | 'weapon_throw_recall'
  | 'giant_mode_stomp';

export type ComboStyle =
  | 'saiyan_meteor'
  | 'ui_silver'
  | 'uzumaki_barrage'
  | 'haki_gatling'
  | 'bankai_cross'
  | 'chidori_flash'
  | 'ten_shadows'
  | 'pure_love'
  | 'crow_eclipse'
  | 'malevolent_cleave'
  | 'limitless_beatdown'
  | 'black_flash_barrage'
  | 'ashura_blitz'
  | 'prince_pummel'
  | 'warlord_meteor'
  | 'zero_ce_assault'
  | 'sun_halo_rush'
  | 'ackerman_tempest'
  | 'serious_combo'
  | 'broly_lariat'
  | 'kyoka_execution'
  | 'dharma_rampage'
  | 'godspeed_blitz'
  | 'shadow_monarch'
  | 'blazing_ninth'
  | 'noon_judgment';

export interface AwakenedMoveSpec {
  name: string;
  shortLabel: string;
  roleLabel: string;
  cooldownFrames: number;
  accent: string;
  bright: string;
  archetype: SequenceArchetype;
  /** Optional bespoke choreography style for rush_beatdown ultimate punch combos */
  comboStyle?: ComboStyle;
  /** Optional clone styling & count for clone_assault moves */
  cloneVariant?: CloneVariant;
  cloneCount?: number;
  /** Hit damage for single-hit/utility moves, or per-hit base for flurries */
  hitDamage: number;
  /** Optional finisher damage for rush_beatdown / clone throws / multi-hit slams */
  slamDamage?: number;
  /** Optional heal amount for heal_burst moves */
  healAmount?: number;
  flurry1Hits?: number;
  flurry2Hits?: number;
  /** Ground stun applied on finisher hit (in frames, 60f = 1s) */
  stunFrames?: number;
  chipDamage: number;
  guardDrain?: number;
  description: string;
  detail: string;
}

export type UltimateStyle =
  | 'spirit_orb'
  | 'giant_fist'
  | 'double_fist'
  | 'fist_nova'
  | 'clone_storm_ult'
  | 'mega_wave'
  | 'twin_wave'
  | 'explosion_dome'
  | 'dome_and_orb'
  | 'dome_and_beam'
  | 'meteor_rain'
  | 'thunder_volley'
  | 'dharma_judgment'
  | 'dharma_overdrive'
  | 'kirin_dragon'
  | 'black_flame_pillar'
  | 'time_slash_ult'
  | 'shadow_pool_ult'
  | 'beam_cannon'
  | 'kurohitsugi_ult'
  | 'tsukuyomi_wave'
  | 'tsukuyomi_clones'
  | 'tsukuyomi_meteor'
  | 'dragon_twister_ult'
  | 'solar_halo_ult'
  | 'cruel_sun_ult'
  | 'narukami_storm'
  | 'domain_overdrive';

export interface AwakenedUltimateSpec {
  name: string;
  shortLabel: string;
  roleLabel: 'DOMAIN' | 'ULTIMATE' | 'GENJUTSU';
  isDomain?: boolean;
  kind?: DomainKind;
  cooldownFrames: number;
  durationFrames?: number;
  skyTop?: string;
  skyBottom?: string;
  accent: string;
  bright: string;
  effectLabel?: string;
  ultStyle: UltimateStyle;
  damage: number;
  chipDamage: number;
  stunFrames?: number;
  healAmount?: number;
  cloneCount?: number;
  cloneVariant?: CloneVariant;
  description: string;
  detail: string;
}

export interface ActiveSequence {
  id: number;
  attacker: 0 | 1;
  target: 0 | 1;
  archetype: SequenceArchetype;
  comboStyle?: ComboStyle;
  phase: 'dash' | 'pull' | 'flurry1' | 'teleport' | 'flurry2' | 'slam' | 'recover';
  timer: number;
  phaseFrame: number;
  hitIndex: number;
  flurry1Hits: number;
  flurry2Hits: number;
  hitDamage: number;
  slamDamage: number;
  chipDamage: number;
  guardDrain: number;
  stunOnEnd: number;
  facing: 1 | -1;
  color: string;
  bright: string;
  title: string;
  anchorX: number;
  anchorY: number;
  startX: number;
  tetherTargetX?: number;
  tetherTargetY?: number;
  hasHit: boolean;
  /** Whether to snap both fighters to the center of the arena on hit */
  centerArena?: boolean;
  /** Optional label shown at slam */
  slamCallout?: string;
}

export interface DomainClashHud {
  phase: 'INTRO' | 'MASH' | 'RESOLVE';
  introBeat:
    | 'BLACKOUT'
    | 'P1_EYES'
    | 'P1_POSE'
    | 'P2_EYES'
    | 'P2_POSE'
    | 'MONTAGE'
    | 'DROP'
    | 'COUNTDOWN';
  montageSide: 0 | 1;
  introElapsedSec: number;
  frame: number;
  p1Id: FighterId;
  p1Name: string;
  p1Domain: string;
  p1DomainKind: DomainKind;
  p1Accent: string;
  p1Bright: string;
  p1Clicks: number;
  p2Id: FighterId;
  p2Name: string;
  p2Domain: string;
  p2DomainKind: DomainKind;
  p2Accent: string;
  p2Bright: string;
  p2Clicks: number;
  meter: number; // 0 (P2 wins) to 100 (P1 wins), starts at 50
  countdownLabel: string;
  remainingSec: number;
  winner: 0 | 1 | null;
}

export interface BeamClashHud {
  phase: 'CLASH' | 'RESOLVE';
  p1Id: FighterId;
  p1Name: string;
  p1BeamName: string;
  p1Color: string;
  p1Bright: string;
  p1Taps: number;
  p2Id: FighterId;
  p2Name: string;
  p2BeamName: string;
  p2Color: string;
  p2Bright: string;
  p2Taps: number;
  meter: number; // 0 (P2 wins) to 100 (P1 wins), starts at 50; >=75 P1 wins, <=25 P2 wins
  remainingSec: number;
  collisionX: number;
  collisionY: number;
  winner: 0 | 1 | null;
}

export interface HudSnapshot {
  p1: {
    id: FighterId;
    name: string;
    series: string;
    formLevel: 0 | 1 | 2 | 3;
    formName: string;
    formBuffLabel: string;
    hp: number;
    displayHp: number;
    maxHp: number;
    awaken: number;
    wins: number;
    combo: number;
    comboDamage: number;
    guardPct: number;
    statusBadges: Array<{ label: string; color: string; bg: string }>;
    accent: string;
    nextFormReady: boolean;
    nextFormName: string;
    level?: number;
    title?: TitleId | null;
    formLockedLevel?: number | null;
    isMahoragaSwapReady?: boolean;
    isPlayingMahoraga?: boolean;
    isKlmActive?: boolean;
    hasExtraForm?: boolean;
    abilities: AbilityHudState[];
    extra?: AbilityHudState | null;
  };
  p2: {
    id: FighterId;
    name: string;
    series: string;
    formLevel: 0 | 1 | 2 | 3;
    formName: string;
    formBuffLabel: string;
    hp: number;
    displayHp: number;
    maxHp: number;
    awaken: number;
    wins: number;
    combo: number;
    comboDamage: number;
    guardPct: number;
    level?: number;
    title?: TitleId | null;
    visualVariant?:
      | 'normal'
      | 'dark_shadow'
      | 'crimson_igris'
      | 'kurama_boss'
      | 'mahito_boss'
      | 'juubi_madara'
      | 'susanoo_kurama'
      | 'black_zetsu'
      | 'kaguya_boss'
      | 'rabbit_beast'
      | 'asura_path'
      | 'pain_deva'
      | 'nagato_six_paths';
    statusBadges: Array<{ label: string; color: string; bg: string }>;
    accent: string;
  };
  timer: number;
  roundNumber: number;
  phase: RoundPhase;
  activeDomain: { name: string; effectLabel: string; accent: string; remainingSec: number; ownerName: string } | null;
  activeSummons: { name: string; owner: 0 | 1; color: string; pct: number }[];
  callout: CalloutBanner | null;
  cutIn: CutInBanner | null;
  domainClash: DomainClashHud | null;
  beamClash?: BeamClashHud | null;
  matchWinner: 0 | 1 | 'draw' | null;
  isTraining?: boolean;
  dummyBehavior?: DummyBehavior;
  raid?: {
    raidId: RaidId;
    phase: 1 | 2 | 3;
    bossName: string;
    partySize: number;
    allies: Array<{
      slot: 1 | 2;
      name: string;
      fighterId: FighterId;
      hp: number;
      maxHp: number;
      ko: boolean;
    }>;
  } | null;
  matchStats: {
    winnerName: string;
    p1MaxCombo: number;
    p2MaxCombo: number;
    p1Damage: number;
    p2Damage: number;
    roundsPlayed: number;
    perfectWin: boolean;
    coinsEarned: number;
    isRaid?: boolean;
    raidId?: RaidId;
    raidCleared?: boolean;
    usedSukuna?: boolean;
    usedFighterId?: FighterId;
    unlockedReward?: ExtraAbilityId | null;
    unlockedFighterId?: FighterId | null;
    unlockedTitleId?: TitleId | null;
    rewardTokenId?: TokenId | null;
    rewardTokenQty?: number;
  } | null;
}

export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  block: boolean;
  light: boolean;
  heavy: boolean;
  skill1: boolean;
  skill2: boolean;
  summon: boolean;
  domain: boolean;
  transform: boolean;
  dash: boolean;
  extra: boolean;
}

export interface PersistentStats {
  totalWins: number;
  winStreak: number;
  bestStreak: number;
  bestCombo: number;
  matchesPlayed: number;
  coins: number;
  unlocked: FighterId[];
  packsOpened: number;
  fighterLevels: Partial<Record<FighterId, number>>;
  extraUnlocked: Partial<Record<FighterId, ExtraAbilityId[]>>;
  equippedExtra: Partial<Record<FighterId, ExtraAbilityId | null>>;
  unlockedTitles?: TitleId[];
  equippedTitle?: TitleId | null;
  tokens?: Partial<Record<TokenId, number>>;
  redeemedCodes?: string[];
}

export function createEmptyInput(): InputState {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    block: false,
    light: false,
    heavy: false,
    skill1: false,
    skill2: false,
    summon: false,
    domain: false,
    transform: false,
    dash: false,
    extra: false,
  };
}
