import {
  AbilityHudState,
  ActiveSequence,
  AIDifficulty,
  AttackData,
  AwakenedMoveSpec,
  AwakenedUltimateSpec,
  BeamClashHud,
  CalloutBanner,
  CloneActor,
  CloneVariant,
  ComboStyle,
  createEmptyInput,
  CutInBanner,
  DEFAULT_TRAINING_CONFIG,
  DOMAIN_BACKDROP_ART,
  DomainClashHud,
  DomainKind,
  DomainRuntime,
  EXTRA_ABILITIES,
  ExtraAbilityId,
  FighterConfig,
  FighterId,
  FighterRuntime,
  FighterState,
  FIXED_PAYOUTS,
  GameMode,
  getForm1UnlockLevel,
  getForm2UnlockLevel,
  getLevelDmgMult,
  getLevelHpMult,
  GRAVITY,
  GROUND_Y,
  HudSnapshot,
  InputState,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAX_AWAKEN,
  Particle,
  Projectile,
  RaidId,
  RaidMinion,
  RAIDS,
  ROUND_TIME,
  RoundPhase,
  STAGE_LEFT,
  STAGE_RIGHT,
  StageConfig,
  STAGES,
  SummonRuntime,
  TitleId,
  TITLES,
  TrainingConfig,
  WINS_NEEDED,
} from './types';
import { getFighterConfig, MAHORAGA_CONFIG } from './fighters';
import { getAwakenedKit } from './awakenedMoves';
import { getAwakenedUltimate } from './awakenedUltimates';
import {
  drawCastleKnight,
  drawCloneActor,
  drawDomainBackground,
  drawFighter,
  drawShibuyaEntity,
  drawSummon,
} from './spriteRenderer';
import { drawCustomProjectile } from './customVfxRenderer';
import { FighterAI } from './ai';
import type { NetFighterSnapshot, NetMatchSnapshot } from '../online/netTypes';
import { sound } from './sound';

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function makeFighter(slot: 0 | 1, config: FighterConfig): FighterRuntime {
  const x = slot === 0 ? 156 : 324;
  const facing: 1 | -1 = slot === 0 ? 1 : -1;
  const ribbon = Array.from({ length: 5 }, (_, i) => ({ x: x - facing * i * 5, y: GROUND_Y - 38 }));
  return {
    slot,
    config,
    x,
    y: GROUND_Y,
    vx: 0,
    vy: 0,
    facing,
    hp: config.maxHp,
    displayHp: config.maxHp,
    maxHpCurrent: config.maxHp,
    awaken: 25, // start partially charged so players transform quickly!
    formLevel: 0,
    baseConfig: config,
    mahoragaUnlocked: false,
    isPlayingMahoraga: false,
    dodgeCooldown: 0,
    infinityShieldCooldown: 0,
    adaptBuffFrames: 0,
    domainStunnedFrames: 0,
    domainSlowFrames: 0,
    domainSilencedFrames: 0,
    guardHp: 100,
    guardBrokenFrames: 0,
    groundStunFrames: 0,
    counterFrames: 0,
    counterColor: '#38bdf8',
    counterDmg: 0,
    counterTitle: 'COUNTER',
    burnFrames: 0,
    burnOwner: 0,
    delayedHitFrames: 0,
    delayedHitDmg: 0,
    delayedHitOwner: 0,
    delayedHitColor: '#e11d48',
    statusText: null,
    statusTimer: 0,
    statusColor: '#ffffff',
    state: 'idle',
    stateFrame: 0,
    stunFrames: 0,
    jumpsLeft: 2,
    attackHasHit: false,
    chainBuffered: null,
    cdSkill1: 0,
    cdSkill2: 0,
    cdSummon: 0,
    cdDomain: 0,
    cdExtra: 0,
    extraAbility: null,
    level: 1,
    comboCount: 0,
    comboDamage: 0,
    comboTimer: 0,
    maxComboMatch: 0,
    damageDealtMatch: 0,
    invulnFrames: 0,
    flashFrames: 0,
    wins: 0,
    dashCooldown: 0,
    perfectParryFrames: 0,
    ribbon,
    afterimages: [],
    lastTapDir: 0,
    lastTapTime: 0,
    prevLeft: false,
    prevRight: false,
    prevJump: false,
    prevLight: false,
    prevHeavy: false,
    prevSkill1: false,
    prevSkill2: false,
    prevSummon: false,
    prevDomain: false,
    prevTransform: false,
    prevDash: false,
    prevExtra: false,
  };
}

export class FightingGameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onMatchEnd: (winner: 0 | 1 | 'draw', stats: NonNullable<HudSnapshot['matchStats']>) => void;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private readonly fixedStep = 1000 / 60;

  private mode: GameMode = '1P';
  private trainingConfig: TrainingConfig = { ...DEFAULT_TRAINING_CONFIG };
  private trainingDomainTimer = 180;
  private trainingHitPauseTimer = 0;
  private trainingP1RegenDelay = 0;
  private trainingP2RegenDelay = 0;
  private ai: FighterAI = new FighterAI('normal');
  private stage: StageConfig = STAGES[0];
  private stageImages: Map<string, HTMLImageElement> = new Map();
  private domainImages: Map<DomainKind, HTMLImageElement> = new Map();

  private fighters: [FighterRuntime, FighterRuntime];
  private summons: SummonRuntime[] = [];
  private projectiles: Projectile[] = [];
  private particles: Particle[] = [];
  private damagePopups: Array<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    text: string;
    color: string;
    life: number;
    maxLife: number;
    big: boolean;
  }> = [];
  private clones: CloneActor[] = [];
  private activeDomain: DomainRuntime | null = null;
  private activeSequence: ActiveSequence | null = null;
  private timeSlashLines: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    color: string;
    bright: string;
    life: number;
    maxLife: number;
  }> = [];
  private swapCooldowns: [number, number] = [0, 0];
  private nextId = 1;

  private p1Input: InputState = createEmptyInput();
  private p2Input: InputState = createEmptyInput();
  private lastP2Input: InputState = createEmptyInput();
  private p1TouchInput: InputState = createEmptyInput();
  private p1MouseInput: InputState = createEmptyInput();

  private paused = false;
  private running = false;
  private roundNumber = 1;
  private phase: RoundPhase = 'INTRO';
  private phaseTimer = 0;
  private roundTimerFrames = ROUND_TIME * 60;
  private hitstopFrames = 0;
  private slowMoFrames = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private screenFlashAlpha = 0;
  private screenFlashColor = '#ffffff';
  private globalFrame = 0;

  private callout: CalloutBanner | null = null;
  private calloutId = 1;
  private cutIn: CutInBanner | null = null;
  private cutInCallback: (() => void) | null = null;
  private cutInOwnerIsDomain = false;
  private pendingAiClashFrames = 0;
  private domainClash: {
    phase: 'INTRO' | 'MASH' | 'RESOLVE';
    frame: number;
    elapsedSec: number;
    lastBeat: DomainClashHud['introBeat'];
    mashFramesLeft: number;
    meter: number;
    p1Clicks: number;
    p2Clicks: number;
    aiTapCooldown: number;
    winner: 0 | 1 | null;
  } | null = null;
  private beamClash: {
    phase: 'CLASH' | 'RESOLVE';
    timer: number;
    resolveTimer: number;
    p1BeamName: string;
    p2BeamName: string;
    p1Color: string;
    p1Bright: string;
    p2Color: string;
    p2Bright: string;
    meter: number;
    p1Taps: number;
    p2Taps: number;
    collisionX: number;
    collisionY: number;
    winner: 0 | 1 | null;
    aiTapTimer: number;
  } | null = null;
  private dimensionMode: 'none' | 'ice' | 'lava' | 'tsukuyomi' = 'none';
  private dimensionTimer = 0;
  private matchWinner: 0 | 1 | 'draw' | null = null;
  private matchEndEmitted = false;
  private lastHudPush = 0;
  private camX = LOGICAL_WIDTH / 2;
  private netRole: 'local' | 'host' | 'guest' = 'local';
  private guestViewSlot: 0 | 1 | 2 = 0;
  private netMatchId = '';
  private onNetSnapshot: ((snap: NetMatchSnapshot) => void) | null = null;
  private lastNetEmit = 0;
  private p1Level = 1;
  private p2Level = 1;
  private p1ExtraAbility: ExtraAbilityId | null = null;
  private p2ExtraAbility: ExtraAbilityId | null = null;
  private p1Title: TitleId | null = null;
  private p2Title: TitleId | null = null;
  private raidId: RaidId = 'taming_mahoraga';
  private raidPhase: 1 | 2 | 3 = 1;
  private raidBossSpecialTimer = 180;
  private raidMinions: RaidMinion[] = [];
  private raidAllies: Array<{
    slot: 1 | 2;
    name: string;
    fighter: FighterRuntime;
    input: InputState;
    level: number;
    extraAbility: ExtraAbilityId | null;
  }> = [];
  private raidAllySnapViews: Array<{
    slot: 1 | 2;
    name: string;
    fighter: FighterRuntime;
  }> = [];

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onMatchEnd: (winner: 0 | 1 | 'draw', stats: NonNullable<HudSnapshot['matchStats']>) => void
  ) {
    this.canvas = canvas;
    this.canvas.width = LOGICAL_WIDTH;
    this.canvas.height = LOGICAL_HEIGHT;
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('Could not initialize 2D context');
    this.ctx = context;
    this.ctx.imageSmoothingEnabled = false;

    this.onHudUpdate = onHudUpdate;
    this.onMatchEnd = onMatchEnd;

    this.fighters = [
      makeFighter(0, getFighterConfig('goku')),
      makeFighter(1, getFighterConfig('gojo')),
    ];

    this.preloadStages();
    this.seedAmbientParticles();
  }

  private preloadStages() {
    for (const st of STAGES) {
      const img = new Image();
      img.src = st.imagePath;
      this.stageImages.set(st.id, img);
    }
    for (const [kind, src] of Object.entries(DOMAIN_BACKDROP_ART)) {
      if (!src) continue;
      const img = new Image();
      img.src = src;
      this.domainImages.set(kind as DomainKind, img);
    }
  }

  public startMatch(
    p1Id: FighterId,
    p2Id: FighterId,
    stageId: StageConfig['id'],
    mode: GameMode,
    difficulty: AIDifficulty,
    options?: {
      p1Level?: number;
      p2Level?: number;
      p1ExtraAbility?: ExtraAbilityId | null;
      p2ExtraAbility?: ExtraAbilityId | null;
      p1Title?: TitleId | null;
      p2Title?: TitleId | null;
    }
  ) {
    this.mode = mode;
    this.ai.setDifficulty(difficulty);
    this.stage = STAGES.find((s) => s.id === stageId) ?? STAGES[0];
    this.p1Level = Math.max(1, options?.p1Level ?? 1);
    this.p2Level = Math.max(1, options?.p2Level ?? 1);
    this.p1ExtraAbility = options?.p1ExtraAbility ?? null;
    this.p2ExtraAbility = options?.p2ExtraAbility ?? null;
    this.p1Title = options?.p1Title ?? null;
    this.p2Title = options?.p2Title ?? null;
    this.raidAllies = [];
    this.raidAllySnapViews = [];
    this.raidMinions = [];
    this.raidPhase = 1;

    this.fighters = [
      makeFighter(0, getFighterConfig(p1Id)),
      makeFighter(1, getFighterConfig(p2Id)),
    ];
    this.fighters[0].level = this.p1Level;
    this.fighters[1].level = this.p2Level;
    this.fighters[0].title = this.p1Title;
    this.fighters[1].title = this.p2Title;
    this.fighters[0].extraAbility = this.isExtraAllowed(p1Id, this.p1ExtraAbility) ? this.p1ExtraAbility : null;
    this.fighters[1].extraAbility = this.isExtraAllowed(p2Id, this.p2ExtraAbility) ? this.p2ExtraAbility : null;
    this.fighters[0].isKlmActive = false;
    this.fighters[1].isKlmActive = false;

    this.roundNumber = 1;
    this.matchWinner = null;
    this.matchEndEmitted = false;
    this.paused = false;
    this.activeDomain = null;
    this.summons = [];
    this.clones = [];
    this.projectiles = [];
    this.particles = [];
    this.damagePopups = [];
    this.cutIn = null;
    this.cutInCallback = null;
    this.cutInOwnerIsDomain = false;
    this.pendingAiClashFrames = 0;
    this.domainClash = null;
    this.beamClash = null;
    this.dimensionMode = 'none';
    this.dimensionTimer = 0;
    this.swapCooldowns = [0, 0];
    sound.stopDomainClashMusic();
    this.seedAmbientParticles();
    this.beginRound();

    if (!this.running) {
      this.running = true;
      this.lastTimestamp = performance.now();
      this.loop(this.lastTimestamp);
    }
  }

  public startRaid(
    raidId: RaidId,
    stageId: StageConfig['id'],
    hostFighterId: FighterId,
    hostLevel: number,
    hostExtra: ExtraAbilityId | null,
    allies: Array<{
      slot: 1 | 2;
      name: string;
      fighterId: FighterId;
      level: number;
      extraAbility: ExtraAbilityId | null;
    }>,
    hostTitle: TitleId | null = null
  ) {
    this.mode = 'RAID';
    this.raidId = raidId;
    this.raidPhase = 1;
    this.raidBossSpecialTimer = 200;
    this.ai.setDifficulty('hard');
    this.stage = STAGES.find((s) => s.id === stageId) ?? STAGES[5];
    this.p1Level = Math.max(1, hostLevel);
    this.p2Level = 6;
    this.p1ExtraAbility = hostExtra;
    this.p2ExtraAbility = null;
    this.p1Title = hostTitle;
    this.p2Title = null;

    const partySize = 1 + allies.length;
    const hostF = makeFighter(0, getFighterConfig(hostFighterId));
    hostF.level = this.p1Level;
    hostF.title = hostTitle;
    hostF.extraAbility = this.isExtraAllowed(hostFighterId, hostExtra) ? hostExtra : null;
    hostF.isKlmActive = false;

    let bossF: FighterRuntime;
    this.raidMinions = [];
    if (raidId === 'arising_igris') {
      // Phase 1: 3 Castle Knights fight while Commander Igris waits off-stage
      bossF = makeFighter(1, getFighterConfig('jinwoo'));
      bossF.level = 8;
      bossF.visualVariant = 'crimson_igris';
      bossF.maxHpCurrent = 3200 + (partySize - 1) * 1300;
      bossF.hp = bossF.maxHpCurrent;
      bossF.displayHp = bossF.maxHpCurrent;
      bossF.x = 640;
      bossF.invulnFrames = 99999;
      const knightHp = 420 + (partySize - 1) * 180;
      this.raidMinions = [0, 1, 2].map((i) => ({
        id: this.nextId++,
        x: 290 + i * 54,
        y: GROUND_Y,
        vx: 0,
        facing: -1,
        hp: knightHp,
        maxHp: knightHp,
        state: 'idle',
        stateFrame: i * 10,
        flashFrames: 0,
        attackCd: 40 + i * 24,
      }));
    } else if (raidId === 'taming_kurama') {
      // Phase 1: Dark Naruto (shadow Naruto using Naruto's exact sprite & moveset)
      bossF = makeFighter(1, getFighterConfig('naruto'));
      bossF.level = 6;
      bossF.visualVariant = 'dark_shadow';
      bossF.maxHpCurrent = 2100 + (partySize - 1) * 850;
      bossF.hp = bossF.maxHpCurrent;
      bossF.displayHp = bossF.maxHpCurrent;
    } else if (raidId === 'shibuya_incident') {
      // Phase 1: Spawn BOTH Jogo & Hanami simultaneously; Kenjaku waits off-stage for Phase 3!
      bossF = makeFighter(1, getFighterConfig('kenjaku'));
      bossF.level = 10;
      bossF.maxHpCurrent = 3600 + (partySize - 1) * 1500;
      bossF.hp = bossF.maxHpCurrent;
      bossF.displayHp = bossF.maxHpCurrent;
      bossF.x = 640;
      bossF.invulnFrames = 99999;
      const jogoHp = 1650 + (partySize - 1) * 700;
      const hanamiHp = 1750 + (partySize - 1) * 750;
      this.raidMinions = [
        {
          id: this.nextId++,
          kind: 'jogo',
          name: 'JOGO',
          isBoss: true,
          x: 292,
          y: GROUND_Y,
          vx: 0,
          facing: -1,
          hp: jogoHp,
          maxHp: jogoHp,
          state: 'idle',
          stateFrame: 0,
          flashFrames: 0,
          attackCd: 48,
          specialCd: 72,
        },
        {
          id: this.nextId++,
          kind: 'hanami',
          name: 'HANAMI',
          isBoss: true,
          x: 382,
          y: GROUND_Y,
          vx: 0,
          facing: -1,
          hp: hanamiHp,
          maxHp: hanamiHp,
          state: 'idle',
          stateFrame: 12,
          flashFrames: 0,
          attackCd: 66,
          specialCd: 95,
        },
      ];
    } else if (raidId === 'final_valley') {
      // Phase 1: Ten-Tails Madara (floating with black Truth-Seeking Orbs & lightning beams)
      bossF = makeFighter(1, getFighterConfig('madara'));
      bossF.level = 12;
      bossF.formLevel = 2;
      bossF.visualVariant = 'juubi_madara';
      bossF.maxHpCurrent = 3200 + (partySize - 1) * 1400;
      bossF.hp = bossF.maxHpCurrent;
      bossF.displayHp = bossF.maxHpCurrent;
    } else if (raidId === 'rabbit_goddess') {
      // Phase 1: Black Zetsu + swarm of White Zetsu clones ambushing from the ground!
      bossF = makeFighter(1, getFighterConfig('itachi'));
      bossF.level = 11;
      bossF.visualVariant = 'black_zetsu';
      bossF.maxHpCurrent = 1650 + (partySize - 1) * 750;
      bossF.hp = bossF.maxHpCurrent;
      bossF.displayHp = bossF.maxHpCurrent;
      const wzHp = 320 + (partySize - 1) * 140;
      this.raidMinions = [0, 1, 2, 3].map((i) => ({
        id: this.nextId++,
        kind: 'white_zetsu',
        name: 'WHITE ZETSU',
        x: 245 + i * 52,
        y: GROUND_Y,
        vx: 0,
        facing: -1,
        hp: wzHp,
        maxHp: wzHp,
        state: 'idle',
        stateFrame: i * 9,
        flashFrames: 0,
        attackCd: 34 + i * 18,
      }));
    } else if (raidId === 'destruction_of_konoha') {
      // Phase 1: Dual bosses — Asura Path (rocket missiles) & Animal Path (giant rhinos & hounds)!
      bossF = makeFighter(1, getFighterConfig('pain'));
      bossF.level = 10;
      bossF.visualVariant = 'pain_deva';
      bossF.maxHpCurrent = 3500 + (partySize - 1) * 1450;
      bossF.hp = bossF.maxHpCurrent;
      bossF.displayHp = bossF.maxHpCurrent;
      const asuraHp = 1950 + (partySize - 1) * 850;
      const animalHp = 1850 + (partySize - 1) * 800;
      this.raidMinions = [
        {
          id: this.nextId++,
          kind: 'asura_path',
          name: 'ASURA PATH',
          isBoss: true,
          x: 288,
          y: GROUND_Y,
          vx: 0,
          facing: -1,
          hp: asuraHp,
          maxHp: asuraHp,
          state: 'idle',
          stateFrame: 0,
          flashFrames: 0,
          attackCd: 52,
          specialCd: 72,
        },
        {
          id: this.nextId++,
          kind: 'animal_path',
          name: 'ANIMAL PATH',
          isBoss: true,
          x: 382,
          y: GROUND_Y,
          vx: 0,
          facing: -1,
          hp: animalHp,
          maxHp: animalHp,
          state: 'idle',
          stateFrame: 12,
          flashFrames: 0,
          attackCd: 66,
          specialCd: 92,
        },
      ];
    } else {
      // Taming Mahoraga Phase 1: Megumi
      bossF = makeFighter(1, getFighterConfig('megumi'));
      bossF.level = 5;
      bossF.maxHpCurrent = 2200 + (partySize - 1) * 900;
      bossF.hp = bossF.maxHpCurrent;
      bossF.displayHp = bossF.maxHpCurrent;
    }

    this.fighters = [hostF, bossF];

    this.raidAllies = allies.map((a, idx) => {
      const af = makeFighter(0, getFighterConfig(a.fighterId));
      af.level = Math.max(1, a.level);
      af.extraAbility = this.isExtraAllowed(a.fighterId, a.extraAbility) ? a.extraAbility : null;
      af.isKlmActive = false;
      const lvlHp = Math.round(af.config.maxHp * getLevelHpMult(af.level));
      af.maxHpCurrent = lvlHp;
      af.hp = lvlHp;
      af.displayHp = lvlHp;
      af.x = 112 - idx * 36;
      af.y = GROUND_Y;
      af.facing = 1;
      return {
        slot: a.slot,
        name: a.name,
        fighter: af,
        input: createEmptyInput(),
        level: af.level,
        extraAbility: af.extraAbility,
      };
    });
    this.raidAllySnapViews = [];

    this.roundNumber = 1;
    this.matchWinner = null;
    this.matchEndEmitted = false;
    this.paused = false;
    this.activeDomain = null;
    this.summons = [];
    this.clones = [];
    this.projectiles = [];
    this.particles = [];
    this.damagePopups = [];
    this.cutIn = null;
    this.cutInCallback = null;
    this.cutInOwnerIsDomain = false;
    this.pendingAiClashFrames = 0;
    this.domainClash = null;
    this.beamClash = null;
    this.dimensionMode = 'none';
    this.dimensionTimer = 0;
    this.swapCooldowns = [0, 0];
    sound.stopDomainClashMusic();
    this.seedAmbientParticles();
    this.beginRound();

    if (!this.running) {
      this.running = true;
      this.lastTimestamp = performance.now();
      this.loop(this.lastTimestamp);
    }
  }

  public setRaidAllyInput(slot: 1 | 2, input: InputState) {
    const ally = this.raidAllies.find((a) => a.slot === slot);
    if (ally) ally.input = input;
  }

  public triggerRaidAllyAbility(
    slot: 1 | 2,
    ability: 'skill1' | 'skill2' | 'summon' | 'domain' | 'transform' | 'extra'
  ) {
    const ally = this.raidAllies.find((a) => a.slot === slot);
    if (!ally || this.phase !== 'FIGHT') return;
    const f = ally.fighter;
    if (f.state === 'ko' || f.state === 'hitstun' || f.state === 'knockdown') return;
    const boss = this.fighters[1];
    if (ability === 'skill1' && f.cdSkill1 <= 0) this.startSkill(f, 'skill1');
    else if (ability === 'skill2' && f.cdSkill2 <= 0) this.startSkill(f, 'skill2');
    else if (ability === 'summon' && f.cdSummon <= 0) this.castSummon(f, boss);
    else if (ability === 'domain' && f.cdDomain <= 0) this.castDomain(f, boss);
    else if (ability === 'transform') this.tryTransform(f);
    else if (ability === 'extra' && f.cdExtra <= 0 && f.extraAbility) this.castExtraAbility(f, boss);
  }

  private isExtraAllowed(fighterId: FighterId, extra: ExtraAbilityId | null): boolean {
    if (!extra) return false;
    const cfg = EXTRA_ABILITIES[extra];
    return Boolean(cfg && cfg.allowedFighters.includes(fighterId));
  }

  private hasKlmFormAvailable(f: FighterRuntime): boolean {
    return (
      f.config.id === 'naruto' &&
      f.extraAbility === 'kurama_link_mode' &&
      (f.level >= 15 || this.mode === 'TRAINING')
    );
  }

  private beginRound() {
    for (const slot of [0, 1] as const) {
      const f = this.fighters[slot];
      f.x = slot === 0 ? (this.mode === 'RAID' ? 142 : 156) : (this.mode === 'RAID' ? 344 : 324);
      f.y = GROUND_Y;
      f.vx = 0;
      f.vy = 0;
      f.facing = slot === 0 ? 1 : -1;
      const lvlHp = Math.round(f.config.maxHp * getLevelHpMult(f.level));
      // Preserve partial awakening & unlocked forms across rounds for exciting escalation!
      if (this.roundNumber === 1) {
        f.awaken = this.mode === 'RAID' && slot === 0 ? 35 : 25;
        f.formLevel = 0;
        if (this.mode === 'RAID' && slot === 1) {
          const partySize = 1 + this.raidAllies.length;
          if (this.raidId === 'arising_igris') {
            f.maxHpCurrent = 3200 + (partySize - 1) * 1300;
          } else if (this.raidId === 'taming_kurama') {
            f.maxHpCurrent = this.raidPhase === 1 ? 2100 + (partySize - 1) * 850 : 3500 + (partySize - 1) * 1450;
          } else if (this.raidId === 'shibuya_incident') {
            f.maxHpCurrent = 3600 + (partySize - 1) * 1500;
          } else if (this.raidId === 'final_valley') {
            f.maxHpCurrent = this.raidPhase === 1 ? 3200 + (partySize - 1) * 1400 : 3800 + (partySize - 1) * 1600;
          } else if (this.raidId === 'rabbit_goddess') {
            f.maxHpCurrent =
              this.raidPhase === 1
                ? 1650 + (partySize - 1) * 750
                : this.raidPhase === 2
                  ? 3400 + (partySize - 1) * 1400
                  : 4200 + (partySize - 1) * 1700;
          } else if (this.raidId === 'destruction_of_konoha') {
            f.maxHpCurrent =
              this.raidPhase === 2
                ? 3500 + (partySize - 1) * 1450
                : 4400 + (partySize - 1) * 1750;
          } else {
            f.maxHpCurrent = this.raidPhase === 1 ? 2200 + (partySize - 1) * 900 : 3400 + (partySize - 1) * 1400;
          }
        } else {
          f.maxHpCurrent = lvlHp;
        }
        f.isKlmActive = false;
        f.mahoragaUnlocked = false;
        f.isPlayingMahoraga = false;
        if (f.baseConfig) f.config = f.baseConfig;
      } else {
        f.awaken = Math.max(f.awaken, 50);
        if (f.baseConfig && f.isPlayingMahoraga) {
          f.config = f.baseConfig;
          f.isPlayingMahoraga = false;
        }
        f.isKlmActive = f.formLevel === 3 && this.hasKlmFormAvailable(f);
        f.maxHpCurrent =
          lvlHp +
          (f.formLevel === 3
            ? (f.config.form2.hpBonus ?? 180) + 220
            : f.formLevel === 2
              ? (f.config.form2.hpBonus ?? 0)
              : f.formLevel === 1
                ? (f.config.form1.hpBonus ?? 0)
                : 0);
      }
      f.hp = f.maxHpCurrent;
      f.displayHp = f.maxHpCurrent;
      f.cdExtra = 0;
      f.dodgeCooldown = 0;
      f.infinityShieldCooldown = 0;
      f.adaptBuffFrames = 0;
      f.domainStunnedFrames = 0;
      f.domainSlowFrames = 0;
      f.domainSilencedFrames = 0;
      f.guardHp = 100;
      f.guardBrokenFrames = 0;
      f.groundStunFrames = 0;
      f.counterFrames = 0;
      f.burnFrames = 0;
      f.delayedHitFrames = 0;
      f.statusText = null;
      f.statusTimer = 0;
      f.state = 'idle';
      f.stateFrame = 0;
      f.stunFrames = 0;
      f.jumpsLeft = 2;
      f.attackHasHit = false;
      f.chainBuffered = null;
      f.cdSkill1 = 0;
      f.cdSkill2 = 0;
      f.cdSummon = 0;
      f.cdDomain = 0;
      f.comboCount = 0;
      f.comboDamage = 0;
      f.comboTimer = 0;
      f.invulnFrames = 0;
      f.flashFrames = 0;
      f.afterimages = [];
      f.ribbon = Array.from({ length: 5 }, (_, i) => ({ x: f.x - f.facing * i * 5, y: GROUND_Y - 38 }));
    }

    this.projectiles = [];
    this.summons = [];
    this.clones = [];
    this.damagePopups = [];
    this.activeDomain = null;
    this.activeSequence = null;
    this.timeSlashLines = [];
    this.cutIn = null;
    this.cutInCallback = null;
    this.cutInOwnerIsDomain = false;
    this.pendingAiClashFrames = 0;
    this.domainClash = null;
    this.beamClash = null;
    this.dimensionMode = 'none';
    this.dimensionTimer = 0;
    this.swapCooldowns = [0, 0];
    sound.stopDomainClashMusic();
    this.roundTimerFrames = ROUND_TIME * 60;
    this.hitstopFrames = 0;
    this.slowMoFrames = 0;
    this.shakeTimer = 0;
    this.trainingDomainTimer = 60;
    this.trainingHitPauseTimer = 0;
    this.trainingP1RegenDelay = 0;
    this.trainingP2RegenDelay = 0;
    if (this.mode === 'TRAINING') {
      if (this.trainingConfig.infiniteAwaken) {
        this.fighters[0].awaken = MAX_AWAKEN;
      }
      if (this.trainingConfig.dummyBehavior === 'domain') {
        this.fighters[1].awaken = MAX_AWAKEN;
      }
      this.phase = 'INTRO';
      this.phaseTimer = 18;
      this.setCallout('TRAINING', 'LAB READY', 'ice', 40);
      this.pushHud(true);
      return;
    }
    this.phase = 'INTRO';
    this.phaseTimer = 90;
    if (this.mode === 'RAID') {
      this.setCallout('RAID · PHASE 1', 'TAMING MAHORAGA — DEFEAT MEGUMI', 'crimson', 82);
    } else {
      this.setCallout(`ROUND ${this.roundNumber}`, 'ALL-STAR DUEL', 'gold', 56);
    }
    sound.roundBell();
    this.pushHud(true);
  }

  public setTrainingConfig(partial: Partial<TrainingConfig>) {
    this.trainingConfig = { ...this.trainingConfig, ...partial };
    if (this.mode === 'TRAINING') {
      if (partial.dummyBehavior === 'domain') {
        this.trainingDomainTimer = 45;
        this.fighters[1].cdDomain = 0;
        this.fighters[1].awaken = MAX_AWAKEN;
      }
      if (partial.infiniteAwaken) {
        this.fighters[0].awaken = MAX_AWAKEN;
      }
      if (partial.zeroCooldowns) {
        this.fighters[0].cdSkill1 = 0;
        this.fighters[0].cdSkill2 = 0;
        this.fighters[0].cdSummon = 0;
        this.fighters[0].cdDomain = 0;
        this.fighters[0].cdExtra = 0;
      }
      if (partial.dummyInfiniteHp) {
        this.fighters[1].hp = this.fighters[1].maxHpCurrent;
        this.fighters[1].displayHp = this.fighters[1].maxHpCurrent;
      }
      if (partial.playerInfiniteHp) {
        this.fighters[0].hp = this.fighters[0].maxHpCurrent;
        this.fighters[0].displayHp = this.fighters[0].maxHpCurrent;
      }
    }
    this.pushHud(true);
  }

  public resetTrainingPositions() {
    if (this.mode !== 'TRAINING') return;
    this.beginRound();
    this.phase = 'FIGHT';
    this.phaseTimer = 0;
    this.setCallout('RESET', undefined, 'ice', 28);
    this.pushHud(true);
  }

  public resetTrainingMeters() {
    if (this.mode !== 'TRAINING') return;
    for (const f of this.fighters) {
      f.hp = f.maxHpCurrent;
      f.displayHp = f.maxHpCurrent;
      f.guardHp = 100;
      f.guardBrokenFrames = 0;
      f.awaken = MAX_AWAKEN;
      f.cdSkill1 = 0;
      f.cdSkill2 = 0;
      f.cdSummon = 0;
      f.cdDomain = 0;
      f.burnFrames = 0;
      f.delayedHitFrames = 0;
      f.domainStunnedFrames = 0;
      f.domainSlowFrames = 0;
      f.domainSilencedFrames = 0;
      f.groundStunFrames = 0;
    }
    this.setCallout('FULL METERS', undefined, 'gold', 30);
    sound.menuConfirm();
    this.pushHud(true);
  }

  public triggerDummyDomainNow() {
    if (this.mode !== 'TRAINING') return;
    if (this.phase !== 'FIGHT') return;
    const dummy = this.fighters[1];
    const player = this.fighters[0];
    this.activeSequence = null;
    this.activeDomain = null;
    dummy.cdDomain = 0;
    dummy.awaken = MAX_AWAKEN;
    dummy.domainStunnedFrames = 0;
    dummy.domainSilencedFrames = 0;
    dummy.guardBrokenFrames = 0;
    dummy.groundStunFrames = 0;
    dummy.stunFrames = 0;
    dummy.state = 'idle';
    dummy.facing = player.x >= dummy.x ? 1 : -1;
    this.trainingDomainTimer = Math.max(2, this.trainingConfig.domainIntervalSec) * 60;
    this.castDomain(dummy, player);
    this.pushHud(true);
  }

  public setTrainingFighter(
    slot: 0 | 1,
    fighterId: FighterId,
    level = 1,
    extraAbility: ExtraAbilityId | null = null
  ) {
    if (this.mode !== 'TRAINING') return;
    const prevX = this.fighters[slot].x;
    const prevFacing = this.fighters[slot].facing;
    const next = makeFighter(slot, getFighterConfig(fighterId));
    next.level = Math.max(1, level);
    next.extraAbility = this.isExtraAllowed(fighterId, extraAbility) ? extraAbility : null;
    next.isKlmActive = false;
    next.x = prevX;
    next.y = GROUND_Y;
    next.facing = prevFacing;
    const lvlHp = Math.round(next.config.maxHp * getLevelHpMult(next.level));
    next.maxHpCurrent = lvlHp;
    next.hp = lvlHp;
    next.displayHp = lvlHp;
    if (slot === 0 && this.trainingConfig.infiniteAwaken) {
      next.awaken = MAX_AWAKEN;
    }
    if (slot === 1 && this.trainingConfig.dummyBehavior === 'domain') {
      next.awaken = MAX_AWAKEN;
      this.trainingDomainTimer = 60;
    }
    this.fighters[slot] = next;
    this.activeDomain = null;
    this.activeSequence = null;
    this.summons = this.summons.filter((s) => s.owner !== slot);
    this.clones = this.clones.filter((c) => c.owner !== slot);
    this.projectiles = this.projectiles.filter((p) => p.owner !== slot);
    this.setCallout(next.config.name.toUpperCase(), slot === 0 ? 'PLAYER SWAP' : 'DUMMY SWAP', 'ice', 34);
    sound.menuConfirm();
    this.pushHud(true);
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      sound.pauseDomainClashMusic();
    } else {
      this.lastTimestamp = performance.now();
      if (this.phase === 'DOMAIN_CLASH') {
        sound.resumeDomainClashMusic();
      }
    }
  }

  public setNetworkMode(
    role: 'local' | 'host' | 'guest',
    matchId = '',
    onSnapshot?: (snap: NetMatchSnapshot) => void
  ) {
    this.netRole = role;
    this.netMatchId = matchId;
    this.onNetSnapshot = onSnapshot ?? null;
    this.lastNetEmit = 0;
  }

  public setGuestViewSlot(slot: 0 | 1 | 2) {
    this.guestViewSlot = slot;
  }

  public applyNetSnapshot(snap: NetMatchSnapshot) {
    if (this.netRole !== 'guest') return;
    this.phase = snap.phase;
    this.roundNumber = snap.roundNumber;
    this.roundTimerFrames = snap.roundTimerFrames;
    this.camX = snap.camX;
    this.shakeIntensity = Math.max(this.shakeIntensity, snap.shakeIntensity);
    this.shakeTimer = Math.max(this.shakeTimer, snap.shakeTimer);
    if (snap.screenFlashAlpha > this.screenFlashAlpha) {
      this.screenFlashAlpha = snap.screenFlashAlpha;
      this.screenFlashColor = snap.screenFlashColor;
    }

    for (const slot of [0, 1] as const) {
      const src = snap.fighters[slot];
      const f = this.fighters[slot];
      if (src.isPlayingMahoraga && !f.isPlayingMahoraga) {
        f.baseConfig = f.baseConfig ?? f.config;
        f.config = MAHORAGA_CONFIG;
        f.isPlayingMahoraga = true;
      } else if (!src.isPlayingMahoraga && f.isPlayingMahoraga && f.baseConfig) {
        f.config = f.baseConfig;
        f.isPlayingMahoraga = false;
      } else if (!src.isPlayingMahoraga && f.config.id !== src.id) {
        f.config = getFighterConfig(src.id);
      }
      f.x = src.x;
      f.y = src.y;
      f.vx = src.vx;
      f.vy = src.vy;
      f.facing = src.facing;
      f.hp = src.hp;
      f.displayHp = src.displayHp;
      f.maxHpCurrent = src.maxHpCurrent;
      f.awaken = src.awaken;
      f.formLevel = src.formLevel;
      f.state = src.state;
      f.stateFrame = src.stateFrame;
      f.flashFrames = src.flashFrames;
      f.guardHp = src.guardHp;
      f.guardBrokenFrames = src.guardBrokenFrames;
      f.groundStunFrames = src.groundStunFrames;
      f.domainStunnedFrames = src.domainStunnedFrames;
      f.domainSlowFrames = src.domainSlowFrames;
      f.domainSilencedFrames = src.domainSilencedFrames;
      f.counterFrames = src.counterFrames;
      f.counterColor = src.counterColor;
      f.burnFrames = src.burnFrames;
      f.adaptBuffFrames = src.adaptBuffFrames;
      f.statusText = src.statusText;
      f.statusColor = src.statusColor;
      f.statusTimer = src.statusTimer;
      f.wins = src.wins;
      f.comboCount = src.comboCount;
      f.comboDamage = src.comboDamage;
      f.cdSkill1 = src.cdSkill1 ?? 0;
      f.cdSkill2 = src.cdSkill2 ?? 0;
      f.cdSummon = src.cdSummon ?? 0;
      f.cdDomain = src.cdDomain ?? 0;
      f.cdExtra = src.cdExtra ?? 0;
      f.level = src.level ?? f.level;
      f.title = src.title ?? null;
      f.extraAbility = src.extraAbility ?? null;
      f.isKlmActive = Boolean(src.isKlmActive);
      f.visualVariant = src.visualVariant;
    }

    this.projectiles = snap.projectiles;
    this.summons = snap.summons;
    this.clones = snap.clones ?? [];
    this.raidMinions = snap.raidMinions ?? [];
    if (snap.raidAllies && snap.raidAllies.length > 0) {
      this.raidAllySnapViews = snap.raidAllies.map((src, idx) => {
        const existing = this.raidAllySnapViews[idx]?.fighter ?? makeFighter(0, getFighterConfig(src.id));
        if (existing.config.id !== src.id) existing.config = getFighterConfig(src.id);
        existing.x = src.x;
        existing.y = src.y;
        existing.vx = src.vx;
        existing.vy = src.vy;
        existing.facing = src.facing;
        existing.hp = src.hp;
        existing.displayHp = src.displayHp;
        existing.maxHpCurrent = src.maxHpCurrent;
        existing.awaken = src.awaken;
        existing.formLevel = src.formLevel;
        existing.state = src.state;
        existing.stateFrame = src.stateFrame;
        existing.flashFrames = src.flashFrames;
        existing.guardHp = src.guardHp;
        existing.guardBrokenFrames = src.guardBrokenFrames;
        existing.groundStunFrames = src.groundStunFrames;
        existing.domainStunnedFrames = src.domainStunnedFrames;
        existing.domainSlowFrames = src.domainSlowFrames;
        existing.domainSilencedFrames = src.domainSilencedFrames;
        existing.counterFrames = src.counterFrames;
        existing.burnFrames = src.burnFrames;
        existing.adaptBuffFrames = src.adaptBuffFrames;
        existing.comboCount = src.comboCount;
        existing.comboDamage = src.comboDamage;
        existing.wins = src.wins;
        existing.cdSkill1 = src.cdSkill1 ?? 0;
        existing.cdSkill2 = src.cdSkill2 ?? 0;
        existing.cdSummon = src.cdSummon ?? 0;
        existing.cdDomain = src.cdDomain ?? 0;
        existing.cdExtra = src.cdExtra ?? 0;
        existing.level = src.level ?? 1;
        existing.title = src.title ?? null;
        existing.extraAbility = src.extraAbility ?? null;
        existing.isKlmActive = Boolean(src.isKlmActive);
        existing.visualVariant = src.visualVariant;
        existing.statusText = src.statusText;
        existing.statusColor = src.statusColor;
        existing.statusTimer = src.statusTimer;
        return {
          slot: (idx + 1) as 1 | 2,
          name: src.name ?? `ALLY ${idx + 1}`,
          fighter: existing,
        };
      });
    } else {
      this.raidAllySnapViews = [];
    }
    this.activeDomain = snap.activeDomain;
    this.activeSequence = snap.activeSequence;
    this.callout = snap.callout;
    this.cutIn = snap.cutIn;
    this.timeSlashLines = snap.timeSlashLines;
    // CRITICAL: Build HUD from this guest's OWN fighter so they see THEIR moveset, cooldowns & stats!
    this.onHudUpdate(this.buildGuestHudSnapshot(snap.hud));
  }

  private exportNetSnapshot(): NetMatchSnapshot {
    const packFighter = (f: FighterRuntime): NetFighterSnapshot => ({
      id: f.config.id,
      x: Math.round(f.x * 10) / 10,
      y: Math.round(f.y * 10) / 10,
      vx: Math.round(f.vx * 10) / 10,
      vy: Math.round(f.vy * 10) / 10,
      facing: f.facing,
      hp: Math.round(f.hp),
      displayHp: Math.round(f.displayHp),
      maxHpCurrent: Math.round(f.maxHpCurrent),
      awaken: Math.round(f.awaken),
      formLevel: f.formLevel,
      state: f.state,
      stateFrame: f.stateFrame,
      flashFrames: f.flashFrames,
      guardHp: Math.round(f.guardHp),
      guardBrokenFrames: f.guardBrokenFrames,
      groundStunFrames: f.groundStunFrames,
      domainStunnedFrames: f.domainStunnedFrames,
      domainSlowFrames: f.domainSlowFrames,
      domainSilencedFrames: f.domainSilencedFrames,
      counterFrames: f.counterFrames,
      counterColor: f.counterColor,
      burnFrames: f.burnFrames,
      adaptBuffFrames: f.adaptBuffFrames,
      statusText: f.statusText,
      statusColor: f.statusColor,
      statusTimer: f.statusTimer,
      wins: f.wins,
      comboCount: f.comboCount,
      comboDamage: f.comboDamage,
      cdSkill1: Math.max(0, Math.round(f.cdSkill1)),
      cdSkill2: Math.max(0, Math.round(f.cdSkill2)),
      cdSummon: Math.max(0, Math.round(f.cdSummon)),
      cdDomain: Math.max(0, Math.round(f.cdDomain)),
      cdExtra: Math.max(0, Math.round(f.cdExtra)),
      level: f.level,
      title: f.title ?? null,
      extraAbility: f.extraAbility,
      isKlmActive: Boolean(f.isKlmActive),
      visualVariant: f.visualVariant,
      isPlayingMahoraga: Boolean(f.isPlayingMahoraga),
    });

    return {
      matchId: this.netMatchId,
      frame: this.globalFrame,
      phase: this.phase,
      roundNumber: this.roundNumber,
      roundTimerFrames: this.roundTimerFrames,
      camX: Math.round(this.camX * 10) / 10,
      shakeIntensity: this.shakeIntensity,
      shakeTimer: this.shakeTimer,
      screenFlashAlpha: this.screenFlashAlpha,
      screenFlashColor: this.screenFlashColor,
      fighters: [packFighter(this.fighters[0]), packFighter(this.fighters[1])],
      raidAllies: this.raidAllies.map((a) => ({ ...packFighter(a.fighter), name: a.name })),
      raidMinions: this.raidMinions.length > 0 ? this.raidMinions : undefined,
      projectiles: this.projectiles,
      summons: this.summons,
      clones: this.clones,
      activeDomain: this.activeDomain,
      activeSequence: this.activeSequence,
      callout: this.callout,
      cutIn: this.cutIn,
      timeSlashLines: this.timeSlashLines,
      hud: this.buildHudSnapshot(),
      recentParticles: [],
    };
  }

  public stop() {
    this.running = false;
    sound.stopDomainClashMusic();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public skipDomainClashIntro() {
    const dc = this.domainClash;
    if (!dc || this.phase !== 'DOMAIN_CLASH' || dc.phase !== 'INTRO') return;
    dc.phase = 'MASH';
    dc.frame = 0;
    dc.mashFramesLeft = 600;
    this.triggerShake(7, 14);
    sound.fightGong();
    this.pushHud(true);
  }

  public handleClashKeyDown(code: string) {
    if (this.phase !== 'DOMAIN_CLASH' || !this.domainClash) return;
    if (this.domainClash.phase !== 'MASH') {
      sound.ensureDomainClashPlaying();
      return;
    }
    if (this.mode === '2P') {
      const p2Key =
        code.startsWith('Arrow') ||
        code.startsWith('Numpad') ||
        code === 'Enter' ||
        code === 'Comma' ||
        code === 'Period' ||
        code === 'Slash' ||
        code === 'Semicolon' ||
        code === 'Quote';
      this.registerClashTap(p2Key ? 1 : 0);
    } else {
      this.registerClashTap(0);
    }
  }

  public handleClashClick(button: number) {
    if (this.phase !== 'DOMAIN_CLASH' || !this.domainClash) return;
    if (this.domainClash.phase !== 'MASH') {
      sound.ensureDomainClashPlaying();
      return;
    }
    if (this.mode === '2P' && button === 2) {
      this.registerClashTap(1);
    } else {
      this.registerClashTap(0);
    }
  }

  public registerClashTap(slot: 0 | 1) {
    if (this.beamClash && this.beamClash.phase === 'CLASH') {
      this.tapBeamClash(slot);
      return;
    }
    const dc = this.domainClash;
    if (!dc || this.phase !== 'DOMAIN_CLASH' || dc.phase !== 'MASH') return;
    sound.ensureDomainClashPlaying();
    const push = 4.6;
    if (slot === 0) {
      dc.p1Clicks++;
      dc.meter = clamp(dc.meter + push, 0, 100);
      this.spawnSparks(180 + (dc.meter - 50) * 1.6, 130, this.getEffectiveDomain(this.fighters[0]).accent, '#ffffff', 4);
    } else {
      dc.p2Clicks++;
      dc.meter = clamp(dc.meter - push, 0, 100);
      this.spawnSparks(300 + (dc.meter - 50) * 1.6, 130, this.getEffectiveDomain(this.fighters[1]).accent, '#ffffff', 4);
    }
    const intensity = slot === 0 ? dc.meter / 100 : (100 - dc.meter) / 100;
    sound.clashMashTap(intensity);
    this.triggerShake(2.2, 4);
    if (dc.meter >= 98) this.finishDomainClash(0);
    else if (dc.meter <= 2) this.finishDomainClash(1);
    this.pushHud(true);
  }

  public tapBeamClash(slot: 0 | 1 | 2) {
    const bc = this.beamClash;
    if (!bc || bc.phase !== 'CLASH') return;
    const isP1Side = slot !== 1 || this.mode === 'RAID';
    const push = 4.8;
    if (isP1Side) {
      bc.p1Taps++;
      bc.meter = clamp(bc.meter + push, 0, 100);
    } else {
      bc.p2Taps++;
      bc.meter = clamp(bc.meter - push, 0, 100);
    }
    const f0 = this.fighters[0];
    const f1 = this.fighters[1];
    const loX = Math.min(f0.x, f1.x) + 32;
    const hiX = Math.max(f0.x, f1.x) - 32;
    bc.collisionX = loX < hiX ? loX + ((hiX - loX) * bc.meter) / 100 : (f0.x + f1.x) * 0.5;
    this.spawnSparks(
      bc.collisionX,
      bc.collisionY,
      isP1Side ? bc.p1Bright : bc.p2Bright,
      '#ffffff',
      6
    );
    this.triggerShake(3.2, 5);
    sound.clashMashTap(isP1Side ? bc.meter / 100 : (100 - bc.meter) / 100);
    if (bc.meter >= 75) {
      this.finishBeamClash(0);
    } else if (bc.meter <= 25) {
      this.finishBeamClash(1);
    }
    this.pushHud(true);
  }

  private finishBeamClash(winner: 0 | 1) {
    const bc = this.beamClash;
    if (!bc || bc.phase === 'RESOLVE') return;
    bc.phase = 'RESOLVE';
    bc.winner = winner;
    bc.resolveTimer = 48;
    bc.meter = winner === 0 ? 100 : 0;

    const winF = this.fighters[winner];
    const loseF = this.fighters[winner === 0 ? 1 : 0];
    winF.invulnFrames = 72;
    winF.state = 'skill1';
    winF.stateFrame = 12;

    const dir: 1 | -1 = winF.x <= loseF.x ? 1 : -1;
    const megaDmg = this.mode === 'RAID' && winner === 1 ? 260 : 320;
    loseF.invulnFrames = 0;
    loseF.hp = Math.max(0, loseF.hp - megaDmg);
    loseF.flashFrames = 18;
    loseF.state = loseF.hp <= 0 ? 'ko' : 'knockdown';
    loseF.stateFrame = 0;
    loseF.vx = dir * 13.5;
    loseF.vy = -5.4;
    loseF.stunFrames = 48;
    winF.damageDealtMatch += megaDmg;

    this.screenFlashAlpha = 0.85;
    this.screenFlashColor = winner === 0 ? bc.p1Bright : bc.p2Bright;
    this.triggerShake(12, 28);
    this.spawnImpactRing(loseF.x, loseF.y - 34, winner === 0 ? bc.p1Color : bc.p2Color, 108);
    this.spawnSparks(loseF.x, loseF.y - 34, '#ffffff', winner === 0 ? bc.p1Bright : bc.p2Bright, 34);
    this.spawnDamagePopup(loseF.x, loseF.y - 62, `MEGA BEAM -${megaDmg}!`, '#fef08a', true);
    this.setCallout(
      `${winF.config.name} WINS CLASH!`,
      winner === 0 ? bc.p1BeamName : bc.p2BeamName,
      'gold',
      62
    );
    sound.domainShatter();
    this.pushHud(true);
  }

  private updateBeamClash() {
    const bc = this.beamClash;
    if (!bc) return;
    if (bc.phase === 'RESOLVE') {
      bc.resolveTimer--;
      const winner = bc.winner ?? 0;
      const loseF = this.fighters[winner === 0 ? 1 : 0];
      this.applyPhysicsOnly(loseF);
      this.updateRibbon(this.fighters[0]);
      this.updateRibbon(this.fighters[1]);
      if (bc.resolveTimer % 3 === 0) {
        this.spawnSparks(
          loseF.x,
          loseF.y - 30,
          winner === 0 ? bc.p1Bright : bc.p2Bright,
          '#ffffff',
          5
        );
      }
      if (bc.resolveTimer <= 0) {
        this.beamClash = null;
        this.pushHud(true);
      }
      return;
    }

    // Lock both fighters in firing pose facing each other!
    const f0 = this.fighters[0];
    const f1 = this.fighters[1];
    f0.facing = f1.x >= f0.x ? 1 : -1;
    f1.facing = f0.x >= f1.x ? 1 : -1;
    f0.vx = 0;
    f1.vx = 0;
    f0.state = 'skill1';
    f1.state = 'skill1';
    f0.stateFrame = 10;
    f1.stateFrame = 10;

    const loX = Math.min(f0.x, f1.x) + 32;
    const hiX = Math.max(f0.x, f1.x) - 32;
    bc.collisionX = loX < hiX ? loX + ((hiX - loX) * bc.meter) / 100 : (f0.x + f1.x) * 0.5;
    bc.collisionY = Math.min(f0.y, f1.y) - 32;

    if (this.globalFrame % 2 === 0) {
      this.spawnSparks(
        bc.collisionX + (Math.random() - 0.5) * 14,
        bc.collisionY + (Math.random() - 0.5) * 14,
        Math.random() < 0.5 ? bc.p1Bright : bc.p2Bright,
        '#ffffff',
        4
      );
      this.triggerShake(2.6, 3);
    }

    // Auto-mash CPU / raid boss scaled to raid phase or difficulty!
    if (this.mode === '1P' || this.mode === 'RAID' || (this.mode === 'TRAINING' && this.trainingConfig.dummyBehavior === 'ai')) {
      bc.aiTapTimer--;
      if (bc.aiTapTimer <= 0) {
        const diff = this.ai.getDifficulty();
        bc.aiTapTimer =
          this.mode === 'RAID'
            ? this.raidPhase >= 3
              ? 8
              : this.raidPhase === 2
                ? 10
                : 13
            : diff === 'hard'
              ? 10
              : diff === 'normal'
                ? 13
                : 18;
        bc.p2Taps++;
        bc.meter = clamp(bc.meter - 4.4, 0, 100);
        if (bc.meter <= 25) {
          this.finishBeamClash(1);
          return;
        }
      }
    }

    bc.timer--;
    if (bc.timer <= 0) {
      const winner: 0 | 1 = bc.meter > 50 ? 0 : bc.meter < 50 ? 1 : bc.p1Taps >= bc.p2Taps ? 0 : 1;
      this.finishBeamClash(winner);
    }
  }

  public setKeyInput(slot: 0 | 1, input: InputState) {
    if (slot === 0) this.p1Input = input;
    else this.p2Input = input;
  }

  public setTouchInput(partial: Partial<InputState>) {
    this.p1TouchInput = { ...this.p1TouchInput, ...partial };
  }

  public setMouseInput(partial: Partial<InputState>) {
    this.p1MouseInput = { ...this.p1MouseInput, ...partial };
  }

  public triggerP1Ability(slot: 'skill1' | 'skill2' | 'summon' | 'domain' | 'transform' | 'extra') {
    this.triggerAbilityForSlot(0, slot);
  }

  public triggerAbilityForSlot(
    fighterSlot: 0 | 1,
    slot: 'skill1' | 'skill2' | 'summon' | 'domain' | 'transform' | 'extra'
  ) {
    if (this.phase !== 'FIGHT') return;
    const f = this.fighters[fighterSlot];
    if (
      f.state === 'hitstun' ||
      f.state === 'knockdown' ||
      f.state === 'ko' ||
      f.domainStunnedFrames > 0 ||
      f.domainSilencedFrames > 0 ||
      f.guardBrokenFrames > 0 ||
      f.groundStunFrames > 0 ||
      this.activeSequence
    ) {
      return;
    }
    const opp = this.fighters[fighterSlot === 0 ? 1 : 0];
    if (slot === 'skill1' && f.cdSkill1 <= 0) this.startSkill(f, 'skill1');
    else if (slot === 'skill2' && f.cdSkill2 <= 0) this.startSkill(f, 'skill2');
    else if (slot === 'summon' && f.cdSummon <= 0) this.castSummon(f, opp);
    else if (slot === 'domain' && f.cdDomain <= 0) this.castDomain(f, opp);
    else if (slot === 'transform') this.tryTransform(f);
    else if (slot === 'extra' && f.cdExtra <= 0 && f.extraAbility) this.castExtraAbility(f, opp);
  }

  private getMergedP1Input(): InputState {
    return {
      left: this.p1Input.left || this.p1TouchInput.left,
      right: this.p1Input.right || this.p1TouchInput.right,
      up: this.p1Input.up || this.p1TouchInput.up,
      down: this.p1Input.down || this.p1TouchInput.down,
      block: this.p1Input.block || this.p1TouchInput.block,
      light: this.p1Input.light || this.p1TouchInput.light || this.p1MouseInput.light,
      heavy: this.p1Input.heavy || this.p1TouchInput.heavy || this.p1MouseInput.heavy,
      skill1: this.p1Input.skill1 || this.p1TouchInput.skill1,
      skill2: this.p1Input.skill2 || this.p1TouchInput.skill2,
      summon: this.p1Input.summon || this.p1TouchInput.summon,
      domain: this.p1Input.domain || this.p1TouchInput.domain,
      transform: this.p1Input.transform || this.p1TouchInput.transform,
      dash: this.p1Input.dash || this.p1TouchInput.dash,
      extra: this.p1Input.extra || this.p1TouchInput.extra,
    };
  }

  private setCallout(text: string, subtext: string | undefined, tone: CalloutBanner['tone'], ttl: number) {
    this.callout = { text, subtext, tone, id: this.calloutId++, ttl };
  }

  private triggerShake(intensity: number, frames: number) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, frames);
  }

  private isBuffsNullified(f: FighterRuntime): boolean {
    if (!this.activeDomain) return false;
    if (this.activeDomain.owner === f.slot) return false;
    return this.activeDomain.kind === 'void' || this.activeDomain.kind === 'tsukuyomi';
  }

  private isHealingBlocked(f: FighterRuntime): boolean {
    if (!this.activeDomain) return false;
    if (this.activeDomain.owner === f.slot) return false;
    return this.activeDomain.kind === 'void' || this.activeDomain.kind === 'benevolent_shrine';
  }

  private getActivePerk(f: FighterRuntime) {
    if (this.isBuffsNullified(f)) return undefined;
    if (f.formLevel >= 2) return f.config.form2.perk;
    if (f.formLevel === 1) return f.config.form1.perk;
    return undefined;
  }

  private getCooldownMult(f: FighterRuntime): number {
    if (f.formLevel === 3 && f.isKlmActive) return 0.52;
    if (f.formLevel >= 2) return f.config.form2.cooldownMult ?? 0.65;
    if (f.formLevel === 1) return f.config.form1.cooldownMult ?? 0.8;
    return 1;
  }

  private setStatus(f: FighterRuntime, text: string, color: string, duration = 42) {
    f.statusText = text;
    f.statusColor = color;
    f.statusTimer = duration;
  }

  private getSpeedMult(f: FighterRuntime): number {
    const formMult = this.isBuffsNullified(f)
      ? 1
      : f.formLevel === 3 && f.isKlmActive
        ? Math.max(f.config.form2.speedMult, 1.35)
        : f.formLevel >= 2
          ? f.config.form2.speedMult
          : f.formLevel === 1
            ? f.config.form1.speedMult
            : 1;
    const domMult = this.activeDomain && this.activeDomain.owner === f.slot ? 1.15 : 1;
    const slowMult = f.domainSlowFrames > 0 ? 0.52 : 1;
    return formMult * domMult * slowMult;
  }

  private getDamageMult(f: FighterRuntime): number {
    const formMult = this.isBuffsNullified(f)
      ? 1
      : f.formLevel === 3 && f.isKlmActive
        ? Math.max(f.config.form2.damageMult, 1.48)
        : f.formLevel >= 2
          ? f.config.form2.damageMult
          : f.formLevel === 1
            ? f.config.form1.damageMult
            : 1;
    const domMult = this.activeDomain && this.activeDomain.owner === f.slot ? 1.22 : 1;
    const lvlMult = getLevelDmgMult(f.level);
    return formMult * domMult * lvlMult;
  }

  private loop = (timestamp: number) => {
    if (!this.running) return;
    const rawDelta = timestamp - this.lastTimestamp;
    this.lastTimestamp = timestamp;
    const clampedDelta = Math.min(rawDelta, 80);

    if (!this.paused) {
      this.accumulator += clampedDelta;
      while (this.accumulator >= this.fixedStep) {
        this.stepSimulation();
        this.accumulator -= this.fixedStep;
      }
    }

    this.render();
    if (this.netRole !== 'guest') {
      this.pushHud(false);
    }
    if (this.netRole === 'host' && this.onNetSnapshot && timestamp - this.lastNetEmit >= 35) {
      this.lastNetEmit = timestamp;
      this.onNetSnapshot(this.exportNetSnapshot());
    }
    this.rafId = requestAnimationFrame(this.loop);
  };

  private stepSimulation() {
    this.globalFrame++;
    this.updateParticles();
    if (this.netRole === 'guest') {
      if (this.shakeTimer > 0) {
        this.shakeTimer--;
        if (this.shakeTimer <= 0) this.shakeIntensity = 0;
      }
      if (this.screenFlashAlpha > 0) {
        this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - 0.05);
      }
      return;
    }

    if (this.screenFlashAlpha > 0) this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - 0.055);
    if (this.callout) {
      this.callout.ttl--;
      if (this.callout.ttl <= 0) this.callout = null;
    }

    if (this.swapCooldowns[0] > 0) this.swapCooldowns[0]--;
    if (this.swapCooldowns[1] > 0) this.swapCooldowns[1]--;

    for (const f of this.fighters) {
      if (f.displayHp > f.hp) f.displayHp = Math.max(f.hp, f.displayHp - 5.5);
      else f.displayHp = f.hp;
      if (f.flashFrames > 0) f.flashFrames--;
      if (f.invulnFrames > 0) f.invulnFrames--;

      // Domain-aware cooldown ticking: Unlimited Void freezes enemy cooldowns, Tsukuyomi slows them,
      // Shadow Garden & Mutual Love boost the caster's cooldown recovery!
      const enemyVoid = Boolean(this.activeDomain && this.activeDomain.kind === 'void' && this.activeDomain.owner !== f.slot);
      const enemyTsuku = Boolean(this.activeDomain && this.activeDomain.kind === 'tsukuyomi' && this.activeDomain.owner !== f.slot);
      const ownBoost = Boolean(
        this.activeDomain &&
          this.activeDomain.owner === f.slot &&
          (this.activeDomain.kind === 'shadow_garden' ||
            this.activeDomain.kind === 'mutual_love' ||
            this.activeDomain.kind === 'monarch_domain')
      );
      const shouldTickCd = !enemyVoid && (!enemyTsuku || this.globalFrame % 2 === 0);
      const extraTick =
        ownBoost &&
        ((this.activeDomain?.kind === 'shadow_garden' && this.globalFrame % 4 === 0) ||
          (this.activeDomain?.kind === 'monarch_domain' && this.globalFrame % 4 === 0) ||
          (this.activeDomain?.kind === 'mutual_love' && this.globalFrame % 5 === 0));

      if (shouldTickCd) {
        const step = extraTick ? 2 : 1;
        if (f.cdSkill1 > 0) f.cdSkill1 = Math.max(0, f.cdSkill1 - step);
        if (f.cdSkill2 > 0) f.cdSkill2 = Math.max(0, f.cdSkill2 - step);
        if (f.cdSummon > 0) f.cdSummon = Math.max(0, f.cdSummon - step);
        if (f.cdDomain > 0) f.cdDomain = Math.max(0, f.cdDomain - step);
        if (f.cdExtra > 0) f.cdExtra = Math.max(0, f.cdExtra - step);
      }

      if (f.dashCooldown > 0) f.dashCooldown--;
      if (f.perfectParryFrames > 0) f.perfectParryFrames--;
      if (f.dodgeCooldown > 0) f.dodgeCooldown--;
      if (f.infinityShieldCooldown > 0) f.infinityShieldCooldown--;
      if (f.adaptBuffFrames > 0) f.adaptBuffFrames--;
      if (f.domainStunnedFrames > 0) {
        f.domainStunnedFrames--;
        if (f.domainStunnedFrames === 0 && f.guardBrokenFrames <= 0) f.stunFrames = 0;
      }
      if (f.domainSlowFrames > 0) f.domainSlowFrames--;
      if (f.domainSilencedFrames > 0) f.domainSilencedFrames--;
      if (f.guardBrokenFrames > 0) {
        f.guardBrokenFrames--;
        if (f.guardBrokenFrames === 0) {
          f.guardHp = 100;
          f.stunFrames = 0;
        }
      } else if (f.state !== 'block' && f.guardHp < 100) {
        f.guardHp = Math.min(100, f.guardHp + 0.35);
      }
      if (f.groundStunFrames > 0) {
        f.groundStunFrames--;
        if (f.groundStunFrames === 0 && f.domainStunnedFrames <= 0 && f.guardBrokenFrames <= 0) {
          f.stunFrames = 0;
        }
      }
      if (f.counterFrames > 0) f.counterFrames--;
      // Amaterasu inextinguishable black-flame burn DoT!
      if (f.burnFrames > 0 && f.hp > 0 && this.phase === 'FIGHT') {
        f.burnFrames--;
        if (this.globalFrame % 2 === 0) {
          this.spawnSparks(f.x + (Math.random() - 0.5) * 14, f.y - 16 - Math.random() * 20, '#09090b', '#f97316', 1);
        }
        if (f.burnFrames % 32 === 0) {
          const burnOwner = this.fighters[f.burnOwner];
          const bDmg = 22;
          f.hp = Math.max(0, f.hp - bDmg);
          f.flashFrames = 4;
          burnOwner.damageDealtMatch += bDmg;
          this.spawnDamagePopup(f.x, f.y - 44, `-${bDmg} BURN`, '#fb923c', false);
          this.spawnImpactRing(f.x, f.y - 26, '#18181b', 26);
        }
      }
      // Yuji Divergent Fist / delayed Black Flash detonation!
      if (f.delayedHitFrames > 0 && f.hp > 0 && this.phase === 'FIGHT') {
        f.delayedHitFrames--;
        if (f.delayedHitFrames === 0) {
          const atk = this.fighters[f.delayedHitOwner];
          const dDmg = f.delayedHitDmg;
          f.hp = Math.max(0, f.hp - dDmg);
          f.flashFrames = 8;
          f.groundStunFrames = Math.max(f.groundStunFrames, 34);
          f.stunFrames = Math.max(f.stunFrames, 34);
          atk.damageDealtMatch += dDmg;
          atk.comboCount++;
          atk.comboDamage += dDmg;
          atk.comboTimer = 85;
          this.hitstopFrames = 7;
          this.screenFlashAlpha = 0.45;
          this.screenFlashColor = '#e11d48';
          this.spawnDamagePopup(f.x, f.y - 52, `-${dDmg}!`, '#ffffff', true);
          this.spawnImpactRing(f.x, f.y - 28, '#e11d48', 62);
          this.spawnImpactRing(f.x, f.y - 28, '#09090b', 42);
          this.spawnSparks(f.x, f.y - 28, '#e11d48', '#09090b', 22);
          this.setCallout('BLACK FLASH!', 'DELAYED IMPACT', 'crimson', 38);
          sound.domainShatter();
          this.triggerShake(11, 20);
        }
      }
      if (f.statusTimer > 0) {
        f.statusTimer--;
        if (f.statusTimer === 0) f.statusText = null;
      }
      // Gentle passive awakening flow so players can reliably reach Forms & Gear 5 / Playable Mahoraga!
      if (this.phase === 'FIGHT' && !enemyVoid) {
        f.awaken = Math.min(MAX_AWAKEN, f.awaken + 0.055);
      }
      if (f.comboTimer > 0) {
        f.comboTimer--;
        if (f.comboTimer === 0) {
          f.comboCount = 0;
          f.comboDamage = 0;
        }
      }
      for (let i = f.afterimages.length - 1; i >= 0; i--) {
        f.afterimages[i].alpha -= 0.085;
        if (f.afterimages[i].alpha <= 0) f.afterimages.splice(i, 1);
      }
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer--;
      if (this.shakeTimer === 0) this.shakeIntensity = 0;
    }

    if (this.hitstopFrames > 0) {
      this.hitstopFrames--;
      return;
    }

    if (this.slowMoFrames > 0) {
      this.slowMoFrames--;
      if (this.slowMoFrames % 3 !== 0) return;
    }

    if (this.phase === 'INTRO') {
      this.phaseTimer--;
      for (const f of this.fighters) {
        f.stateFrame++;
        this.updateRibbon(f);
      }
      if (this.phaseTimer === 32) {
        this.setCallout('FIGHT!', undefined, 'crimson', 38);
        sound.fightGong();
      }
      if (this.phaseTimer <= 0) this.phase = 'FIGHT';
      return;
    }

    if (this.phase === 'CUTIN') {
      if (this.cutIn) {
        this.cutIn.timer--;
        // Allow 2P local player to interrupt a JJK Domain cut-in to force an instant Domain Clash!
        if (this.cutInOwnerIsDomain) {
          const otherSlot: 0 | 1 = this.cutIn.slot === 0 ? 1 : 0;
          const other = this.fighters[otherSlot];
          const otherIn = otherSlot === 0 ? this.getMergedP1Input() : this.p2Input;
          if (
            this.mode === '2P' &&
            otherIn.domain &&
            !other.prevDomain &&
            this.getEffectiveDomain(other).isDomain &&
            other.cdDomain <= 0
          ) {
            this.startDomainClash();
            return;
          }
        }
        if (this.cutIn.timer <= 0) {
          const cb = this.cutInCallback;
          this.cutIn = null;
          this.cutInCallback = null;
          this.cutInOwnerIsDomain = false;
          this.phase = 'FIGHT';
          if (cb) cb();
        }
      }
      return;
    }

    if (this.phase === 'DOMAIN_CLASH' && this.domainClash) {
      const dc = this.domainClash;
      dc.frame++;

      if (dc.phase === 'INTRO') {
        const audioTime = sound.getDomainClashTime();
        // Sync smoothly to the actual MP3 playback timestamp when available!
        dc.elapsedSec = audioTime !== null ? Math.max(dc.elapsedSec, audioTime) : dc.frame / 60;
        const t = dc.elapsedSec;
        const nextBeat: DomainClashHud['introBeat'] =
          t < 1.8
            ? 'BLACKOUT'
            : t < 4.6
              ? 'P1_EYES'
              : t < 7.8
                ? 'P1_POSE'
                : t < 10.6
                  ? 'P2_EYES'
                  : t < 13.8
                    ? 'P2_POSE'
                    : t < 16.4
                      ? 'MONTAGE'
                      : t < 19.2
                        ? 'DROP'
                        : 'COUNTDOWN';

        if (nextBeat !== dc.lastBeat) {
          dc.lastBeat = nextBeat;
          if (nextBeat === 'P1_EYES' || nextBeat === 'P2_EYES') {
            sound.superFreeze();
            this.triggerShake(6, 12);
          } else if (nextBeat === 'P1_POSE' || nextBeat === 'P2_POSE') {
            sound.hit('super');
            this.triggerShake(10, 20);
          } else if (nextBeat === 'MONTAGE') {
            sound.clash();
            this.triggerShake(8, 16);
          } else if (nextBeat === 'DROP') {
            sound.domainShatter();
            this.triggerShake(14, 30);
          } else if (nextBeat === 'COUNTDOWN') {
            sound.menuSelect();
          }
          this.pushHud(true);
        }

        if (t >= 21.6) {
          dc.phase = 'MASH';
          dc.frame = 0;
          dc.mashFramesLeft = 600;
          this.triggerShake(8, 16);
          sound.fightGong();
          this.pushHud(true);
        }
        return;
      }

      if (dc.phase === 'MASH') {
        dc.mashFramesLeft--;
        // Dramatic center spark shower
        if (dc.frame % 4 === 0) {
          const cx = 100 + (dc.meter / 100) * 280;
          this.spawnSparks(cx, 132, this.getEffectiveDomain(this.fighters[0]).accent, this.getEffectiveDomain(this.fighters[1]).accent, 3);
        }
        // In 1P vs AI or Training mode, AI pushes back steadily based on difficulty!
        if (this.mode === '1P' || this.mode === 'TRAINING') {
          dc.aiTapCooldown--;
          if (dc.aiTapCooldown <= 0) {
            const diff = this.mode === 'TRAINING' ? 'normal' : this.ai.getDifficulty();
            const baseInterval = diff === 'hard' ? 8 : diff === 'normal' ? 11 : 16;
            dc.aiTapCooldown = baseInterval + Math.floor(Math.random() * 5);
            dc.p2Clicks++;
            const aiPush = diff === 'hard' ? 4.3 : diff === 'normal' ? 3.5 : 2.5;
            dc.meter = clamp(dc.meter - aiPush, 0, 100);
            if (dc.meter <= 2) {
              this.finishDomainClash(1);
              return;
            }
          }
        }
        if (dc.mashFramesLeft <= 0) {
          const winner: 0 | 1 = dc.meter >= 50 ? 0 : 1;
          this.finishDomainClash(winner);
        }
        return;
      }

      if (dc.phase === 'RESOLVE') {
        if (dc.frame >= 180) {
          const winner = dc.winner ?? 0;
          const loser: 0 | 1 = winner === 0 ? 1 : 0;
          this.domainClash = null;
          this.phase = 'FIGHT';
          this.activateWinnerDomain(this.fighters[winner], this.fighters[loser]);
          sound.fadeOutDomainClashMusic(2800);
          this.pushHud(true);
        }
        return;
      }
      return;
    }

    // Delayed AI counter-domain right after player opens a JJK Domain!
    if (this.pendingAiClashFrames > 0) {
      this.pendingAiClashFrames--;
      if (
        this.pendingAiClashFrames === 0 &&
        this.phase === 'FIGHT' &&
        this.getEffectiveDomain(this.fighters[0]).isDomain &&
        this.getEffectiveDomain(this.fighters[1]).isDomain
      ) {
        this.startDomainClash();
        return;
      }
    }

    if (this.phase === 'ROUND_END') {
      this.phaseTimer--;
      for (const f of this.fighters) {
        f.stateFrame++;
        this.applyPhysicsOnly(f);
        this.updateRibbon(f);
      }
      this.updateProjectiles();
      if (this.phaseTimer <= 0) this.advanceAfterRound();
      return;
    }

    if (this.mode !== 'TRAINING' && this.mode !== 'RAID' && this.roundTimerFrames > 0) {
      this.roundTimerFrames--;
      if (this.roundTimerFrames === 0) {
        this.resolveTimeOver();
        return;
      }
    }

    // Active Domain sure-hit effects (Stun, Cleave/Dismantle Slash Storm, Shadow Slow, etc.!)
    if (this.activeDomain) {
      const dom = this.activeDomain;
      dom.timer--;
      dom.tickFrame++;
      const owner = this.fighters[dom.owner];
      const target = this.fighters[dom.owner === 0 ? 1 : 0];

      // Update animated slash lines
      for (let i = dom.slashes.length - 1; i >= 0; i--) {
        dom.slashes[i].life--;
        if (dom.slashes[i].life <= 0) dom.slashes.splice(i, 1);
      }

      const applyDomainDamage = (baseDmg: number, ignoreDefense = false): number => {
        let dmg = baseDmg;
        if (!ignoreDefense) {
          if (target.adaptBuffFrames > 0) dmg = Math.round(dmg * 0.58);
          else if (target.state === 'block') dmg = Math.round(dmg * 0.65);
        }
        return Math.max(4, dmg);
      };

      if (dom.kind === 'shrine') {
        // MALEVOLENT SHRINE: Nonstop crisscrossing Cleave & Dismantle slash arcs + guard/summon shred!
        if (dom.tickFrame % 11 === 0 && target.state !== 'ko') {
          const onTarget = dom.tickFrame % 22 === 0;
          const sx = onTarget ? target.x + (Math.random() - 0.5) * 32 : 80 + Math.random() * 320;
          const sy = onTarget ? target.y - 10 - Math.random() * 44 : 80 + Math.random() * 140;
          dom.slashes.push({
            x: sx,
            y: sy,
            angle: (Math.random() - 0.5) * Math.PI,
            len: onTarget ? 84 + Math.random() * 30 : 104 + Math.random() * 54,
            color: '#ef4444',
            bright: '#ffffff',
            life: 14,
            maxLife: 14,
            width: onTarget ? 3 : 2,
          });
        }
        if (dom.tickFrame % 34 === 0 && target.state !== 'ko') {
          const dmg = applyDomainDamage(22, false);
          target.hp = Math.max(0, target.hp - dmg);
          owner.damageDealtMatch += dmg;
          target.guardHp = Math.max(0, target.guardHp - 10);
          target.flashFrames = 4;
          // Shrine also slashes away enemy summon duration!
          for (const s of this.summons) {
            if (s.owner !== owner.slot) s.life = Math.max(0, s.life - 22);
          }
          this.setStatus(target, 'CLEAVE!', '#ef4444', 26);
          this.spawnDamagePopup(target.x, target.y - 44, `-${dmg}`, '#fca5a5', false);
          this.spawnSparks(target.x, target.y - 28, '#ef4444', '#ffffff', 8);
          this.triggerShake(2.8, 5);
          sound.hit('light');
        }
      } else if (dom.kind === 'womb_profusion') {
        // KENJAKU'S WOMB PROFUSION: Repeated crushing gravity strikes across the entire arena!
        target.domainSlowFrames = Math.max(target.domainSlowFrames, 18);
        if (dom.tickFrame % 42 === 0 && target.state !== 'ko') {
          const dmg = applyDomainDamage(34, false);
          target.hp = Math.max(0, target.hp - dmg);
          owner.damageDealtMatch += dmg;
          target.y = GROUND_Y;
          target.vy = 0;
          target.groundStunFrames = Math.max(target.groundStunFrames, 20);
          target.flashFrames = 6;
          this.setStatus(target, 'GRAVITY CRUSH!', '#fca5a5', 32);
          this.spawnDamagePopup(target.x, target.y - 46, `-${dmg}!`, '#f87171', true);
          this.spawnImpactRing(target.x, GROUND_Y - 6, '#991b1b', 56);
          this.spawnImpactRing(target.x, target.y - 24, '#e9d5ff', 36);
          this.triggerShake(6.5, 11);
          sound.hit('heavy');
        }
      } else if (dom.kind === 'void') {
        // UNLIMITED VOID: TRUE information overload!
        // Disables ALL enemy attacks, skills, dash, block, summon, transform, buffs, perks & freezes cooldowns/summons!
        target.domainStunnedFrames = Math.max(target.domainStunnedFrames, 6);
        target.domainSilencedFrames = Math.max(target.domainSilencedFrames, 6);
        target.adaptBuffFrames = 0;
        target.perfectParryFrames = 0;
        target.dodgeCooldown = Math.max(target.dodgeCooldown, 30);
        target.infinityShieldCooldown = Math.max(target.infinityShieldCooldown, 30);
        // Keep stray enemy projectiles erased during the Void
        for (let pi = this.projectiles.length - 1; pi >= 0; pi--) {
          if (this.projectiles[pi].owner !== owner.slot) this.projectiles.splice(pi, 1);
        }
        if (dom.tickFrame % 90 === 0 && target.state !== 'ko') {
          const dmg = applyDomainDamage(24, true);
          target.hp = Math.max(0, target.hp - dmg);
          owner.damageDealtMatch += dmg;
          target.flashFrames = 5;
          this.setStatus(target, 'VOID LOCKED', '#38bdf8', 58);
          this.spawnDamagePopup(target.x, target.y - 46, `-${dmg}!`, '#bae6fd', true);
          this.spawnImpactRing(target.x, target.y - 30, '#e9d5ff', 38);
          this.spawnSparks(target.x, target.y - 30, '#38bdf8', '#ffffff', 12);
          this.triggerShake(3.2, 6);
          sound.clash();
        }
      } else if (dom.kind === 'shadow_garden') {
        // CHIMERA SHADOW GARDEN: Heavy shadow slow, seals dash & double-jump + rising shadow spikes!
        target.domainSlowFrames = Math.max(target.domainSlowFrames, 24);
        target.dashCooldown = Math.max(target.dashCooldown, 20);
        if (target.y >= GROUND_Y - 1) target.jumpsLeft = Math.min(target.jumpsLeft, 1);
        if (dom.tickFrame % 38 === 0 && target.state !== 'ko') {
          const dmg = applyDomainDamage(20, false);
          target.hp = Math.max(0, target.hp - dmg);
          owner.damageDealtMatch += dmg;
          target.flashFrames = 4;
          this.setStatus(target, 'SHADOW BOUND', '#38bdf8', 30);
          this.spawnDamagePopup(target.x, target.y - 40, `-${dmg}`, '#7dd3fc', false);
          this.spawnSparks(target.x, target.y - 22, dom.accent, dom.bright, 9);
          dom.slashes.push({
            x: target.x + (Math.random() - 0.5) * 16,
            y: GROUND_Y - 26,
            angle: -Math.PI / 2 + (Math.random() - 0.5) * 0.3,
            len: 72,
            color: dom.accent,
            bright: dom.bright,
            life: 16,
            maxLife: 16,
            width: 3,
          });
          sound.hit('light');
        }
      } else if (dom.kind === 'monarch_domain') {
        // MONARCH'S DOMAIN: Shadow army pressure slow + rising violet shadow spears & slight life drain!
        target.domainSlowFrames = Math.max(target.domainSlowFrames, 26);
        if (dom.tickFrame % 44 === 0 && target.state !== 'ko') {
          const dmg = applyDomainDamage(21, false);
          target.hp = Math.max(0, target.hp - dmg);
          owner.damageDealtMatch += dmg;
          if (!this.isHealingBlocked(owner)) {
            owner.hp = Math.min(owner.maxHpCurrent, owner.hp + 10);
          }
          target.flashFrames = 4;
          this.setStatus(target, 'SHADOW DRAIN', '#c084fc', 32);
          this.spawnDamagePopup(target.x, target.y - 42, `-${dmg}`, '#e9d5ff', false);
          this.spawnSparks(target.x, target.y - 24, '#8b5cf6', '#ffffff', 10);
          dom.slashes.push({
            x: target.x + (Math.random() - 0.5) * 24,
            y: GROUND_Y - 30,
            angle: -Math.PI / 2 + (Math.random() - 0.5) * 0.45,
            len: 86,
            color: '#a855f7',
            bright: '#f5d0fe',
            life: 16,
            maxLife: 16,
            width: 3.5,
          });
          sound.hit('heavy');
        }
      } else if (dom.kind === 'mutual_love') {
        // AUTHENTIC MUTUAL LOVE: Sure-hit katana slashes + RCE healing for Yuta!
        if (dom.tickFrame % 40 === 0 && target.state !== 'ko') {
          const dmg = applyDomainDamage(22, false);
          target.hp = Math.max(0, target.hp - dmg);
          owner.damageDealtMatch += dmg;
          const heal = this.isHealingBlocked(owner) ? 0 : 16;
          if (heal > 0) {
            owner.hp = Math.min(owner.maxHpCurrent, owner.hp + heal);
            this.spawnDamagePopup(owner.x, owner.y - 48, `+${heal}`, '#f9a8d4', false);
          }
          target.flashFrames = 4;
          this.setStatus(target, 'COPY SLASH!', '#ec4899', 28);
          this.spawnDamagePopup(target.x, target.y - 42, `-${dmg}`, '#fbcfe8', false);
          dom.slashes.push({
            x: target.x + (Math.random() - 0.5) * 28,
            y: target.y - 26 - Math.random() * 16,
            angle: (Math.random() - 0.5) * Math.PI,
            len: 82,
            color: '#ec4899',
            bright: '#fdf2f8',
            life: 15,
            maxLife: 15,
            width: 3,
          });
          this.spawnSparks(target.x, target.y - 28, '#ec4899', '#fdf2f8', 9);
          this.spawnImpactRing(owner.x, owner.y - 28, '#f472b6', 24);
          this.triggerShake(2.6, 5);
          sound.hit('light');
        }
      } else if (dom.kind === 'tsukuyomi') {
        // TSUKUYOMI / INFINITE TSUKUYOMI: Blood-moon genjutsu disables perks & pulses stun!
        target.adaptBuffFrames = 0;
        if (dom.tickFrame % 105 === 0 && target.state !== 'ko') {
          target.domainStunnedFrames = Math.max(target.domainStunnedFrames, 42);
          const dmg = applyDomainDamage(24, true);
          target.hp = Math.max(0, target.hp - dmg);
          owner.damageDealtMatch += dmg;
          target.flashFrames = 5;
          const label = owner.config.id === 'madara' ? 'INFINITE DREAM!' : 'TSUKUYOMI!';
          this.setStatus(target, label, '#ef4444', 44);
          this.spawnDamagePopup(target.x, target.y - 46, `-${dmg}!`, '#f87171', true);
          this.spawnImpactRing(target.x, target.y - 28, '#ef4444', 32);
          sound.hit('heavy');
        }
      } else if (dom.kind === 'benevolent_shrine') {
        // YUJI'S BENEVOLENT SHRINE: Soul dismantles steal Awaken meter & block enemy healing!
        if (dom.tickFrame % 36 === 0 && target.state !== 'ko') {
          const dmg = applyDomainDamage(22, false);
          target.hp = Math.max(0, target.hp - dmg);
          owner.damageDealtMatch += dmg;
          target.awaken = Math.max(0, target.awaken - 4);
          owner.awaken = Math.min(MAX_AWAKEN, owner.awaken + 3);
          target.flashFrames = 4;
          this.setStatus(target, 'SOUL DRAIN!', '#fbbf24', 28);
          this.spawnDamagePopup(target.x, target.y - 44, `-${dmg}`, '#fde047', false);
          this.spawnSparks(target.x, target.y - 28, '#ef4444', '#fef3c7', 10);
          dom.slashes.push({
            x: target.x + (Math.random() - 0.5) * 26,
            y: target.y - 24 - Math.random() * 14,
            angle: (Math.random() - 0.5) * 1.4,
            len: 86,
            color: '#ef4444',
            bright: '#fef08a',
            life: 14,
            maxLife: 14,
            width: 3,
          });
          this.triggerShake(2.8, 5);
          sound.hit('light');
        }
      } else if (dom.kind === 'self_embodiment') {
        // MAHITO'S SELF-EMBODIMENT OF PERFECTION: Guaranteed-hit soul transfiguration, slow & stun!
        target.domainSlowFrames = Math.max(target.domainSlowFrames, 24);
        if (dom.tickFrame % 38 === 0 && target.state !== 'ko') {
          const dmg = applyDomainDamage(26, false);
          target.hp = Math.max(0, target.hp - dmg);
          owner.damageDealtMatch += dmg;
          target.awaken = Math.max(0, target.awaken - 3);
          target.groundStunFrames = Math.max(target.groundStunFrames, 16);
          target.flashFrames = 5;
          this.setStatus(target, 'SOUL TOUCH!', '#f5d0fe', 30);
          this.spawnDamagePopup(target.x, target.y - 46, `-${dmg}!`, '#e879f9', true);
          this.spawnImpactRing(target.x, target.y - 28, '#c084fc', 44);
          this.spawnSparks(target.x, target.y - 28, '#fdf4ff', '#7e22ce', 12);
          this.triggerShake(4.8, 8);
          sound.hit('heavy');
        }
      }

      if (dom.timer <= 0) {
        // Dramatic domain collapse shatter & full cleanup so no stun/silence/slow ever lingers!
        this.spawnImpactRing(target.x, target.y - 30, dom.accent, 64);
        this.spawnImpactRing(owner.x, owner.y - 30, dom.bright, 56);
        if (dom.kind === 'shrine') {
          this.spawnSparks(target.x, target.y - 28, '#ef4444', '#ffffff', 16);
          sound.domainShatter();
        }
        target.domainStunnedFrames = 0;
        target.domainSlowFrames = 0;
        target.domainSilencedFrames = 0;
        target.stunFrames = 0;
        this.activeDomain = null;
      }
    }

    if (this.timeSlashLines.length > 0) {
      for (let i = this.timeSlashLines.length - 1; i >= 0; i--) {
        this.timeSlashLines[i].life--;
        if (this.timeSlashLines[i].life <= 0) this.timeSlashLines.splice(i, 1);
      }
    }

    const p1In = this.getMergedP1Input();
    const raidTarget = this.mode === 'RAID' ? this.pickRaidBossTarget() : this.fighters[0];
    const p2In =
      this.mode === '1P' || this.mode === 'RAID'
        ? this.ai.update(this.fighters[1], raidTarget, this.projectiles)
        : this.mode === 'TRAINING'
          ? this.computeTrainingDummyInput()
          : this.p2Input;
    this.lastP2Input = p2In;

    if (this.dimensionTimer > 0) {
      this.dimensionTimer--;
      if (this.dimensionTimer <= 0) this.dimensionMode = 'none';
    }

    if (this.beamClash) {
      this.updateBeamClash();
      if (this.fighters[0].hp <= 0 || this.fighters[1].hp <= 0) {
        if (!this.beamClash || this.beamClash.resolveTimer <= 1) {
          this.beamClash = null;
          this.handleKO();
        }
      }
      return;
    }

    if (this.activeSequence) {
      this.updateActiveSequence();
      const seq = this.activeSequence;
      if (seq && seq.phase === 'dash') {
        // During initial whiffable dash, allow the opponent to move/block/react!
        const targetFighter = this.fighters[seq.target];
        const targetIn = seq.target === 0 ? p1In : p2In;
        this.updateFighter(targetFighter, this.fighters[seq.attacker], targetIn);
      }
      this.updateSummons();
      this.updateClones();
      this.updateProjectiles();
    } else {
      const knightsActive = this.isMinionsOnlyPhase();
      this.updateFighter(this.fighters[0], this.fighters[1], p1In);
      if (!knightsActive) {
        this.updateFighter(this.fighters[1], raidTarget, p2In);
      }
      this.updateRaidAllies();
      if (this.mode === 'RAID' && this.raidMinions.length > 0) this.updateRaidMinions();
      this.updateSummons();
      this.updateClones();
      if (!knightsActive) this.resolvePushboxes();
      this.resolveCombatCollisions();
      this.updateProjectiles();
    }

    if (this.mode === 'RAID' && this.phase === 'FIGHT') {
      this.tickRaidBossSpecials();
    }

    if (this.mode === 'TRAINING') {
      const f0 = this.fighters[0];
      const f1 = this.fighters[1];
      if (this.trainingConfig.infiniteAwaken) {
        f0.awaken = MAX_AWAKEN;
      }
      if (this.trainingConfig.zeroCooldowns) {
        f0.cdSkill1 = 0;
        f0.cdSkill2 = 0;
        f0.cdSummon = 0;
        f0.cdDomain = 0;
        f0.cdExtra = 0;
      }
      if (this.trainingConfig.dummyBehavior === 'domain') {
        f1.awaken = MAX_AWAKEN;
      }
      if (this.trainingConfig.dummyInfiniteHp) {
        if (f1.hp < 1) f1.hp = 1;
        const dummyRecovering =
          f1.hp < f1.maxHpCurrent &&
          f0.comboCount === 0 &&
          f1.state !== 'hitstun' &&
          f1.state !== 'knockdown' &&
          !this.activeSequence;
        if (dummyRecovering) {
          this.trainingP2RegenDelay++;
          if (this.trainingP2RegenDelay >= 26) {
            f1.hp = f1.maxHpCurrent;
            f1.guardHp = 100;
            this.trainingP2RegenDelay = 0;
          }
        } else {
          this.trainingP2RegenDelay = 0;
        }
      }
      if (this.trainingConfig.playerInfiniteHp) {
        if (f0.hp < 1) f0.hp = 1;
        const p1Recovering =
          f0.hp < f0.maxHpCurrent &&
          f1.comboCount === 0 &&
          f0.state !== 'hitstun' &&
          f0.state !== 'knockdown' &&
          !this.activeSequence;
        if (p1Recovering) {
          this.trainingP1RegenDelay++;
          if (this.trainingP1RegenDelay >= 26) {
            f0.hp = f0.maxHpCurrent;
            f0.guardHp = 100;
            this.trainingP1RegenDelay = 0;
          }
        } else {
          this.trainingP1RegenDelay = 0;
        }
      }
    }

    this.updateRibbon(this.fighters[0]);
    this.updateRibbon(this.fighters[1]);
    for (const a of this.raidAllies) this.updateRibbon(a.fighter);
    const targetCamX = clamp((this.fighters[0].x + this.fighters[1].x) * 0.5, 190, 290);
    this.camX += (targetCamX - this.camX) * 0.14;

    if (this.mode === 'RAID') {
      const minionsOnly = this.isMinionsOnlyPhase();
      if (minionsOnly && this.raidMinions.length > 0 && this.raidMinions.every((m) => m.hp <= 0)) {
        this.triggerRaidPhase2();
      } else if (!minionsOnly && this.fighters[1].hp <= 0) {
        if (
          this.raidId === 'shibuya_incident' ||
          this.raidId === 'rabbit_goddess' ||
          this.raidId === 'destruction_of_konoha'
        ) {
          if (this.raidPhase === 2) {
            this.triggerRaidPhase3();
          } else if (this.raidPhase === 1 && this.raidId === 'rabbit_goddess') {
            this.triggerRaidPhase2();
          } else {
            this.activeSequence = null;
            this.handleKO();
          }
        } else if (this.raidPhase === 1) {
          this.triggerRaidPhase2();
        } else {
          this.activeSequence = null;
          this.handleKO();
        }
      } else {
        const allDead = this.fighters[0].hp <= 0 && this.raidAllies.every((a) => a.fighter.hp <= 0);
        if (allDead) {
          this.activeSequence = null;
          this.handleKO();
        }
      }
    } else if (this.fighters[0].hp <= 0 || this.fighters[1].hp <= 0) {
      this.activeSequence = null;
      this.handleKO();
    }
  }

  private computeTrainingDummyInput(): InputState {
    const dummy = this.fighters[1];
    const player = this.fighters[0];
    const behavior = this.trainingConfig.dummyBehavior;

    if (behavior === 'ai') {
      return this.ai.update(dummy, player, this.projectiles);
    }

    const input = createEmptyInput();
    if (dummy.domainStunnedFrames > 0) return input;

    if (behavior === 'stand') {
      return input;
    }

    if (behavior === 'block') {
      input.block = true;
      return input;
    }

    const dist = Math.abs(player.x - dummy.x);
    const dirToOpp: 1 | -1 = player.x >= dummy.x ? 1 : -1;

    if (behavior === 'hit') {
      // Aggressive close-range hitter for testing parries, blocks, dodges & counters
      if (this.trainingHitPauseTimer > 0) {
        this.trainingHitPauseTimer--;
        if (dist > 64) {
          if (dirToOpp === 1) input.right = true;
          else input.left = true;
        }
        return input;
      }

      if (dummy.state === 'm1_1' && dummy.attackHasHit) {
        input.light = true;
        return input;
      }
      if (dummy.state === 'm1_2' && dummy.attackHasHit) {
        input.light = true;
        return input;
      }
      if (dummy.state === 'm1_3' && dummy.attackHasHit) {
        input.heavy = true;
        this.trainingHitPauseTimer = 26;
        return input;
      }

      if (dist > 60) {
        if (dirToOpp === 1) input.right = true;
        else input.left = true;
        if (dist > 140 && dummy.dashCooldown <= 0) input.dash = true;
        return input;
      }

      if (this.globalFrame % 24 === 0 && !dummy.prevLight && !dummy.prevHeavy) {
        if (this.globalFrame % 96 === 0) {
          input.heavy = true;
          this.trainingHitPauseTimer = 28;
        } else {
          input.light = true;
        }
      }
      return input;
    }

    if (behavior === 'domain') {
      dummy.cdDomain = 0;
      dummy.awaken = MAX_AWAKEN;
      // Gently stay in readable mid-range while waiting for the next Domain Expansion
      if (dist > 175) {
        if (dirToOpp === 1) input.right = true;
        else input.left = true;
      } else if (dist < 75) {
        if (dirToOpp === 1) input.left = true;
        else input.right = true;
      }

      const busy =
        Boolean(this.activeDomain) ||
        Boolean(this.activeSequence) ||
        dummy.state === 'hitstun' ||
        dummy.state === 'knockdown' ||
        dummy.state === 'domainCast';
      if (!busy) {
        this.trainingDomainTimer--;
        if (this.trainingDomainTimer <= 0) {
          this.trainingDomainTimer = Math.max(2, this.trainingConfig.domainIntervalSec) * 60;
          if (!dummy.prevDomain) {
            input.domain = true;
          }
        }
      }
      return input;
    }

    return input;
  }

  private isActionable(state: FighterState): boolean {
    return state === 'idle' || state === 'walk' || state === 'block';
  }

  private updateFighter(f: FighterRuntime, opp: FighterRuntime, input: InputState) {
    f.stateFrame++;
    const spdMult = this.getSpeedMult(f);

    const pressedLeft = input.left && !f.prevLeft;
    const pressedRight = input.right && !f.prevRight;
    const pressedJump = input.up && !f.prevJump;
    const pressedLight = input.light && !f.prevLight;
    const pressedHeavy = input.heavy && !f.prevHeavy;
    const pressedSkill1 = input.skill1 && !f.prevSkill1;
    const pressedSkill2 = input.skill2 && !f.prevSkill2;
    const pressedSummon = input.summon && !f.prevSummon;
    const pressedDomain = input.domain && !f.prevDomain;
    const pressedTransform = input.transform && !f.prevTransform;
    const pressedDash = input.dash && !f.prevDash;
    const pressedExtra = input.extra && !f.prevExtra;

    const onGround = f.y >= GROUND_Y - 0.5;
    if (onGround && (f.state === 'idle' || f.state === 'walk' || f.state === 'block')) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    let doubleTapDash: -1 | 0 | 1 = 0;
    if (pressedLeft) {
      if (f.lastTapDir === -1 && this.globalFrame - f.lastTapTime <= 15) doubleTapDash = -1;
      f.lastTapDir = -1;
      f.lastTapTime = this.globalFrame;
    } else if (pressedRight) {
      if (f.lastTapDir === 1 && this.globalFrame - f.lastTapTime <= 15) doubleTapDash = 1;
      f.lastTapDir = 1;
      f.lastTapTime = this.globalFrame;
    }

    // Trapped in Gojo's Unlimited Void / Itachi's Tsukuyomi / Guard Broken / Ground Stunned!
    if (f.domainStunnedFrames > 0 || f.guardBrokenFrames > 0 || f.groundStunFrames > 0) {
      f.vx *= 0.72;
      f.state = 'hitstun';
      this.applyPhysicsOnly(f);
      this.savePrevInput(f, input);
      return;
    }

    if (f.state === 'hitstun') {
      f.stunFrames--;
      f.vx *= 0.87;
      if (f.stunFrames <= 0 && onGround) {
        f.state = 'idle';
        f.stateFrame = 0;
      }
      this.applyPhysicsOnly(f);
      this.savePrevInput(f, input);
      return;
    }

    if (f.state === 'knockdown') {
      f.vx *= 0.86;
      if (f.stateFrame > 26) {
        f.state = 'getup';
        f.stateFrame = 0;
        f.invulnFrames = 20;
      }
      this.applyPhysicsOnly(f);
      this.savePrevInput(f, input);
      return;
    }

    if (f.state === 'getup') {
      if (f.stateFrame >= 10) {
        f.state = 'idle';
        f.stateFrame = 0;
      }
      this.applyPhysicsOnly(f);
      this.savePrevInput(f, input);
      return;
    }

    if (f.state === 'summonCast' || f.state === 'domainCast' || f.state === 'transform') {
      f.vx *= 0.78;
      if (f.stateFrame >= 22) {
        f.state = onGround ? 'idle' : 'jump';
        f.stateFrame = 0;
      }
      this.applyPhysicsOnly(f);
      this.savePrevInput(f, input);
      return;
    }

    if (f.state === 'dash' || f.state === 'backdash') {
      if (f.stateFrame % 2 === 0) {
        f.afterimages.push({
          x: f.x,
          y: f.y,
          facing: f.facing,
          state: f.state,
          stateFrame: f.stateFrame,
          color: f.formLevel === 2 ? f.config.form2.auraColor : f.config.palette.accent,
          alpha: 0.48,
          formLevel: f.formLevel,
        });
      }
      f.vx *= 0.92;
      if (pressedLight) this.startM1(f, 'm1_1', opp);
      else if (pressedHeavy) this.startM1(f, 'heavy', opp);
      else if (f.stateFrame >= 10) {
        f.state = onGround ? 'idle' : 'jump';
        f.stateFrame = 0;
      }
      this.applyPhysicsOnly(f);
      this.savePrevInput(f, input);
      return;
    }

    // Active combat states with fluid Roblox Battlegrounds chaining!
    if (
      f.state === 'm1_1' ||
      f.state === 'm1_2' ||
      f.state === 'm1_3' ||
      f.state === 'm1_4' ||
      f.state === 'heavy' ||
      f.state === 'airAttack' ||
      f.state === 'skill1' ||
      f.state === 'skill2'
    ) {
      const m = f.config.moves[f.state];
      const total = m.startup + m.active + m.recovery;

      // Fluid 4-hit M1 chaining + instant cancel into Skills / Heavy!
      if (f.state === 'm1_1' || f.state === 'm1_2' || f.state === 'm1_3') {
        const nextMap = { m1_1: 'm1_2', m1_2: 'm1_3', m1_3: 'm1_4' } as const;
        if (pressedLight) f.chainBuffered = nextMap[f.state];
        if (pressedHeavy) f.chainBuffered = 'heavy';
        if (f.stateFrame >= m.startup + 2) {
          if (pressedSkill1 && f.cdSkill1 <= 0) {
            this.startSkill(f, 'skill1');
            this.savePrevInput(f, input);
            return;
          }
          if (pressedSkill2 && f.cdSkill2 <= 0) {
            this.startSkill(f, 'skill2');
            this.savePrevInput(f, input);
            return;
          }
          if (f.attackHasHit && f.chainBuffered) {
            const nxt = f.chainBuffered;
            f.chainBuffered = null;
            this.startM1(f, nxt, opp);
          }
        }
      } else if ((f.state === 'm1_4' || f.state === 'heavy') && f.attackHasHit) {
        if (pressedSkill1 && f.cdSkill1 <= 0) {
          this.startSkill(f, 'skill1');
          this.savePrevInput(f, input);
          return;
        }
        if (pressedSkill2 && f.cdSkill2 <= 0) {
          this.startSkill(f, 'skill2');
          this.savePrevInput(f, input);
          return;
        }
      }

      if (f.state === 'skill1' && f.stateFrame === m.startup) {
        if ((f.isKlmActive && f.config.id === 'naruto') || f.config.id === 'kenjaku' || f.visualVariant === 'mahito_boss') {
          this.fireSkill1(f, opp);
        } else if (this.usesAwakenedKit(f)) {
          this.executeAwakenedMove(f, opp, getAwakenedKit(f.config.id, f.formLevel).skill1);
        } else {
          this.fireSkill1(f, opp);
        }
      }
      if (f.state === 'skill2' && f.stateFrame === m.startup) {
        if ((f.isKlmActive && f.config.id === 'naruto') || f.config.id === 'kenjaku' || f.visualVariant === 'mahito_boss') {
          this.fireSkill2(f, opp);
        } else if (this.usesAwakenedKit(f)) {
          this.executeAwakenedMove(f, opp, getAwakenedKit(f.config.id, f.formLevel).skill2);
        } else {
          this.fireSkill2(f, opp);
        }
      }

      if (f.state !== 'airAttack' && f.state !== 'skill1' && f.state !== 'skill2') {
        f.vx *= 0.8;
      }

      if (f.stateFrame >= total) {
        f.state = onGround ? 'idle' : 'jump';
        f.stateFrame = 0;
        f.chainBuffered = null;
      }

      this.applyPhysicsOnly(f);
      this.savePrevInput(f, input);
      return;
    }

    // Transform / Awaken (`G` / `R`)
    if (pressedTransform) {
      if (this.tryTransform(f)) {
        this.savePrevInput(f, input);
        return;
      }
    }

    // Domain Expansion (`4` / `V`)
    if (pressedDomain && f.cdDomain <= 0) {
      this.castDomain(f, opp);
      this.savePrevInput(f, input);
      return;
    }

    // Extra Ability (`5` / `U`) — unlocked via raids & equipped in Characters
    if (pressedExtra && f.cdExtra <= 0 && f.extraAbility) {
      this.castExtraAbility(f, opp);
      this.savePrevInput(f, input);
      return;
    }

    // Summon Companion (`3` / `C`)
    if (pressedSummon && f.cdSummon <= 0) {
      this.castSummon(f, opp);
      this.savePrevInput(f, input);
      return;
    }

    // Signature Skills (`1` / `2`)
    if (pressedSkill1 && f.cdSkill1 <= 0) {
      this.startSkill(f, 'skill1');
      this.savePrevInput(f, input);
      return;
    }
    if (pressedSkill2 && f.cdSkill2 <= 0) {
      this.startSkill(f, 'skill2');
      this.savePrevInput(f, input);
      return;
    }

    // Active Energy Barrier Block (`F` key)
    if (input.block && onGround) {
      if (f.state !== 'block') {
        f.state = 'block';
        f.stateFrame = 0;
        f.perfectParryFrames = this.getActivePerk(f) === 'parry_master' ? 22 : 12;
      }
      f.vx *= 0.72;
      this.applyPhysicsOnly(f);
      this.savePrevInput(f, input);
      return;
    } else if (f.state === 'block' && !input.block) {
      f.state = 'idle';
      f.stateFrame = 0;
    }

    // M1 & Heavy attacks
    if (onGround && this.isActionable(f.state)) {
      if (pressedHeavy) {
        this.startM1(f, 'heavy', opp);
        this.savePrevInput(f, input);
        return;
      }
      if (pressedLight) {
        this.startM1(f, 'm1_1', opp);
        this.savePrevInput(f, input);
        return;
      }
    } else if (!onGround) {
      if (pressedLight || pressedHeavy) {
        this.startM1(f, 'airAttack', opp);
        this.savePrevInput(f, input);
        return;
      }
    }

    // Flash Step Dash (`Q` / `Shift` / `Space` / double-tap)
    if ((pressedDash || doubleTapDash !== 0) && f.dashCooldown <= 0) {
      const dashDir = doubleTapDash !== 0 ? doubleTapDash : input.left ? -1 : input.right ? 1 : f.facing;
      const isBack = dashDir !== f.facing;
      f.state = isBack ? 'backdash' : 'dash';
      f.stateFrame = 0;
      f.vx = dashDir * f.config.dashSpeed * spdMult;
      f.dashCooldown = 14;
      f.invulnFrames = 8;
      this.spawnDustBurst(f.x, GROUND_Y, -dashDir, 6);
      sound.dash();
      this.savePrevInput(f, input);
      return;
    }

    // Jump & Double Jump (Luffy Gear 5 gets higher floaty bounce!)
    if (pressedJump && f.jumpsLeft > 0) {
      const jumpBoost = this.getActivePerk(f) === 'toon_armor' ? 1.14 : 1;
      f.vy = f.config.jumpForce * jumpBoost * (f.jumpsLeft === 1 ? 0.92 : 1);
      f.jumpsLeft--;
      f.state = 'jump';
      f.stateFrame = 0;
      this.spawnDustBurst(f.x, f.y, 0, 5);
      sound.jump();
      this.savePrevInput(f, input);
      return;
    }

    // Smooth omni movement
    if (onGround) {
      if (input.left) {
        f.vx = -f.config.walkSpeed * spdMult;
        f.state = 'walk';
      } else if (input.right) {
        f.vx = f.config.walkSpeed * spdMult;
        f.state = 'walk';
      } else {
        f.vx *= 0.72;
        if (Math.abs(f.vx) < 0.1) f.vx = 0;
        f.state = 'idle';
      }
    } else {
      if (input.left) f.vx = clamp(f.vx - 0.22, -f.config.walkSpeed * spdMult * 1.3, f.config.walkSpeed * spdMult * 1.3);
      if (input.right) f.vx = clamp(f.vx + 0.22, -f.config.walkSpeed * spdMult * 1.3, f.config.walkSpeed * spdMult * 1.3);
      f.state = 'jump';
    }

    this.applyPhysicsOnly(f);
    this.savePrevInput(f, input);
  }

  private savePrevInput(f: FighterRuntime, input: InputState) {
    f.prevLeft = input.left;
    f.prevRight = input.right;
    f.prevJump = input.up;
    f.prevLight = input.light;
    f.prevHeavy = input.heavy;
    f.prevSkill1 = input.skill1;
    f.prevSkill2 = input.skill2;
    f.prevSummon = input.summon;
    f.prevDomain = input.domain;
    f.prevTransform = input.transform;
    f.prevDash = input.dash;
    f.prevExtra = input.extra;
  }

  private startM1(f: FighterRuntime, move: 'm1_1' | 'm1_2' | 'm1_3' | 'm1_4' | 'heavy' | 'airAttack', opp: FighterRuntime) {
    f.state = move;
    f.stateFrame = 0;
    f.attackHasHit = false;
    f.chainBuffered = null;
    // Snappy Roblox Battlegrounds micro-step lunge toward enemy!
    if (move !== 'airAttack' && Math.abs(opp.x - f.x) < 110) {
      f.facing = opp.x >= f.x ? 1 : -1;
      f.vx = f.facing * (move === 'heavy' || move === 'm1_4' ? 3.8 : 2.6);
    }
    sound.swing(move === 'heavy' || move === 'm1_4');
  }

  private usesAwakenedKit(f: FighterRuntime): boolean {
    if (f.visualVariant === 'mahito_boss') return false;
    return f.formLevel >= 1 || Boolean(f.isPlayingMahoraga);
  }

  private startSkill(f: FighterRuntime, skill: 'skill1' | 'skill2') {
    f.state = skill;
    f.stateFrame = 0;
    f.attackHasHit = false;
    f.chainBuffered = null;
    const cdMult = this.getCooldownMult(f);
    if (f.visualVariant === 'mahito_boss') {
      if (skill === 'skill1') f.cdSkill1 = Math.round(125 * cdMult);
      else f.cdSkill2 = Math.round(155 * cdMult);
    } else if (f.isKlmActive && f.config.id === 'naruto') {
      if (skill === 'skill1') f.cdSkill1 = Math.round(135 * cdMult);
      else f.cdSkill2 = Math.round(190 * cdMult);
    } else if (this.usesAwakenedKit(f)) {
      const spec = getAwakenedKit(f.config.id, f.formLevel)[skill];
      if (skill === 'skill1') f.cdSkill1 = Math.round(spec.cooldownFrames * cdMult);
      else f.cdSkill2 = Math.round(spec.cooldownFrames * cdMult);
      if (
        spec.archetype === 'rush_beatdown' ||
        spec.archetype === 'swap_strike' ||
        spec.archetype === 'counter_stance'
      ) {
        f.invulnFrames = Math.max(f.invulnFrames, 8);
      }
    } else {
      if (skill === 'skill1') f.cdSkill1 = Math.round(f.config.skill1.cooldownFrames * cdMult);
      else f.cdSkill2 = Math.round(f.config.skill2.cooldownFrames * cdMult);
    }
    sound.special();
  }

  private swapMegumiMahoraga(f: FighterRuntime): boolean {
    if (this.swapCooldowns[f.slot] > 0) return false;
    if (!f.baseConfig) f.baseConfig = f.config;
    const toMahoraga = !f.isPlayingMahoraga;
    f.isPlayingMahoraga = toMahoraga;
    f.config = toMahoraga ? MAHORAGA_CONFIG : f.baseConfig;
    f.state = 'transform';
    f.stateFrame = 0;
    f.invulnFrames = 14;
    this.swapCooldowns[f.slot] = 180;
    this.spawnImpactRing(f.x, f.y - 38, '#fde047', 58);
    this.spawnSparks(f.x, f.y - 38, '#fde047', '#ffffff', 20);
    this.setStatus(f, toMahoraga ? 'MAHORAGA!' : 'MEGUMI!', '#fde047', 42);
    this.setCallout(toMahoraga ? 'MAHORAGA' : 'MEGUMI', 'SHADOW SWAP', 'gold', 38);
    this.triggerShake(5, 12);
    sound.superFreeze();
    this.pushHud(true);
    return true;
  }

  private tryTransform(f: FighterRuntime): boolean {
    const bypassLevelGate = this.mode === 'TRAINING' || (this.mode === 'RAID' && f.slot === 1);
    const req1 = getForm1UnlockLevel(f.config.id);
    const req2 = getForm2UnlockLevel(f.config.id);

    if (f.formLevel === 0 && f.awaken >= 50) {
      if (!bypassLevelGate && f.level < req1) {
        this.setStatus(f, `LVL ${req1} FOR ${f.config.form1.shortLabel.toUpperCase()}`, '#fbbf24', 55);
        this.setCallout('FORM LOCKED', `UPGRADE TO LVL ${req1}`, 'gold', 38);
        return false;
      }
      f.awaken = Math.max(0, f.awaken - 50);
      f.formLevel = 1;
      const form = f.config.form1;
      const bonus = form.hpBonus ?? 90;
      const heal = form.healAmount ?? 140;
      f.maxHpCurrent += bonus;
      f.hp = Math.min(f.maxHpCurrent, f.hp + heal);
      f.displayHp = Math.max(f.displayHp, f.hp);
      f.cdSkill1 = 0;
      f.cdSkill2 = 0;
      f.cdSummon = 0;
      f.cdDomain = Math.floor(f.cdDomain * 0.5);
      f.state = 'transform';
      f.stateFrame = 0;
      f.invulnFrames = 38;
      this.setStatus(f, `NEW MOVESET · +${heal} HP`, form.auraBright, 70);
      this.triggerCutIn(f, form.name, `AWAKENED MOVESET UNLOCKED`, form.auraColor, () => {
        this.spawnImpactRing(f.x, f.y - 28, form.auraBright, 48);
        this.spawnSparks(f.x, f.y - 28, form.auraColor, form.auraBright, 20);
        this.triggerShake(6, 16);
        this.pushHud(true);
      });
      return true;
    } else if (f.formLevel === 1 && f.awaken >= 100) {
      if (!bypassLevelGate && f.level < req2) {
        this.setStatus(f, `LVL ${req2} FOR ${f.config.form2.shortLabel.toUpperCase()}`, '#fb7185', 55);
        this.setCallout('FINAL FORM LOCKED', `UPGRADE TO LVL ${req2}`, 'crimson', 38);
        return false;
      }
      f.awaken = 0;
      f.formLevel = 2;
      const form = f.config.form2;
      const bonus = form.hpBonus ?? 180;
      const heal = form.healAmount ?? 250;
      f.maxHpCurrent += bonus;
      f.hp = Math.min(f.maxHpCurrent, f.hp + heal);
      f.displayHp = Math.max(f.displayHp, f.hp);
      f.cdSkill1 = 0;
      f.cdSkill2 = 0;
      f.cdSummon = 0;
      f.cdDomain = Math.floor(f.cdDomain * 0.25);
      f.state = 'transform';
      f.stateFrame = 0;
      f.invulnFrames = 48;

      this.setStatus(f, `FINAL MOVESET · +${heal} HP`, form.auraBright, 70);
      this.triggerCutIn(f, form.name, `FINAL FORM MOVESET UNLOCKED`, form.auraColor, () => {
        this.spawnImpactRing(f.x, f.y - 28, form.auraBright, 68);
        this.spawnSparks(f.x, f.y - 28, form.auraColor, form.auraBright, 28);
        this.triggerShake(8, 22);
        this.pushHud(true);
      });
      return true;
    } else if (f.formLevel === 2 && f.awaken >= 100 && this.hasKlmFormAvailable(f)) {
      // 3rd Transformation: Kurama Link Mode (Extra Final Form)!
      f.awaken = 0;
      f.formLevel = 3;
      f.isKlmActive = true;
      const bonus = 220;
      const heal = 320;
      f.maxHpCurrent += bonus;
      f.hp = Math.min(f.maxHpCurrent, f.hp + heal);
      f.displayHp = Math.max(f.displayHp, f.hp);
      f.cdSkill1 = 0;
      f.cdSkill2 = 0;
      f.cdSummon = 0;
      f.cdDomain = 0;
      f.state = 'transform';
      f.stateFrame = 0;
      f.invulnFrames = 56;
      f.adaptBuffFrames = Math.max(f.adaptBuffFrames, 120);
      this.screenFlashAlpha = 0.78;
      this.screenFlashColor = '#fef08a';
      sound.superFreeze();
      this.setStatus(f, `KURAMA LINK MODE · +${heal} HP`, '#fde047', 85);
      this.triggerCutIn(f, 'KURAMA LINK MODE', '3RD FINAL FORM · NINE-TAILS UNLEASHED', '#facc15', () => {
        this.spawnImpactRing(f.x, f.y - 32, '#fde047', 88);
        this.spawnImpactRing(f.x, f.y - 32, '#f97316', 64);
        this.spawnSparks(f.x, f.y - 32, '#fef9c3', '#f59e0b', 36);
        this.triggerShake(10, 26);
        this.pushHud(true);
      });
      return true;
    }
    return false;
  }

  private dealSequenceDamage(
    attacker: FighterRuntime,
    target: FighterRuntime,
    rawDmg: number,
    chip: number,
    guardDrain: number,
    knockX: number,
    knockY: number,
    hitstun: number,
    color: string,
    big = false
  ): boolean {
    if (target.hp <= 0) return false;
    const isBlocked = target.state === 'block' && !this.activeSequence?.hasHit && target.guardBrokenFrames <= 0;
    if (isBlocked) {
      target.guardHp = Math.max(0, target.guardHp - guardDrain);
      if (target.guardHp <= 0) {
        target.guardBrokenFrames = 56;
        target.stunFrames = 56;
        target.state = 'hitstun';
        this.spawnImpactRing(target.x, target.y - 30, '#fb7185', 56);
        this.setStatus(target, 'GUARD BREAK!', '#fb7185', 58);
        this.setCallout('GUARD BREAK!', target.config.name, 'crimson', 38);
        sound.domainShatter();
      } else {
        target.hp = Math.max(0, target.hp - chip);
        attacker.damageDealtMatch += chip;
        this.spawnDamagePopup(target.x, target.y - 42, `-${chip}`, '#bae6fd', false);
        this.spawnSparks(target.x, target.y - 30, '#38bdf8', '#ffffff', 8);
        sound.block();
        return false;
      }
    }
    let dmg = rawDmg;
    if (!this.isBuffsNullified(target) && this.getActivePerk(target) === 'adapt_armor') {
      dmg = Math.round(dmg * 0.78);
    }
    if (!this.isBuffsNullified(target) && target.adaptBuffFrames > 0) {
      dmg = Math.round(dmg * 0.58);
    }
    if (!this.isBuffsNullified(target) && this.getActivePerk(target) === 'toon_armor') {
      dmg = Math.round(dmg * 0.74);
    }
    dmg = Math.max(1, dmg);
    target.hp = Math.max(0, target.hp - dmg);
    target.flashFrames = big ? 7 : 3;
    target.vx = knockX;
    target.vy = knockY;
    target.stunFrames = Math.max(target.stunFrames, hitstun);
    attacker.damageDealtMatch += dmg;
    attacker.comboCount++;
    attacker.comboDamage += dmg;
    attacker.comboTimer = 85;
    if (attacker.comboCount > attacker.maxComboMatch) {
      attacker.maxComboMatch = attacker.comboCount;
    }
    if (!this.isBuffsNullified(attacker) && this.getActivePerk(attacker) === 'lifesteal' && !this.isHealingBlocked(attacker)) {
      attacker.hp = Math.min(attacker.maxHpCurrent, attacker.hp + Math.round(dmg * 0.18));
    }
    attacker.awaken = Math.min(MAX_AWAKEN, attacker.awaken + (big ? 4 : 0.8));
    target.awaken = Math.min(MAX_AWAKEN, target.awaken + (big ? 5 : 1.1));
    this.spawnDamagePopup(
      target.x + (Math.random() - 0.5) * 14,
      target.y - 38 - Math.random() * 14,
      `-${dmg}${big ? '!' : ''}`,
      color,
      big
    );
    return true;
  }

  private executeAwakenedMove(f: FighterRuntime, opp: FighterRuntime, spec: AwakenedMoveSpec) {
    const dir: 1 | -1 = opp.x >= f.x ? 1 : -1;
    f.facing = dir;
    const mult = this.getDamageMult(f);
    const peakBonus = 0;
    const accent = spec.accent;
    const bright = spec.bright;
    const hitDmg = Math.round(spec.hitDamage * mult);
    const slamDmg = Math.round((spec.slamDamage ?? spec.hitDamage) * mult);
    const stunBonus = 0;
    const guardDrain = spec.guardDrain ?? 35;

    this.setCallout(spec.name.toUpperCase(), f.config.name, 'gold', 30);

    // 1. FULL-MAP RUSH BEATDOWN CHOREOGRAPHY (unique per-fighter ComboStyle!)
    if (spec.archetype === 'rush_beatdown') {
      f.state = 'dash';
      f.stateFrame = 0;
      f.invulnFrames = 38;
      const slamLabels: Record<FighterId, string> = {
        goku: f.formLevel === 2 ? 'UI SHOCK SLAM!' : 'METEOR SLAM!',
        naruto: 'UZUMAKI FINISHER!',
        luffy: 'RED ROC CRASH!',
        ichigo: 'MUGETSU FALL!',
        sasuke: 'CHIDORI DROP!',
        megumi: 'CHIMERA CRUSH!',
        yuta: 'PURE LOVE SLAM!',
        itachi: 'TSUKUYOMI DROP!',
        sukuna: 'WORLD CLEAVE!',
        gojo: 'LIMITLESS SLAM!',
        yuji: 'BLACK FLASH!',
        zoro: 'ASHURA REND!',
        vegeta: 'FINAL CRATER!',
        madara: 'WARLORD SLAM!',
        toji: 'HEAVENLY CRUSH!',
        tanjiro: 'SUN HALO DROP!',
        levi: 'NAPE EXECUTION!',
        saitama: 'SERIOUS CRATER!',
        broly: 'GIGANTIC LARIAT!',
        aizen: 'KYOKA SHATTER!',
        mahoraga: 'DHARMA SMASH!',
        killua: 'KANMURU FLASH!',
        jinwoo: 'ARISE SLAM!',
        rengoku: 'HEART ABLAZE!',
        escanor: 'NOON JUDGMENT!',
        kenjaku: 'WOMB CRUSH!',
        kaguya: 'DIMENSIONAL CRUSH!',
        pain: 'SHINRA TENSEI!',
      };
      this.activeSequence = {
        id: this.nextId++,
        attacker: f.slot,
        target: opp.slot,
        archetype: 'rush_beatdown',
        comboStyle: spec.comboStyle,
        phase: 'dash',
        timer: 44,
        phaseFrame: 0,
        hitIndex: 0,
        flurry1Hits: spec.flurry1Hits ?? 7,
        flurry2Hits: (spec.flurry2Hits ?? 8) + peakBonus,
        hitDamage: hitDmg,
        slamDamage: slamDmg,
        chipDamage: spec.chipDamage,
        guardDrain,
        stunOnEnd: (spec.stunFrames ?? 90) + stunBonus,
        facing: dir,
        color: accent,
        bright,
        title: spec.name,
        anchorX: LOGICAL_WIDTH / 2,
        anchorY: GROUND_Y - 12,
        startX: f.x,
        hasHit: false,
        centerArena: true,
        slamCallout: slamLabels[f.config.id] ?? 'CRUSHING SLAM!',
      };
      this.spawnImpactRing(f.x, f.y - 28, accent, 46);
      this.spawnSparks(f.x, f.y - 28, accent, bright, 16);
      sound.dash();
      this.triggerShake(5, 10);
      return;
    }

    // 1b. REAL PIXEL-ART CLONE ASSAULT (clones sprint in, punch/slash, grab & THROW the opponent!)
    if (spec.archetype === 'clone_assault') {
      f.state = 'summonCast';
      f.stateFrame = 0;
      f.invulnFrames = 14;
      const count = spec.cloneCount ?? 3;
      const variant: CloneVariant = spec.cloneVariant ?? this.getDefaultCloneVariant(f.config.id);
      this.spawnCloneSquad(
        f,
        opp,
        count,
        variant,
        hitDmg,
        slamDmg,
        spec.stunFrames ?? 52,
        accent,
        bright,
        spec.name
      );
      this.spawnImpactRing(f.x, f.y - 28, accent, 52);
      this.spawnSparks(f.x, f.y - 28, accent, bright, 18);
      this.setCallout(spec.name.toUpperCase(), `${count} CLONES`, 'purple', 34);
      sound.superFreeze();
      this.triggerShake(6, 12);
      return;
    }

    // 2. BLINK BEHIND UPPERCUT / BACKSTAB
    if (spec.archetype === 'blink_behind_upper') {
      this.spawnImpactRing(f.x, f.y - 28, accent, 32);
      f.afterimages.push({ x: f.x, y: f.y, facing: f.facing, state: 'dash', stateFrame: 0, color: accent, alpha: 0.9, formLevel: f.formLevel });
      const behindDir: 1 | -1 = opp.facing;
      f.x = clamp(opp.x - behindDir * 24, STAGE_LEFT, STAGE_RIGHT);
      f.y = Math.min(opp.y, GROUND_Y);
      f.facing = behindDir;
      f.state = 'm1_4';
      f.stateFrame = 0;
      f.invulnFrames = 14;
      this.spawnImpactRing(f.x, f.y - 28, bright, 38);
      if (this.dealSequenceDamage(f, opp, hitDmg, spec.chipDamage, guardDrain, behindDir * 2.4, -7.2, spec.stunFrames ?? 22, bright, true)) {
        this.spawnSparks(opp.x, opp.y - 30, accent, bright, 18);
        this.hitstopFrames = 5;
        this.triggerShake(7, 14);
        sound.hit('heavy');
        if ((spec.stunFrames ?? 0) >= 34) {
          opp.groundStunFrames = Math.max(opp.groundStunFrames, spec.stunFrames ?? 34);
          this.setStatus(opp, 'STUNNED!', bright, 42);
        }
      }
      return;
    }

    // 3. AMENOTEJIKARA / CROW POSITION SWAP STRIKE
    if (spec.archetype === 'swap_strike') {
      const oldFx = f.x;
      const oldOx = opp.x;
      this.spawnImpactRing(oldFx, f.y - 28, accent, 38);
      this.spawnImpactRing(oldOx, opp.y - 28, bright, 38);
      f.x = oldOx;
      opp.x = oldFx;
      f.facing = opp.x >= f.x ? 1 : -1;
      opp.facing = f.facing; // Disoriented facing away!
      f.state = 'heavy';
      f.stateFrame = 0;
      f.invulnFrames = 14;
      this.spawnSparks(f.x, f.y - 30, accent, bright, 16);
      this.setStatus(opp, 'SWAPPED!', accent, 36);
      // Immediate lightning/blade follow-up if within stage swap range
      if (Math.abs(f.x - opp.x) < 280) {
        if (this.dealSequenceDamage(f, opp, hitDmg, spec.chipDamage, guardDrain, f.facing * 3.8, -2.5, spec.stunFrames ?? 28, bright, true)) {
          opp.groundStunFrames = Math.max(opp.groundStunFrames, spec.stunFrames ?? 28);
          this.triggerShake(7, 14);
          sound.hit('super');
        }
      }
      return;
    }

    // 4. FULL-MAP YANK / CHAIN PULL -> GUT PUNCH STUN!
    if (spec.archetype === 'pull_punch' || spec.archetype === 'chain_yank') {
      f.state = 'heavy';
      f.stateFrame = 0;
      f.invulnFrames = 12;
      this.activeSequence = {
        id: this.nextId++,
        attacker: f.slot,
        target: opp.slot,
        archetype: spec.archetype,
        phase: 'pull',
        timer: 20,
        phaseFrame: 0,
        hitIndex: 0,
        flurry1Hits: 1,
        flurry2Hits: 0,
        hitDamage: hitDmg,
        slamDamage: 0,
        chipDamage: spec.chipDamage,
        guardDrain,
        stunOnEnd: (spec.stunFrames ?? 38) + stunBonus,
        facing: dir,
        color: accent,
        bright,
        title: spec.name,
        anchorX: clamp(f.x + dir * 28, STAGE_LEFT, STAGE_RIGHT),
        anchorY: GROUND_Y,
        startX: f.x,
        tetherTargetX: opp.x,
        tetherTargetY: opp.y - 26,
        hasHit: true,
      };
      this.spawnSparks(opp.x, opp.y - 26, accent, bright, 14);
      sound.clash();
      this.triggerShake(6, 12);
      return;
    }

    // 5. CURSED SPEECH FREEZE ("DON'T MOVE!")
    if (spec.archetype === 'freeze_shout') {
      f.state = 'summonCast';
      f.stateFrame = 0;
      this.spawnImpactRing(f.x + dir * 24, f.y - 30, accent, 86);
      this.spawnImpactRing(f.x + dir * 24, f.y - 30, bright, 58);
      sound.superFreeze();
      this.triggerShake(8, 18);
      const dist = Math.abs(opp.x - f.x);
      if (dist <= 260) {
        this.dealSequenceDamage(f, opp, hitDmg, spec.chipDamage, guardDrain, 0, 0, spec.stunFrames ?? 96, bright, true);
        opp.groundStunFrames = Math.max(opp.groundStunFrames, (spec.stunFrames ?? 96) + stunBonus);
        opp.vx = 0;
        opp.vy = 0;
        this.setCallout("DON'T MOVE!", 'FROZEN', 'purple', 46);
        this.setStatus(opp, 'FROZEN!', '#f472b6', 64);
        this.spawnImpactRing(opp.x, opp.y - 28, '#f472b6', 44);
      } else {
        this.setCallout('OUT OF RANGE', spec.name.toUpperCase(), 'neutral', 28);
      }
      return;
    }

    // 6. SHADOW DIVE AMBUSH (sink underground -> pop behind!)
    if (spec.archetype === 'shadow_dive') {
      f.invulnFrames = 32;
      f.state = 'dash';
      this.spawnImpactRing(f.x, GROUND_Y, '#020617', 40);
      this.spawnSparks(f.x, GROUND_Y, accent, bright, 14);
      this.activeSequence = {
        id: this.nextId++,
        attacker: f.slot,
        target: opp.slot,
        archetype: 'shadow_dive',
        phase: 'teleport',
        timer: 22,
        phaseFrame: 0,
        hitIndex: 0,
        flurry1Hits: 1,
        flurry2Hits: 0,
        hitDamage: hitDmg,
        slamDamage: 0,
        chipDamage: spec.chipDamage,
        guardDrain,
        stunOnEnd: (spec.stunFrames ?? 30) + stunBonus,
        facing: dir,
        color: accent,
        bright,
        title: spec.name,
        anchorX: opp.x,
        anchorY: GROUND_Y,
        startX: f.x,
        hasHit: true,
      };
      sound.dash();
      return;
    }

    // 7. DOUBLE CROSS-SLASH THROUGH ENEMY
    if (spec.archetype === 'cross_slash') {
      f.state = 'dash';
      f.invulnFrames = 38;
      this.activeSequence = {
        id: this.nextId++,
        attacker: f.slot,
        target: opp.slot,
        archetype: 'cross_slash',
        phase: 'flurry1',
        timer: 40,
        phaseFrame: 0,
        hitIndex: 0,
        flurry1Hits: 2,
        flurry2Hits: 0,
        hitDamage: hitDmg,
        slamDamage: slamDmg,
        chipDamage: spec.chipDamage,
        guardDrain,
        stunOnEnd: (spec.stunFrames ?? 32) + stunBonus,
        facing: dir,
        color: accent,
        bright,
        title: spec.name,
        anchorX: opp.x,
        anchorY: opp.y,
        startX: f.x,
        hasHit: true,
      };
      sound.dash();
      return;
    }

    // 8. FLOOR SHATTER FISSURE WAVE (Sukuna Spiderweb Cleave!)
    if (spec.archetype === 'floor_shatter') {
      f.state = 'heavy';
      this.spawnImpactRing(f.x + dir * 18, GROUND_Y, accent, 48);
      this.triggerShake(10, 20);
      sound.domainShatter();
      for (let i = 0; i < 6; i++) {
        this.spawnSparks(clamp(f.x + dir * (24 + i * 38), STAGE_LEFT, STAGE_RIGHT), GROUND_Y - 4, accent, bright, 6);
      }
      if ((dir === 1 && opp.x >= f.x - 18) || (dir === -1 && opp.x <= f.x + 18)) {
        if (this.dealSequenceDamage(f, opp, hitDmg, spec.chipDamage, guardDrain, dir * 2.2, -7.8, spec.stunFrames ?? 34, bright, true)) {
          opp.groundStunFrames = Math.max(opp.groundStunFrames, spec.stunFrames ?? 34);
          this.spawnImpactRing(opp.x, GROUND_Y, accent, 52);
          this.setStatus(opp, 'SHATTERED!', accent, 44);
        }
      }
      return;
    }

    // 9. FLANK CLONES / LIMBO PINCER (spawns real pixel-art charging + throwing clones!)
    if (spec.archetype === 'flank_clones') {
      f.state = 'summonCast';
      f.stateFrame = 0;
      const variant: CloneVariant = spec.cloneVariant ?? this.getDefaultCloneVariant(f.config.id);
      this.spawnCloneSquad(
        f,
        opp,
        spec.cloneCount ?? 2,
        variant,
        Math.max(16, Math.round(hitDmg * 0.52)),
        slamDmg,
        spec.stunFrames ?? 36,
        accent,
        bright,
        spec.name
      );
      this.spawnImpactRing(f.x, f.y - 28, accent, 38);
      sound.clash();
      this.triggerShake(6, 12);
      return;
    }

    // 10. METEOR / OVERHEAD DIVE SLAM & GRAPPLE SLAM
    if (spec.archetype === 'meteor_slam' || spec.archetype === 'grapple_slam') {
      f.invulnFrames = 26;
      f.state = 'airAttack';
      this.activeSequence = {
        id: this.nextId++,
        attacker: f.slot,
        target: opp.slot,
        archetype: spec.archetype,
        phase: 'slam',
        timer: 26,
        phaseFrame: 0,
        hitIndex: 0,
        flurry1Hits: 1,
        flurry2Hits: 0,
        hitDamage: hitDmg,
        slamDamage: hitDmg,
        chipDamage: spec.chipDamage,
        guardDrain,
        stunOnEnd: (spec.stunFrames ?? 48) + stunBonus,
        facing: dir,
        color: accent,
        bright,
        title: spec.name,
        anchorX: opp.x,
        anchorY: GROUND_Y,
        startX: f.x,
        hasHit: true,
        slamCallout: spec.name.toUpperCase(),
      };
      this.spawnImpactRing(f.x, f.y - 30, accent, 32);
      sound.dash();
      return;
    }

    // 11. WHIRLWIND PULL VORTEX (Zoro Dragon Twister / Ichigo Moon Fang / Mahoraga Cyclone)
    if (spec.archetype === 'whirlwind_pull') {
      f.invulnFrames = 26;
      f.state = 'heavy';
      this.activeSequence = {
        id: this.nextId++,
        attacker: f.slot,
        target: opp.slot,
        archetype: 'whirlwind_pull',
        phase: 'flurry1',
        timer: 32,
        phaseFrame: 0,
        hitIndex: 0,
        flurry1Hits: spec.flurry1Hits ?? 4,
        flurry2Hits: 0,
        hitDamage: hitDmg,
        slamDamage: slamDmg,
        chipDamage: spec.chipDamage,
        guardDrain,
        stunOnEnd: spec.stunFrames ?? 20,
        facing: dir,
        color: accent,
        bright,
        title: spec.name,
        anchorX: f.x,
        anchorY: GROUND_Y,
        startX: f.x,
        hasHit: true,
      };
      this.spawnImpactRing(f.x, f.y - 26, accent, 52);
      sound.special();
      return;
    }

    // 12. COUNTER STANCE (UI Counter, Hakai, Bankai Parry, Enma Parry, Gunbai, Manji Kick, Apex!)
    if (spec.archetype === 'counter_stance') {
      f.state = 'block';
      f.stateFrame = 0;
      f.counterFrames = 44;
      f.counterColor = accent;
      f.counterDmg = hitDmg;
      f.counterTitle = spec.name;
      f.perfectParryFrames = 0;
      this.spawnImpactRing(f.x, f.y - 28, accent, 42);
      this.setStatus(f, 'COUNTER READY', bright, 44);
      sound.block();
      return;
    }

    // 13. TIME-STOP MULTI-SLASH (World Slash, Silent Abyss, Hellfire Sever, Tsukuyomi Cuts, Love Executions!)
    if (spec.archetype === 'time_stop_slashes') {
      f.invulnFrames = 48;
      f.state = 'heavy';
      this.activeSequence = {
        id: this.nextId++,
        attacker: f.slot,
        target: opp.slot,
        archetype: 'time_stop_slashes',
        phase: 'flurry1',
        timer: 44,
        phaseFrame: 0,
        hitIndex: 0,
        flurry1Hits: spec.flurry1Hits ?? 6,
        flurry2Hits: 0,
        hitDamage: hitDmg,
        slamDamage: slamDmg,
        chipDamage: spec.chipDamage,
        guardDrain,
        stunOnEnd: (spec.stunFrames ?? 52) + stunBonus,
        facing: dir,
        color: accent,
        bright,
        title: spec.name,
        anchorX: opp.x,
        anchorY: opp.y - 28,
        startX: f.x,
        hasHit: true,
      };
      sound.superFreeze();
      this.screenFlashAlpha = 0.35;
      this.screenFlashColor = '#090612';
      return;
    }

    // 14. WALL-TO-WALL PINBALL BOUNCE (Luffy Dawn Pinball / Yuji Soul Pinball!)
    if (spec.archetype === 'bounce_pinball') {
      f.invulnFrames = 48;
      f.state = 'heavy';
      this.activeSequence = {
        id: this.nextId++,
        attacker: f.slot,
        target: opp.slot,
        archetype: 'bounce_pinball',
        phase: 'flurry1',
        timer: 54,
        phaseFrame: 0,
        hitIndex: 0,
        flurry1Hits: 2,
        flurry2Hits: 0,
        hitDamage: hitDmg,
        slamDamage: slamDmg,
        chipDamage: spec.chipDamage,
        guardDrain,
        stunOnEnd: (spec.stunFrames ?? 54) + stunBonus,
        facing: dir,
        color: accent,
        bright,
        title: spec.name,
        anchorX: opp.x,
        anchorY: opp.y,
        startX: f.x,
        hasHit: true,
      };
      sound.hit('heavy');
      this.triggerShake(8, 14);
      return;
    }

    // 15. PROJECTILE-REFLECTING REPULSE (Reversal Red, Shinra Tensei, Baryon Pulse, God Repulse!)
    if (spec.archetype === 'push_repulse') {
      f.state = 'heavy';
      f.invulnFrames = 18;
      // Reflect every enemy projectile straight back!
      let reflected = 0;
      for (const p of this.projectiles) {
        if (p.owner !== f.slot) {
          p.owner = f.slot;
          p.vx = -p.vx * 1.45;
          p.vy = -p.vy;
          p.color = accent;
          p.brightColor = bright;
          p.hasHit = false;
          reflected++;
        }
      }
      this.spawnImpactRing(f.x, f.y - 28, accent, 96);
      this.spawnImpactRing(f.x, f.y - 28, bright, 68);
      this.spawnSparks(f.x, f.y - 28, accent, bright, 24);
      this.screenFlashAlpha = 0.42;
      this.screenFlashColor = bright;
      this.triggerShake(11, 20);
      sound.domainShatter();
      if (reflected > 0) this.setCallout('REFLECTED!', `${reflected} PROJECTILE`, 'ice', 34);
      const dist = Math.abs(opp.x - f.x);
      if (dist <= 200) {
        if (this.dealSequenceDamage(f, opp, hitDmg, spec.chipDamage, guardDrain, dir * 11.5, -3.2, spec.stunFrames ?? 36, bright, true)) {
          opp.groundStunFrames = Math.max(opp.groundStunFrames, spec.stunFrames ?? 36);
          this.setStatus(opp, 'REPULSED!', accent, 42);
        }
      }
      return;
    }

    // 16. HOLLOW PURPLE ERASURE ORB (Gojo Form 2!)
    if (spec.archetype === 'hollow_nuke') {
      f.state = 'skill2';
      f.invulnFrames = 22;
      this.projectiles = this.projectiles.filter((p) => p.owner === f.slot);
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'orb',
        x: f.x + dir * 32,
        y: f.y - 30,
        originX: f.x,
        originY: f.y - 30,
        vx: dir * 6.8,
        vy: 0,
        w: 66,
        h: 66,
        damage: Math.round(hitDmg * 0.48),
        chipDamage: spec.chipDamage,
        knockbackX: dir * 7.8,
        knockbackY: -3.2,
        hitstun: 34,
        life: 84,
        maxLife: 84,
        color: '#a855f7',
        brightColor: '#f5f3ff',
        hasHit: false,
        multiHit: true,
        frame: 0,
      });
      this.spawnImpactRing(f.x + dir * 26, f.y - 30, '#38bdf8', 56);
      this.spawnImpactRing(f.x + dir * 26, f.y - 30, '#ef4444', 44);
      this.screenFlashAlpha = 0.56;
      this.screenFlashColor = '#c084fc';
      this.triggerShake(13, 24);
      sound.domainShatter();
      return;
    }

    // 17. HEAL BURST (Six Paths Heal, Liberation Drums, RCE Refresh, Kaioken Surge!)
    if (spec.archetype === 'heal_burst') {
      f.state = 'transform';
      f.invulnFrames = 22;
      f.domainSlowFrames = 0;
      const healAmt = this.isHealingBlocked(f) ? 0 : (spec.healAmount ?? 150);
      if (healAmt > 0) {
        f.hp = Math.min(f.maxHpCurrent, f.hp + healAmt);
        f.displayHp = Math.max(f.displayHp, f.hp);
        this.spawnDamagePopup(f.x, f.y - 54, `+${healAmt} HP`, '#4ade80', true);
        this.setStatus(f, `HEALED +${healAmt}`, '#4ade80', 54);
      } else {
        this.setStatus(f, 'HEAL BLOCKED', '#fbbf24', 48);
      }
      this.spawnImpactRing(f.x, f.y - 28, '#4ade80', 64);
      this.spawnImpactRing(f.x, f.y - 28, bright, 46);
      this.spawnSparks(f.x, f.y - 28, '#4ade80', bright, 18);
      sound.superFreeze();
      if (hitDmg > 0 && Math.abs(opp.x - f.x) < 120) {
        this.dealSequenceDamage(f, opp, hitDmg, spec.chipDamage, guardDrain, dir * 6.8, -2.5, 22, bright, false);
      }
      return;
    }

    // 18. GATLING BARRAGE (Luffy Jet Gatling, Vegeta Volley, Sukuna Dismantle Net, Yuji BF Chain!)
    if (spec.archetype === 'gatling_barrage') {
      f.invulnFrames = 28;
      f.state = 'heavy';
      this.activeSequence = {
        id: this.nextId++,
        attacker: f.slot,
        target: opp.slot,
        archetype: 'gatling_barrage',
        phase: 'flurry1',
        timer: 42,
        phaseFrame: 0,
        hitIndex: 0,
        flurry1Hits: spec.flurry1Hits ?? 6,
        flurry2Hits: 0,
        hitDamage: hitDmg,
        slamDamage: slamDmg,
        chipDamage: spec.chipDamage,
        guardDrain,
        stunOnEnd: (spec.stunFrames ?? 22) + stunBonus,
        facing: dir,
        color: accent,
        bright,
        title: spec.name,
        anchorX: f.x,
        anchorY: f.y,
        startX: f.x,
        hasHit: true,
      };
      sound.special();
      return;
    }

    // 19. GRAVITY CRUSH (Chibaku Tensei, Tengai Shinsei, Maximum Blue, Destroyer Orb, Abyss Sink!)
    if (spec.archetype === 'gravity_crush') {
      f.invulnFrames = 44;
      f.state = 'summonCast';
      this.activeSequence = {
        id: this.nextId++,
        attacker: f.slot,
        target: opp.slot,
        archetype: 'gravity_crush',
        phase: 'pull',
        timer: 48,
        phaseFrame: 0,
        hitIndex: 0,
        flurry1Hits: 1,
        flurry2Hits: 0,
        hitDamage: hitDmg,
        slamDamage: hitDmg,
        chipDamage: spec.chipDamage,
        guardDrain,
        stunOnEnd: (spec.stunFrames ?? 54) + stunBonus,
        facing: dir,
        color: accent,
        bright,
        title: spec.name,
        anchorX: opp.x,
        anchorY: GROUND_Y - 76,
        startX: f.x,
        hasHit: true,
      };
      sound.superFreeze();
      this.spawnImpactRing(opp.x, opp.y - 30, accent, 54);
      return;
    }

    // 20. DASH GRAB & WALL DRAG (Galick Wall Ram, Face-Drag Cleave, Wall Skewer, Rika Drag!)
    if (spec.archetype === 'dash_grab_drag') {
      f.invulnFrames = 36;
      f.state = 'dash';
      this.activeSequence = {
        id: this.nextId++,
        attacker: f.slot,
        target: opp.slot,
        archetype: 'dash_grab_drag',
        phase: 'dash',
        timer: 34,
        phaseFrame: 0,
        hitIndex: 0,
        flurry1Hits: 1,
        flurry2Hits: 0,
        hitDamage: hitDmg,
        slamDamage: hitDmg,
        chipDamage: spec.chipDamage,
        guardDrain,
        stunOnEnd: (spec.stunFrames ?? 46) + stunBonus,
        facing: dir,
        color: accent,
        bright,
        title: spec.name,
        anchorX: dir === 1 ? STAGE_RIGHT - 18 : STAGE_LEFT + 18,
        anchorY: GROUND_Y,
        startX: f.x,
        hasHit: false,
      };
      sound.dash();
      this.triggerShake(6, 12);
      return;
    }

    // 21. DIVERGENT FIST DELAYED BLACK FLASH (Yuji!)
    if (spec.archetype === 'black_flash_timing') {
      f.x = clamp(opp.x - dir * 24, STAGE_LEFT, STAGE_RIGHT);
      f.state = 'heavy';
      this.spawnImpactRing(opp.x, opp.y - 28, '#fb7185', 38);
      if (this.dealSequenceDamage(f, opp, hitDmg, spec.chipDamage, guardDrain, dir * 2.5, -1.6, 28, '#fecdd3', false)) {
        opp.delayedHitFrames = 22;
        opp.delayedHitDmg = slamDmg;
        opp.delayedHitOwner = f.slot;
        opp.delayedHitColor = accent;
        this.setStatus(opp, 'CHARGED!', '#e11d48', 22);
      }
      sound.hit('heavy');
      this.triggerShake(7, 12);
      return;
    }

    // 22. AMATERASU BLACK-FLAME BURN (Sasuke / Itachi!)
    if (spec.archetype === 'amaterasu_burn') {
      f.state = 'skill1';
      this.spawnImpactRing(opp.x, opp.y - 28, '#09090b', 50);
      this.spawnImpactRing(opp.x, opp.y - 28, '#f97316', 36);
      this.spawnSparks(opp.x, opp.y - 28, '#09090b', '#f97316', 22);
      sound.domainShatter();
      this.triggerShake(8, 14);
      this.dealSequenceDamage(f, opp, hitDmg, spec.chipDamage, guardDrain, 0, -1.5, spec.stunFrames ?? 22, '#fb923c', true);
      opp.burnFrames = 165; // 5 burn ticks!
      opp.burnOwner = f.slot;
      this.setStatus(opp, 'AMATERASU BURN', '#f97316', 64);
      return;
    }

    // 23. MULTI-ANGLE TELEPORT SLASHES (Zoro Ashura, Ichigo Hollow Flash, Toji Zero-CE, Naruto Baryon!)
    if (spec.archetype === 'teleport_chain_strikes') {
      f.invulnFrames = 46;
      f.state = 'dash';
      this.activeSequence = {
        id: this.nextId++,
        attacker: f.slot,
        target: opp.slot,
        archetype: 'teleport_chain_strikes',
        phase: 'flurry1',
        timer: 44,
        phaseFrame: 0,
        hitIndex: 0,
        flurry1Hits: spec.flurry1Hits ?? 5,
        flurry2Hits: 0,
        hitDamage: hitDmg,
        slamDamage: slamDmg,
        chipDamage: spec.chipDamage,
        guardDrain,
        stunOnEnd: (spec.stunFrames ?? 44) + stunBonus,
        facing: dir,
        color: accent,
        bright,
        title: spec.name,
        anchorX: opp.x,
        anchorY: opp.y,
        startX: f.x,
        hasHit: true,
      };
      sound.dash();
      return;
    }

    // 24. MEGUMI 3-BEAST SHADOW PACK (Dog -> Toad -> Nue!)
    if (spec.archetype === 'shadow_pack') {
      f.invulnFrames = 38;
      f.state = 'summonCast';
      this.activeSequence = {
        id: this.nextId++,
        attacker: f.slot,
        target: opp.slot,
        archetype: 'shadow_pack',
        phase: 'flurry1',
        timer: 42,
        phaseFrame: 0,
        hitIndex: 0,
        flurry1Hits: 3,
        flurry2Hits: 0,
        hitDamage: hitDmg,
        slamDamage: slamDmg,
        chipDamage: spec.chipDamage,
        guardDrain,
        stunOnEnd: (spec.stunFrames ?? 36) + stunBonus,
        facing: dir,
        color: accent,
        bright,
        title: spec.name,
        anchorX: opp.x,
        anchorY: opp.y,
        startX: f.x,
        hasHit: true,
      };
      sound.special();
      return;
    }

    // 25. WEAPON THROW BOOMERANG RECALL (Zangetsu, Phoenix, Truth-Seeker, Shuriken, Gunbai, Chain Blade!)
    if (spec.archetype === 'weapon_throw_recall') {
      f.invulnFrames = 14;
      f.state = 'heavy';
      this.activeSequence = {
        id: this.nextId++,
        attacker: f.slot,
        target: opp.slot,
        archetype: 'weapon_throw_recall',
        phase: 'flurry1',
        timer: 38,
        phaseFrame: 0,
        hitIndex: 0,
        flurry1Hits: 2,
        flurry2Hits: 0,
        hitDamage: hitDmg,
        slamDamage: slamDmg,
        chipDamage: spec.chipDamage,
        guardDrain,
        stunOnEnd: (spec.stunFrames ?? 26) + stunBonus,
        facing: dir,
        color: accent,
        bright,
        title: spec.name,
        anchorX: clamp(f.x + dir * 210, STAGE_LEFT, STAGE_RIGHT),
        anchorY: f.y - 26,
        startX: f.x,
        hasHit: true,
      };
      sound.swing(true);
      return;
    }

    // 26. DOUBLE FLOOR SEISMIC STOMP (Luffy Gigant Stomp, Madara Truth Quake, Mahoraga World Shaker!)
    if (spec.archetype === 'giant_mode_stomp') {
      f.invulnFrames = 32;
      f.state = 'airAttack';
      this.activeSequence = {
        id: this.nextId++,
        attacker: f.slot,
        target: opp.slot,
        archetype: 'giant_mode_stomp',
        phase: 'slam',
        timer: 38,
        phaseFrame: 0,
        hitIndex: 0,
        flurry1Hits: 2,
        flurry2Hits: 0,
        hitDamage: hitDmg,
        slamDamage: slamDmg,
        chipDamage: spec.chipDamage,
        guardDrain,
        stunOnEnd: (spec.stunFrames ?? 48) + stunBonus,
        facing: dir,
        color: accent,
        bright,
        title: spec.name,
        anchorX: f.x,
        anchorY: GROUND_Y,
        startX: f.x,
        hasHit: true,
      };
      sound.dash();
    }
  }

  private updateActiveSequence() {
    const seq = this.activeSequence;
    if (!seq) return;
    const f = this.fighters[seq.attacker];
    const opp = this.fighters[seq.target];
    seq.phaseFrame++;
    seq.timer--;

    // Safety bailout if someone gets KO'd or Void-locked by domain
    if (f.hp <= 0 || opp.hp <= 0) {
      this.activeSequence = null;
      return;
    }

    // ─── FULL-MAP RUSH BEATDOWN CHOREOGRAPHY ───
    if (seq.archetype === 'rush_beatdown') {
      if (seq.phase === 'dash') {
        // Rocket across the entire map leaving afterimages & wind burst!
        f.x = clamp(f.x + seq.facing * 14.5, STAGE_LEFT, STAGE_RIGHT);
        f.state = 'dash';
        f.invulnFrames = 20;
        if (seq.phaseFrame % 2 === 0) {
          f.afterimages.push({
            x: f.x,
            y: f.y,
            facing: seq.facing,
            state: 'dash',
            stateFrame: seq.phaseFrame,
            color: seq.color,
            alpha: 0.85,
            formLevel: f.formLevel,
          });
          this.spawnSparks(f.x - seq.facing * 10, f.y - 26, seq.color, seq.bright, 2);
        }
        // Check contact with opponent across the whole arena!
        if (Math.abs(f.x - opp.x) <= 38 && Math.abs(f.y - opp.y) <= 64) {
          // Hit! Break low guards or lock straight on
          if (opp.state === 'block' && opp.guardHp > seq.guardDrain) {
            opp.guardHp = Math.max(0, opp.guardHp - seq.guardDrain);
            this.spawnSparks(opp.x, opp.y - 30, '#38bdf8', '#ffffff', 12);
            sound.block();
            f.vx = -seq.facing * 4;
            f.state = 'idle';
            this.setStatus(opp, 'GUARDED RUSH', '#38bdf8', 32);
            this.activeSequence = null;
            return;
          }
          if (opp.state === 'block') {
            opp.guardHp = 0;
            opp.guardBrokenFrames = 40;
            this.setCallout('GUARD BREAK!', opp.config.name, 'crimson', 34);
            sound.domainShatter();
          }
          seq.hasHit = true;
          seq.phase = 'pull';
          seq.phaseFrame = 0;
          seq.timer = 14;
          seq.anchorX = LOGICAL_WIDTH / 2;
          seq.anchorY = GROUND_Y - 14;
          this.hitstopFrames = 5;
          this.screenFlashAlpha = 0.42;
          this.screenFlashColor = seq.bright;
          this.spawnImpactRing(opp.x, opp.y - 30, seq.bright, 58);
          this.spawnSparks(opp.x, opp.y - 30, seq.color, seq.bright, 20);
          sound.hit('super');
          this.triggerShake(9, 16);
          return;
        }
        // Whiffed into wall or timeout
        if (seq.timer <= 0 || (seq.facing === 1 && f.x >= STAGE_RIGHT - 4) || (seq.facing === -1 && f.x <= STAGE_LEFT + 4)) {
          f.state = 'idle';
          f.vx = 0;
          this.activeSequence = null;
        }
        return;
      }

      if (seq.phase === 'pull') {
        // Snap/drag both fighters dramatically right into the MIDDLE of the map!
        const cx = seq.anchorX;
        const targetOppX = clamp(cx + seq.facing * 12, STAGE_LEFT + 40, STAGE_RIGHT - 40);
        const targetFX = clamp(targetOppX - seq.facing * 26, STAGE_LEFT + 20, STAGE_RIGHT - 20);
        opp.x += (targetOppX - opp.x) * 0.34;
        opp.y += (seq.anchorY - opp.y) * 0.34;
        f.x += (targetFX - f.x) * 0.34;
        f.y += (seq.anchorY - f.y) * 0.34;
        f.facing = seq.facing;
        opp.facing = (seq.facing * -1) as 1 | -1;
        f.state = 'm1_1';
        opp.state = 'hitstun';
        opp.vx = 0;
        opp.vy = 0;
        if (seq.phaseFrame % 3 === 0) {
          f.afterimages.push({ x: f.x, y: f.y, facing: f.facing, state: 'dash', stateFrame: 0, color: seq.color, alpha: 0.7, formLevel: f.formLevel });
        }
        if (seq.phaseFrame >= 12) {
          seq.phase = 'flurry1';
          seq.phaseFrame = 0;
          seq.hitIndex = 0;
          f.x = targetFX;
          opp.x = targetOppX;
          this.setCallout('COMBO RUSH!', seq.title.toUpperCase(), 'gold', 30);
        }
        return;
      }

      const isSlashCombo =
        seq.comboStyle === 'bankai_cross' ||
        seq.comboStyle === 'ashura_blitz' ||
        seq.comboStyle === 'sun_halo_rush' ||
        seq.comboStyle === 'ackerman_tempest' ||
        seq.comboStyle === 'malevolent_cleave' ||
        seq.comboStyle === 'crow_eclipse' ||
        seq.comboStyle === 'pure_love' ||
        seq.comboStyle === 'kyoka_execution' ||
        seq.comboStyle === 'zero_ce_assault' ||
        seq.comboStyle === 'dharma_rampage';

      if (seq.phase === 'flurry1') {
        // Rapid front punching/slashing combo in the center of the arena!
        f.invulnFrames = 14;
        opp.state = 'hitstun';
        opp.vx = 0;
        opp.vy = 0;
        const step = seq.comboStyle === 'serious_combo' || seq.comboStyle === 'broly_lariat' ? 6 : 5;
        if (seq.phaseFrame % step === 1 && seq.hitIndex < seq.flurry1Hits) {
          const states: FighterState[] = ['m1_1', 'm1_2', 'm1_3', 'm1_4'];
          f.state = states[seq.hitIndex % 4];
          f.stateFrame = 3;
          f.x = opp.x - seq.facing * (20 + (seq.hitIndex % 2) * 6);
          if (seq.comboStyle === 'ackerman_tempest' || seq.comboStyle === 'sun_halo_rush') {
            f.y = Math.max(GROUND_Y - 34, opp.y - (seq.hitIndex % 3) * 8);
          }
          this.dealSequenceDamage(f, opp, seq.hitDamage, 4, 0, 0, 0, 18, seq.bright, false);
          this.spawnSparks(opp.x - seq.facing * 6, opp.y - 22 - (seq.hitIndex % 3) * 8, seq.color, seq.bright, 9);
          this.spawnImpactRing(opp.x - seq.facing * 4, opp.y - 26, seq.color, seq.comboStyle === 'serious_combo' ? 32 : 20 + (seq.hitIndex % 3) * 6);
          if (isSlashCombo) {
            const ang = (seq.hitIndex * 0.85) + (seq.hitIndex % 2 === 0 ? 0.35 : -0.45);
            const len = 54 + (seq.hitIndex % 3) * 14;
            this.timeSlashLines.push({
              x1: opp.x - Math.cos(ang) * len,
              y1: opp.y - 28 - Math.sin(ang) * len * 0.65,
              x2: opp.x + Math.cos(ang) * len,
              y2: opp.y - 28 + Math.sin(ang) * len * 0.65,
              color: seq.color,
              bright: seq.bright,
              life: 12,
              maxLife: 12,
            });
          }
          sound.hit(seq.hitIndex % 3 === 0 ? 'heavy' : 'light');
          this.triggerShake(seq.comboStyle === 'broly_lariat' ? 6 : 4, 6);
          seq.hitIndex++;
        }
        if (seq.hitIndex >= seq.flurry1Hits && seq.phaseFrame >= seq.flurry1Hits * step + 4) {
          seq.phase = 'teleport';
          seq.phaseFrame = 0;
        }
        return;
      }

      if (seq.phase === 'teleport') {
        // Flash-vanish & Instant Transmission BEHIND (or above for aerial styles!)
        if (seq.phaseFrame === 1) {
          f.afterimages.push({ x: f.x, y: f.y, facing: f.facing, state: 'm1_4', stateFrame: 0, color: seq.bright, alpha: 0.95, formLevel: f.formLevel });
          this.spawnImpactRing(f.x, f.y - 28, seq.bright, 44);
          seq.facing = (seq.facing * -1) as 1 | -1;
          f.x = clamp(opp.x - seq.facing * 24, STAGE_LEFT + 16, STAGE_RIGHT - 16);
          f.y =
            seq.comboStyle === 'sun_halo_rush' || seq.comboStyle === 'ackerman_tempest' || seq.comboStyle === 'haki_gatling'
              ? Math.max(GROUND_Y - 38, opp.y - 22)
              : opp.y - 4;
          f.facing = seq.facing;
          if (seq.comboStyle === 'uzumaki_barrage' || seq.comboStyle === 'crow_eclipse' || seq.comboStyle === 'kyoka_execution') {
            // Brief helper clone flash strike during the combo transition!
            const variant = this.getDefaultCloneVariant(f.config.id);
            this.clones.push({
              id: this.nextId++,
              owner: f.slot,
              target: opp.slot,
              fighterId: f.config.id,
              x: clamp(opp.x + seq.facing * 42, STAGE_LEFT, STAGE_RIGHT),
              y: opp.y,
              vx: -seq.facing * 6,
              vy: 0,
              facing: (seq.facing * -1) as 1 | -1,
              state: 'm1_4',
              stateFrame: 2,
              formLevel: f.formLevel,
              variant,
              role: 'puncher',
              phase: 'punch',
              color: seq.color,
              bright: seq.bright,
              alpha: 0.9,
              life: 28,
              maxLife: 28,
              delayFrames: 0,
              hitsLeft: 1,
              hitCooldown: 4,
              damage: Math.round(seq.hitDamage * 1.1),
              slamDamage: 0,
              stunFrames: 18,
              hasThrown: false,
              poofTimer: 0,
              throwDir: seq.facing,
            });
          }
          this.spawnImpactRing(f.x, f.y - 28, seq.color, 46);
          this.spawnSparks(f.x, f.y - 28, seq.bright, '#ffffff', 14);
          sound.dash();
          const warpLabels: Partial<Record<ComboStyle, string>> = {
            kyoka_execution: 'SHATTER!',
            black_flash_barrage: 'SPARKS OF BLACK!',
            limitless_beatdown: 'BLUE BLINK!',
            malevolent_cleave: 'CLEAVE!',
            zero_ce_assault: 'VANISHED!',
            serious_combo: 'SIDE-HOP!',
          };
          this.setStatus(f, (seq.comboStyle && warpLabels[seq.comboStyle]) || 'BEHIND YOU!', seq.bright, 28);
        }
        opp.state = 'hitstun';
        if (seq.phaseFrame >= 10) {
          seq.phase = 'flurry2';
          seq.phaseFrame = 0;
          seq.hitIndex = 0;
        }
        return;
      }

      if (seq.phase === 'flurry2') {
        // Even FASTER barrage from behind dealing heavy damage!
        f.invulnFrames = 14;
        opp.state = 'hitstun';
        opp.vx = 0;
        opp.vy = 0;
        if (seq.phaseFrame % 4 === 1 && seq.hitIndex < seq.flurry2Hits) {
          const states: FighterState[] = ['m1_2', 'm1_3', 'm1_1', 'm1_4'];
          f.state = states[seq.hitIndex % 4];
          f.stateFrame = 3;
          // Rapid cross-sides blitz for ultra-fast sword/clone styles
          if (seq.comboStyle === 'ashura_blitz' || seq.comboStyle === 'ackerman_tempest' || seq.comboStyle === 'zero_ce_assault') {
            seq.facing = (seq.facing * -1) as 1 | -1;
            f.facing = seq.facing;
          }
          f.x = clamp(opp.x - seq.facing * (19 + (seq.hitIndex % 2) * 5), STAGE_LEFT + 12, STAGE_RIGHT - 12);
          opp.y = Math.min(GROUND_Y - 8, opp.y + Math.sin(seq.hitIndex) * 4);
          this.dealSequenceDamage(f, opp, seq.hitDamage + 2, 4, 0, 0, 0, 18, seq.color, seq.hitIndex === seq.flurry2Hits - 1);
          this.spawnSparks(opp.x - seq.facing * 4, opp.y - 20 - (seq.hitIndex % 3) * 10, seq.color, seq.bright, 9);
          if (isSlashCombo) {
            const ang = (seq.hitIndex * 1.1) - 0.8;
            this.timeSlashLines.push({
              x1: opp.x - Math.cos(ang) * 72,
              y1: opp.y - 28 - Math.sin(ang) * 48,
              x2: opp.x + Math.cos(ang) * 72,
              y2: opp.y - 28 + Math.sin(ang) * 48,
              color: seq.color,
              bright: seq.bright,
              life: 14,
              maxLife: 14,
            });
          } else if (seq.hitIndex % 2 === 0) {
            this.spawnImpactRing(opp.x, opp.y - 26, seq.bright, 28);
          }
          sound.hit(seq.hitIndex % 2 === 0 ? 'heavy' : 'light');
          this.triggerShake(5, 6);
          seq.hitIndex++;
        }
        if (seq.hitIndex >= seq.flurry2Hits && seq.phaseFrame >= seq.flurry2Hits * 4 + 4) {
          seq.phase = 'slam';
          seq.phaseFrame = 0;
        }
        return;
      }

      if (seq.phase === 'slam') {
        // Dramatic wind-up -> FINAL CRUSHING PUNCH STRAIGHT TO THE GROUND + STUN!
        f.invulnFrames = 20;
        if (seq.phaseFrame <= 10) {
          f.state = 'airAttack';
          f.y = Math.max(GROUND_Y - 62, f.y - 4.8);
          f.x = opp.x - seq.facing * 18;
          opp.state = 'hitstun';
          opp.y = Math.max(GROUND_Y - 40, opp.y - 2.4);
          return;
        }
        if (seq.phaseFrame === 11) {
          // BOOM! Slam them straight into the arena floor!
          opp.y = GROUND_Y;
          f.y = GROUND_Y;
          f.state = 'heavy';
          f.stateFrame = 6;
          this.dealSequenceDamage(f, opp, seq.slamDamage, seq.chipDamage, 0, seq.facing * 2.6, 0, seq.stunOnEnd, seq.bright, true);
          opp.groundStunFrames = seq.stunOnEnd;
          opp.stunFrames = seq.stunOnEnd;
          opp.state = 'hitstun';
          opp.vx = seq.facing * 1.8;
          this.hitstopFrames = 10;
          this.screenFlashAlpha = 0.72;
          this.screenFlashColor = seq.bright;
          this.triggerShake(15, 30);
          this.spawnImpactRing(opp.x, GROUND_Y - 4, seq.bright, 102);
          this.spawnImpactRing(opp.x, GROUND_Y - 4, seq.color, 68);
          this.spawnSparks(opp.x, GROUND_Y - 8, seq.color, seq.bright, 34);
          if (isSlashCombo) {
            this.timeSlashLines.push({
              x1: opp.x - 110,
              y1: GROUND_Y - 64,
              x2: opp.x + 110,
              y2: GROUND_Y + 4,
              color: seq.color,
              bright: seq.bright,
              life: 20,
              maxLife: 20,
            });
          }
          this.setCallout(seq.slamCallout ?? 'GROUND SLAM!', 'STUNNED', 'crimson', 48);
          this.setStatus(opp, 'STUNNED!', '#fde047', seq.stunOnEnd);
          sound.domainShatter();
          return;
        }
        if (seq.phaseFrame >= 24) {
          f.state = 'idle';
          f.vx = 0;
          this.activeSequence = null;
        }
        return;
      }
    }

    // ─── PULL PUNCH / CHAIN YANK ───
    if (seq.archetype === 'pull_punch' || seq.archetype === 'chain_yank') {
      const targetX = seq.anchorX;
      seq.tetherTargetX = opp.x;
      seq.tetherTargetY = opp.y - 26;
      opp.x += (targetX - opp.x) * 0.28;
      opp.state = 'hitstun';
      f.state = 'heavy';
      if (seq.phaseFrame >= 14 || Math.abs(opp.x - targetX) <= 14) {
        opp.x = targetX;
        this.dealSequenceDamage(f, opp, seq.hitDamage, seq.chipDamage, seq.guardDrain, seq.facing * 2.5, -1.8, seq.stunOnEnd, seq.bright, true);
        opp.groundStunFrames = Math.max(opp.groundStunFrames, seq.stunOnEnd);
        this.spawnImpactRing(opp.x, opp.y - 28, seq.bright, 48);
        this.spawnSparks(opp.x, opp.y - 28, seq.color, seq.bright, 18);
        sound.hit('super');
        this.triggerShake(8, 16);
        this.setStatus(opp, 'YANKED · STUN!', seq.bright, 46);
        f.state = 'idle';
        this.activeSequence = null;
      }
      return;
    }

    // ─── SHADOW DIVE AMBUSH ───
    if (seq.archetype === 'shadow_dive') {
      f.y = GROUND_Y + 28; // submerged under floor
      const behind = clamp(opp.x - opp.facing * 24, STAGE_LEFT, STAGE_RIGHT);
      f.x += (behind - f.x) * 0.28;
      if (seq.phaseFrame % 2 === 0) {
        this.spawnSparks(f.x, GROUND_Y - 2, '#020617', seq.color, 3);
      }
      if (seq.phaseFrame >= 15) {
        f.x = behind;
        f.y = GROUND_Y;
        f.facing = opp.facing;
        f.state = 'm1_4';
        this.spawnImpactRing(f.x, GROUND_Y, '#020617', 46);
        this.spawnSparks(f.x, GROUND_Y - 24, seq.color, seq.bright, 18);
        if (this.dealSequenceDamage(f, opp, seq.hitDamage, seq.chipDamage, seq.guardDrain, opp.facing * 2.5, -6.4, seq.stunOnEnd, seq.bright, true)) {
          opp.groundStunFrames = Math.max(opp.groundStunFrames, seq.stunOnEnd);
          sound.hit('heavy');
          this.triggerShake(7, 14);
        }
        this.activeSequence = null;
      }
      return;
    }

    // ─── DOUBLE BLINK CROSS-SLASH ───
    if (seq.archetype === 'cross_slash') {
      f.invulnFrames = 14;
      if (seq.phaseFrame === 6 || seq.phaseFrame === 16) {
        const throughDir: 1 | -1 = seq.phaseFrame === 6 ? seq.facing : (seq.facing * -1) as 1 | -1;
        f.afterimages.push({ x: f.x, y: f.y, facing: throughDir, state: 'dash', stateFrame: 0, color: seq.color, alpha: 0.9, formLevel: f.formLevel });
        f.x = clamp(opp.x + throughDir * 44, STAGE_LEFT, STAGE_RIGHT);
        f.facing = (throughDir * -1) as 1 | -1;
        this.dealSequenceDamage(f, opp, seq.hitDamage, Math.round(seq.chipDamage * 0.5), Math.round(seq.guardDrain * 0.5), throughDir * 1.4, -1.2, 22, seq.color, false);
        this.spawnSparks(opp.x, opp.y - 28, seq.color, seq.bright, 14);
        this.spawnImpactRing(opp.x, opp.y - 28, seq.color, 34);
        sound.hit('heavy');
        this.triggerShake(6, 10);
      }
      if (seq.phaseFrame === 28) {
        this.dealSequenceDamage(f, opp, seq.slamDamage, seq.chipDamage, Math.round(seq.guardDrain * 0.5), f.facing * 2.5, -4.8, seq.stunOnEnd, seq.bright, true);
        opp.groundStunFrames = Math.max(opp.groundStunFrames, seq.stunOnEnd);
        this.spawnImpactRing(opp.x, opp.y - 30, seq.bright, 64);
        this.spawnSparks(opp.x, opp.y - 30, seq.color, seq.bright, 22);
        this.screenFlashAlpha = 0.45;
        this.screenFlashColor = seq.bright;
        sound.domainShatter();
        this.triggerShake(10, 20);
        f.state = 'idle';
        this.activeSequence = null;
      }
      return;
    }

    // ─── METEOR / OVERHEAD SLAM & GRAPPLE SLAM ───
    if (seq.archetype === 'meteor_slam' || seq.archetype === 'grapple_slam') {
      f.invulnFrames = 14;
      if (seq.phaseFrame <= 10) {
        f.x += (opp.x - f.x) * 0.28;
        f.y = Math.max(GROUND_Y - 72, f.y - 6.8);
        if (seq.archetype === 'grapple_slam' && Math.abs(f.x - opp.x) < 42) {
          opp.y = f.y + 8;
          opp.state = 'hitstun';
        }
        return;
      }
      if (seq.phaseFrame === 11) {
        f.y = GROUND_Y;
        f.x = clamp(opp.x - f.facing * 18, STAGE_LEFT, STAGE_RIGHT);
        if (Math.abs(f.x - opp.x) < 62) {
          opp.y = GROUND_Y;
          if (this.dealSequenceDamage(f, opp, seq.slamDamage, seq.chipDamage, seq.guardDrain, f.facing * 1.8, 0, seq.stunOnEnd, seq.bright, true)) {
            opp.groundStunFrames = Math.max(opp.groundStunFrames, seq.stunOnEnd);
            this.setStatus(opp, 'SLAMMED · STUN!', seq.bright, 50);
          }
        }
        this.spawnImpactRing(opp.x, GROUND_Y - 4, seq.bright, 76);
        this.spawnImpactRing(opp.x, GROUND_Y - 4, seq.color, 52);
        this.spawnSparks(opp.x, GROUND_Y - 8, seq.color, seq.bright, 24);
        this.screenFlashAlpha = 0.52;
        this.screenFlashColor = seq.bright;
        this.triggerShake(12, 22);
        sound.domainShatter();
      }
      if (seq.phaseFrame >= 22) {
        f.state = 'idle';
        this.activeSequence = null;
      }
      return;
    }

    // ─── WHIRLWIND PULL VORTEX ───
    if (seq.archetype === 'whirlwind_pull') {
      f.state = 'heavy';
      f.facing = (seq.phaseFrame % 6 < 3 ? 1 : -1) as 1 | -1;
      const dist = opp.x - f.x;
      if (Math.abs(dist) < 150) {
        opp.x -= Math.sign(dist) * 2.8;
      }
      if (seq.phaseFrame % 6 === 2 && seq.hitIndex < seq.flurry1Hits) {
        if (Math.abs(opp.x - f.x) < 76) {
          const last = seq.hitIndex === seq.flurry1Hits - 1;
          this.dealSequenceDamage(f, opp, last ? seq.slamDamage : seq.hitDamage, 5, Math.round(seq.guardDrain / seq.flurry1Hits), 0, last ? -7.2 : -1.5, last ? seq.stunOnEnd : 16, seq.bright, last);
          this.spawnSparks(opp.x, opp.y - 26, seq.color, seq.bright, 10);
          sound.hit(last ? 'heavy' : 'light');
          this.triggerShake(last ? 8 : 4, last ? 14 : 6);
        }
        this.spawnImpactRing(f.x, f.y - 26, seq.color, 44);
        seq.hitIndex++;
      }
      if (seq.phaseFrame >= seq.flurry1Hits * 6 + 6) {
        f.state = 'idle';
        this.activeSequence = null;
      }
      return;
    }

    // ─── TIME-STOP MULTI-SLASH ───
    if (seq.archetype === 'time_stop_slashes') {
      opp.state = 'hitstun';
      opp.vx = 0;
      opp.vy = 0;
      if (seq.phaseFrame % 4 === 1 && seq.hitIndex < seq.flurry1Hits) {
        const ang = (seq.hitIndex * Math.PI) / seq.flurry1Hits + (seq.hitIndex % 2 === 0 ? 0.25 : -0.35);
        const len = 100 + (seq.hitIndex % 2) * 35;
        this.timeSlashLines.push({
          x1: opp.x - Math.cos(ang) * len,
          y1: opp.y - 28 - Math.sin(ang) * len,
          x2: opp.x + Math.cos(ang) * len,
          y2: opp.y - 28 + Math.sin(ang) * len,
          color: seq.color,
          bright: seq.bright,
          life: 24,
          maxLife: 24,
        });
        sound.swing(seq.hitIndex % 2 === 0);
        seq.hitIndex++;
      }
      if (seq.phaseFrame === seq.flurry1Hits * 4 + 8) {
        const totalBurst = seq.hitDamage * seq.flurry1Hits + seq.slamDamage;
        this.dealSequenceDamage(f, opp, totalBurst, seq.chipDamage, seq.guardDrain, seq.facing * 2.5, -2.8, seq.stunOnEnd, seq.bright, true);
        opp.groundStunFrames = Math.max(opp.groundStunFrames, seq.stunOnEnd);
        this.spawnImpactRing(opp.x, opp.y - 28, seq.bright, 82);
        this.spawnSparks(opp.x, opp.y - 28, seq.color, seq.bright, 30);
        this.screenFlashAlpha = 0.65;
        this.screenFlashColor = seq.bright;
        this.triggerShake(14, 24);
        sound.domainShatter();
        this.setStatus(opp, 'SEVERED!', seq.bright, 54);
        f.state = 'idle';
        this.activeSequence = null;
      }
      return;
    }

    // ─── WALL-TO-WALL PINBALL BOUNCE ───
    if (seq.archetype === 'bounce_pinball') {
      opp.state = 'hitstun';
      if (seq.phaseFrame === 1) {
        opp.vx = seq.facing * 18;
        opp.vy = -2.2;
      }
      if (seq.hitIndex === 0 && (opp.x >= STAGE_RIGHT - 18 || opp.x <= STAGE_LEFT + 18)) {
        seq.hitIndex = 1;
        this.dealSequenceDamage(f, opp, seq.hitDamage, 8, Math.round(seq.guardDrain * 0.4), -seq.facing * 18, -3.5, 22, seq.bright, false);
        this.spawnImpactRing(opp.x, opp.y - 24, seq.bright, 56);
        this.spawnSparks(opp.x, opp.y - 24, seq.color, seq.bright, 18);
        sound.hit('heavy');
        this.triggerShake(10, 16);
      } else if (seq.hitIndex === 1 && (opp.x <= STAGE_LEFT + 18 || opp.x >= STAGE_RIGHT - 18)) {
        seq.hitIndex = 2;
        this.dealSequenceDamage(f, opp, seq.hitDamage, 8, Math.round(seq.guardDrain * 0.4), seq.facing * 10, -5.2, 22, seq.bright, false);
        this.spawnImpactRing(opp.x, opp.y - 24, seq.color, 56);
        sound.hit('heavy');
        this.triggerShake(10, 16);
      }
      opp.x = clamp(opp.x + opp.vx, STAGE_LEFT + 8, STAGE_RIGHT - 8);
      if (seq.phaseFrame >= 46 || (seq.hitIndex === 2 && seq.phaseFrame >= 36)) {
        this.dealSequenceDamage(f, opp, seq.slamDamage, seq.chipDamage, 0, 0, 0, seq.stunOnEnd, seq.bright, true);
        opp.y = GROUND_Y;
        opp.groundStunFrames = Math.max(opp.groundStunFrames, seq.stunOnEnd);
        this.spawnImpactRing(opp.x, GROUND_Y, seq.bright, 68);
        sound.domainShatter();
        this.setStatus(opp, 'PINBALLED!', seq.bright, 48);
        f.state = 'idle';
        this.activeSequence = null;
      }
      return;
    }

    // ─── GATLING BARRAGE ───
    if (seq.archetype === 'gatling_barrage') {
      f.state = seq.hitIndex % 2 === 0 ? 'm1_1' : 'm1_3';
      if (seq.phaseFrame % 5 === 1 && seq.hitIndex < seq.flurry1Hits) {
        const last = seq.hitIndex === seq.flurry1Hits - 1;
        this.spawnImpactRing(f.x + seq.facing * (34 + (seq.hitIndex % 3) * 16), f.y - 22 - (seq.hitIndex % 3) * 8, seq.color, 26);
        if (Math.abs(opp.x - f.x) < 130) {
          this.dealSequenceDamage(f, opp, last ? seq.slamDamage : seq.hitDamage, 5, Math.round(seq.guardDrain / seq.flurry1Hits), seq.facing * (last ? 5.5 : 1.5), last ? -3.4 : -0.6, last ? seq.stunOnEnd : 14, seq.bright, last);
          this.spawnSparks(opp.x, opp.y - 24, seq.color, seq.bright, 8);
          sound.hit(last ? 'heavy' : 'light');
          this.triggerShake(last ? 8 : 3, last ? 14 : 5);
        }
        seq.hitIndex++;
      }
      if (seq.phaseFrame >= seq.flurry1Hits * 5 + 6) {
        f.state = 'idle';
        this.activeSequence = null;
      }
      return;
    }

    // ─── GRAVITY CRUSH (Chibaku Tensei / Max Blue / Tengai Shinsei / Destroyer Orb!) ───
    if (seq.archetype === 'gravity_crush') {
      opp.state = 'hitstun';
      if (seq.phaseFrame <= 26) {
        opp.y += (seq.anchorY - opp.y) * 0.2;
        if (seq.phaseFrame % 6 === 0) {
          this.spawnImpactRing(opp.x, opp.y - 24, seq.color, 38);
          this.spawnSparks(opp.x, opp.y - 24, seq.color, seq.bright, 8);
        }
        return;
      }
      if (seq.phaseFrame === 27) {
        opp.y = GROUND_Y;
        this.dealSequenceDamage(f, opp, seq.slamDamage, seq.chipDamage, seq.guardDrain, 0, 0, seq.stunOnEnd, seq.bright, true);
        opp.groundStunFrames = Math.max(opp.groundStunFrames, seq.stunOnEnd);
        this.spawnImpactRing(opp.x, GROUND_Y, seq.bright, 88);
        this.spawnImpactRing(opp.x, GROUND_Y, seq.color, 58);
        this.spawnSparks(opp.x, GROUND_Y - 12, seq.color, seq.bright, 28);
        this.screenFlashAlpha = 0.58;
        this.screenFlashColor = seq.bright;
        this.triggerShake(14, 24);
        sound.domainShatter();
        this.setStatus(opp, 'CRUSHED!', seq.bright, 52);
        f.state = 'idle';
        this.activeSequence = null;
      }
      return;
    }

    // ─── DASH GRAB & WALL DRAG ───
    if (seq.archetype === 'dash_grab_drag') {
      if (seq.phase === 'dash') {
        f.x = clamp(f.x + seq.facing * 13.5, STAGE_LEFT, STAGE_RIGHT);
        f.state = 'dash';
        if (seq.phaseFrame % 2 === 0) {
          f.afterimages.push({ x: f.x, y: f.y, facing: seq.facing, state: 'dash', stateFrame: 0, color: seq.color, alpha: 0.8, formLevel: f.formLevel });
        }
        if (Math.abs(f.x - opp.x) <= 38) {
          seq.phase = 'pull';
          seq.phaseFrame = 0;
          seq.hasHit = true;
          sound.hit('heavy');
          return;
        }
        if (seq.timer <= 0 || f.x <= STAGE_LEFT + 6 || f.x >= STAGE_RIGHT - 6) {
          f.state = 'idle';
          this.activeSequence = null;
        }
        return;
      }
      // DRAG straight into the arena wall!
      const wallX = seq.anchorX;
      f.x = clamp(f.x + seq.facing * 14, STAGE_LEFT + 12, STAGE_RIGHT - 12);
      opp.x = clamp(f.x + seq.facing * 20, STAGE_LEFT + 8, STAGE_RIGHT - 8);
      opp.state = 'hitstun';
      if (seq.phaseFrame % 2 === 0) {
        this.spawnSparks(opp.x, GROUND_Y - 6, seq.color, seq.bright, 4);
      }
      if ((seq.facing === 1 && opp.x >= wallX - 8) || (seq.facing === -1 && opp.x <= wallX + 8) || seq.phaseFrame >= 24) {
        this.dealSequenceDamage(f, opp, seq.slamDamage, seq.chipDamage, seq.guardDrain, -seq.facing * 4.2, -3.4, seq.stunOnEnd, seq.bright, true);
        opp.groundStunFrames = Math.max(opp.groundStunFrames, seq.stunOnEnd);
        this.spawnImpactRing(opp.x, opp.y - 26, seq.bright, 64);
        this.spawnSparks(opp.x, opp.y - 26, seq.color, seq.bright, 24);
        this.screenFlashAlpha = 0.48;
        this.screenFlashColor = seq.bright;
        this.triggerShake(12, 22);
        sound.domainShatter();
        this.setStatus(opp, 'WALL SLAM!', seq.bright, 48);
        f.state = 'idle';
        this.activeSequence = null;
      }
      return;
    }

    // ─── MULTI-ANGLE TELEPORT SLASHES ───
    if (seq.archetype === 'teleport_chain_strikes') {
      opp.state = 'hitstun';
      if (seq.phaseFrame % 6 === 2 && seq.hitIndex < seq.flurry1Hits) {
        const offsets = [
          { dx: -28, dy: 0 },
          { dx: 28, dy: -8 },
          { dx: -22, dy: -26 },
          { dx: 24, dy: -22 },
          { dx: 0, dy: -40 },
        ];
        const off = offsets[seq.hitIndex % offsets.length];
        f.afterimages.push({ x: f.x, y: f.y, facing: f.facing, state: 'm1_3', stateFrame: 0, color: seq.color, alpha: 0.85, formLevel: f.formLevel });
        f.x = clamp(opp.x + off.dx, STAGE_LEFT, STAGE_RIGHT);
        f.y = Math.min(GROUND_Y, opp.y + off.dy);
        f.facing = opp.x >= f.x ? 1 : -1;
        f.state = seq.hitIndex % 2 === 0 ? 'm1_2' : 'm1_4';
        const last = seq.hitIndex === seq.flurry1Hits - 1;
        this.dealSequenceDamage(f, opp, last ? seq.slamDamage : seq.hitDamage, 5, Math.round(seq.guardDrain / seq.flurry1Hits), 0, last ? -3.8 : -0.8, last ? seq.stunOnEnd : 16, seq.bright, last);
        this.timeSlashLines.push({
          x1: opp.x - off.dx * 1.6,
          y1: opp.y - 26 + off.dy * 0.4,
          x2: opp.x + off.dx * 1.6,
          y2: opp.y - 26 - off.dy * 0.4,
          color: seq.color,
          bright: seq.bright,
          life: 16,
          maxLife: 16,
        });
        sound.hit(last ? 'super' : 'heavy');
        this.triggerShake(last ? 10 : 5, last ? 18 : 7);
        seq.hitIndex++;
      }
      if (seq.phaseFrame >= seq.flurry1Hits * 6 + 6) {
        f.y = GROUND_Y;
        f.state = 'idle';
        if (seq.stunOnEnd >= 32) opp.groundStunFrames = Math.max(opp.groundStunFrames, seq.stunOnEnd);
        this.activeSequence = null;
      }
      return;
    }

    // ─── MEGUMI 3-BEAST SHADOW PACK ───
    if (seq.archetype === 'shadow_pack') {
      if (seq.phaseFrame === 4) {
        // 1: Divine Dog bite from front
        this.dealSequenceDamage(f, opp, seq.hitDamage, 6, 12, seq.facing * 2.2, -1, 18, '#a5b4fc', false);
        this.spawnImpactRing(opp.x - seq.facing * 14, opp.y - 22, '#312e81', 36);
        this.setStatus(f, 'DIVINE DOG!', '#a5b4fc', 20);
        sound.hit('heavy');
      } else if (seq.phaseFrame === 16) {
        // 2: Toad yank from rear
        opp.x = clamp(f.x + seq.facing * 28, STAGE_LEFT, STAGE_RIGHT);
        this.dealSequenceDamage(f, opp, seq.hitDamage, 6, 12, -seq.facing * 1.8, -1.5, 18, '#38bdf8', false);
        this.spawnImpactRing(opp.x, opp.y - 24, '#38bdf8', 38);
        this.setStatus(f, 'TOAD SNARE!', '#38bdf8', 20);
        sound.clash();
      } else if (seq.phaseFrame === 28) {
        // 3: Nue electric dive slam from above!
        this.dealSequenceDamage(f, opp, seq.slamDamage, seq.chipDamage, 16, 0, -4.2, seq.stunOnEnd, '#fef08a', true);
        opp.groundStunFrames = Math.max(opp.groundStunFrames, seq.stunOnEnd);
        this.spawnImpactRing(opp.x, opp.y - 30, '#fde047', 60);
        this.spawnSparks(opp.x, opp.y - 30, '#38bdf8', '#fde047', 22);
        this.setStatus(f, 'NUE DIVE!', '#fde047', 28);
        sound.domainShatter();
        this.triggerShake(10, 18);
        f.state = 'idle';
        this.activeSequence = null;
      }
      return;
    }

    // ─── WEAPON THROW BOOMERANG RECALL ───
    if (seq.archetype === 'weapon_throw_recall') {
      const half = 16;
      const t = seq.phaseFrame <= half ? seq.phaseFrame / half : 1 - (seq.phaseFrame - half) / half;
      const bx = seq.startX + (seq.anchorX - seq.startX) * t;
      seq.tetherTargetX = bx;
      seq.tetherTargetY = seq.anchorY;
      if (seq.phaseFrame === 8 && Math.abs(opp.x - bx) < 88) {
        this.dealSequenceDamage(f, opp, seq.hitDamage, Math.round(seq.chipDamage * 0.5), Math.round(seq.guardDrain * 0.5), seq.facing * 2.2, -1.5, 18, seq.color, false);
        this.spawnSparks(opp.x, opp.y - 26, seq.color, seq.bright, 12);
        sound.hit('heavy');
      }
      if (seq.phaseFrame === 24 && Math.abs(opp.x - bx) < 96) {
        this.dealSequenceDamage(f, opp, seq.slamDamage, Math.round(seq.chipDamage * 0.5), Math.round(seq.guardDrain * 0.5), -seq.facing * 4.5, -2.5, seq.stunOnEnd, seq.bright, true);
        opp.groundStunFrames = Math.max(opp.groundStunFrames, seq.stunOnEnd);
        this.spawnImpactRing(opp.x, opp.y - 26, seq.bright, 48);
        sound.hit('super');
      }
      if (seq.phaseFrame >= 32) {
        f.state = 'idle';
        this.activeSequence = null;
      }
      return;
    }

    // ─── DOUBLE FLOOR SEISMIC STOMP ───
    if (seq.archetype === 'giant_mode_stomp') {
      if (seq.phaseFrame === 10 || seq.phaseFrame === 24) {
        const second = seq.phaseFrame === 24;
        f.y = GROUND_Y;
        this.spawnImpactRing(f.x, GROUND_Y, second ? seq.bright : seq.color, second ? 120 : 88);
        this.spawnSparks(f.x, GROUND_Y - 4, seq.color, seq.bright, second ? 26 : 16);
        this.triggerShake(second ? 14 : 9, second ? 22 : 14);
        sound.domainShatter();
        if (opp.y >= GROUND_Y - 36) {
          this.dealSequenceDamage(f, opp, second ? seq.slamDamage : seq.hitDamage, Math.round(seq.chipDamage * 0.5), Math.round(seq.guardDrain * 0.5), 0, second ? -7.2 : -3.8, second ? seq.stunOnEnd : 22, seq.bright, second);
          if (second) opp.groundStunFrames = Math.max(opp.groundStunFrames, seq.stunOnEnd);
        }
      } else if (seq.phaseFrame < 10 || (seq.phaseFrame > 14 && seq.phaseFrame < 24)) {
        f.y = Math.max(GROUND_Y - 42, f.y - 4.2);
      }
      if (seq.phaseFrame >= 34) {
        f.y = GROUND_Y;
        f.state = 'idle';
        this.activeSequence = null;
      }
    }
  }

  private getDefaultCloneVariant(id: FighterId): CloneVariant {
    if (id === 'naruto') return 'shadow';
    if (id === 'madara') return 'limbo';
    if (id === 'aizen') return 'mirage';
    if (id === 'itachi') return 'crow';
    if (id === 'megumi' || id === 'mahoraga') return 'monarch';
    if (id === 'levi' || id === 'tanjiro' || id === 'toji' || id === 'gojo' || id === 'saitama') return 'speed';
    if (id === 'luffy' || id === 'zoro' || id === 'broly' || id === 'vegeta' || id === 'goku') return 'haki';
    return 'cursed';
  }

  private spawnCloneSquad(
    owner: FighterRuntime,
    opp: FighterRuntime,
    count: number,
    variant: CloneVariant,
    hitDmg: number,
    slamDmg: number,
    stunFrames: number,
    color: string,
    bright: string,
    moveName: string
  ) {
    // Limit simultaneous active clones to keep screen crisp and readable
    if (this.clones.length > 8) this.clones.splice(0, this.clones.length - 4);
    const total = Math.max(2, Math.min(5, count));
    const throwDir: 1 | -1 = opp.x < LOGICAL_WIDTH / 2 ? 1 : -1;

    for (let i = 0; i < total; i++) {
      const side: 1 | -1 = i % 2 === 0 ? -1 : 1;
      const isThrower = i === total - 1;
      const isLauncher = total >= 3 && i === total - 2;
      const role: CloneActor['role'] = isThrower
        ? 'thrower'
        : isLauncher
        ? 'launcher'
        : i === 0
        ? 'charger'
        : 'puncher';
      const spawnDist = isThrower ? 132 : 76 + i * 24;
      const sx = clamp(opp.x + side * spawnDist, STAGE_LEFT + 6, STAGE_RIGHT - 6);
      const clone: CloneActor = {
        id: this.nextId++,
        owner: owner.slot,
        target: opp.slot,
        fighterId: owner.config.id,
        x: sx,
        y: GROUND_Y,
        vx: 0,
        vy: 0,
        facing: (opp.x >= sx ? 1 : -1) as 1 | -1,
        state: 'dash',
        stateFrame: 0,
        formLevel: owner.formLevel,
        variant,
        role,
        phase: 'charge',
        color,
        bright,
        alpha: 0.94,
        life: 105 + i * 16,
        maxLife: 105 + i * 16,
        delayFrames: i * 9,
        hitsLeft: isThrower ? 1 : isLauncher ? 2 : 3,
        hitCooldown: 0,
        damage: Math.max(12, hitDmg),
        slamDamage: Math.max(36, slamDmg),
        stunFrames: isThrower ? stunFrames : 20,
        hasThrown: false,
        poofTimer: 0,
        throwDir,
        spawnLabel: isThrower ? `${moveName.toUpperCase()}!` : undefined,
      };
      this.clones.push(clone);
      this.spawnImpactRing(sx, GROUND_Y - 26, color, 26);
    }
  }

  private updateClones() {
    if (this.clones.length === 0) return;
    for (let i = this.clones.length - 1; i >= 0; i--) {
      const c = this.clones[i];
      if (c.delayFrames > 0) {
        c.delayFrames--;
        if (c.delayFrames === 0) {
          this.spawnImpactRing(c.x, c.y - 26, c.bright, 28);
          this.spawnSparks(c.x, c.y - 26, c.color, c.bright, 8);
          sound.dash();
        }
        continue;
      }

      c.stateFrame++;
      c.life--;
      if (c.hitCooldown > 0) c.hitCooldown--;

      const owner = this.fighters[c.owner];
      const opp = this.fighters[c.target];

      if (c.phase === 'poof') {
        c.poofTimer--;
        if (c.poofTimer <= 0) this.clones.splice(i, 1);
        continue;
      }

      if (owner.hp <= 0 || opp.hp <= 0 || c.life <= 0) {
        c.phase = 'poof';
        c.poofTimer = 14;
        continue;
      }

      const dx = opp.x - c.x;
      const dist = Math.abs(dx);
      c.facing = (dx >= 0 ? 1 : -1) as 1 | -1;

      if (c.phase === 'charge') {
        // Sprint rapidly straight at the opponent!
        const speed = c.variant === 'speed' ? 10.2 : c.role === 'thrower' ? 8.6 : 7.8;
        c.x = clamp(c.x + c.facing * speed, STAGE_LEFT, STAGE_RIGHT);
        c.y += (GROUND_Y - c.y) * 0.25;
        c.state = 'dash';
        if (c.stateFrame % 3 === 0) {
          this.spawnSparks(c.x - c.facing * 8, c.y - 12, c.color, c.bright, 2);
        }
        if (dist <= 30) {
          c.phase = c.role === 'thrower' ? 'grab_throw' : c.role === 'launcher' ? 'launch' : 'punch';
          c.stateFrame = 0;
          if (c.phase === 'grab_throw') {
            this.setStatus(opp, 'GRABBED!', c.bright, 22);
            this.spawnImpactRing(opp.x, opp.y - 28, c.bright, 36);
            sound.clash();
          }
        }
        continue;
      }

      if (c.phase === 'punch') {
        // Stick close & land crisp punch/kick/slash combos!
        c.x = clamp(opp.x - c.facing * 20, STAGE_LEFT, STAGE_RIGHT);
        c.y = Math.min(GROUND_Y, opp.y);
        const states: FighterState[] = ['m1_1', 'm1_2', 'm1_3', 'm1_4'];
        c.state = states[(3 - c.hitsLeft) % 4];
        if (c.hitCooldown <= 0 && c.hitsLeft > 0) {
          const isLast = c.hitsLeft === 1;
          this.dealSequenceDamage(
            owner,
            opp,
            c.damage,
            4,
            10,
            c.facing * (isLast ? 3.2 : 1.1),
            isLast ? -2.2 : -0.6,
            isLast ? 24 : 18,
            c.bright,
            false
          );
          this.spawnSparks(opp.x, opp.y - 26, c.color, c.bright, 8);
          this.spawnImpactRing(opp.x, opp.y - 26, c.color, 22);
          sound.hit(isLast ? 'heavy' : 'light');
          this.triggerShake(isLast ? 5 : 3, 6);
          c.hitsLeft--;
          c.hitCooldown = 8;
        }
        if (c.hitsLeft <= 0 && c.hitCooldown <= 2) {
          c.phase = 'poof';
          c.poofTimer = 14;
        }
        continue;
      }

      if (c.phase === 'launch') {
        // Uppercut launch popping the enemy right into the thrower clone!
        c.x = clamp(opp.x - c.facing * 22, STAGE_LEFT, STAGE_RIGHT);
        c.state = 'm1_4';
        if (c.hitCooldown <= 0 && c.hitsLeft > 0) {
          const isUp = c.hitsLeft === 1;
          this.dealSequenceDamage(
            owner,
            opp,
            c.damage,
            5,
            12,
            c.facing * (isUp ? 2.4 : 1.0),
            isUp ? -6.2 : -1.2,
            24,
            c.bright,
            isUp
          );
          this.spawnSparks(opp.x, opp.y - 30, c.color, c.bright, 12);
          this.spawnImpactRing(opp.x, opp.y - 30, c.bright, 32);
          sound.hit('heavy');
          this.triggerShake(6, 10);
          c.hitsLeft--;
          c.hitCooldown = 9;
        }
        if (c.hitsLeft <= 0 && c.hitCooldown <= 2) {
          c.phase = 'poof';
          c.poofTimer = 14;
        }
        continue;
      }

      if (c.phase === 'grab_throw') {
        // Physically grab, lift briefly, and HURL the opponent straight across the arena!
        c.facing = c.throwDir;
        if (c.stateFrame <= 10) {
          c.state = 'heavy';
          opp.state = 'hitstun';
          opp.vx = 0;
          opp.vy = 0;
          // Hoist opponent overhead & swing forward!
          const lift = c.stateFrame / 10;
          opp.x += (c.x + c.throwDir * (8 * lift - 6) - opp.x) * 0.48;
          opp.y += (c.y - 16 - Math.sin(lift * Math.PI) * 24 - opp.y) * 0.48;
        } else if (!c.hasThrown) {
          c.hasThrown = true;
          c.state = 'm1_4';
          // Violent throw across the arena into wall bounce + ground stun!
          this.dealSequenceDamage(
            owner,
            opp,
            c.slamDamage,
            16,
            34,
            c.throwDir * 11.4,
            -4.4,
            c.stunFrames,
            c.bright,
            true
          );
          opp.groundStunFrames = Math.max(opp.groundStunFrames, c.stunFrames);
          opp.vx = c.throwDir * 11.4;
          opp.vy = -4.2;
          this.spawnImpactRing(opp.x, opp.y - 26, c.bright, 64);
          this.spawnImpactRing(opp.x, opp.y - 26, c.color, 42);
          this.spawnSparks(opp.x, opp.y - 26, c.color, c.bright, 22);
          this.screenFlashAlpha = 0.34;
          this.screenFlashColor = c.bright;
          this.triggerShake(11, 20);
          sound.domainShatter();
          this.setStatus(opp, 'THROWN!', c.bright, 42);
          if (c.spawnLabel) {
            this.setCallout(c.spawnLabel, 'CLONE THROW', 'gold', 34);
          }
          c.phase = 'poof';
          c.poofTimer = 14;
        }
      }
    }
  }

  private castSummon(f: FighterRuntime, opp: FighterRuntime) {
    // Mahito Phase 2 Raid Boss [3]: Idle Transfiguration — spawn transfigured human minions!
    if (f.visualVariant === 'mahito_boss') {
      f.cdSummon = 280;
      f.state = 'summonCast';
      f.stateFrame = 0;
      const aliveMinions = this.raidMinions.filter((m) => m.hp > 0).length;
      const spawnCount = Math.min(2, Math.max(0, 4 - aliveMinions));
      for (let si = 0; si < spawnCount; si++) {
        this.raidMinions.push({
          id: this.nextId++,
          kind: 'mahito_minion',
          name: 'TRANSFIGURED',
          x: clamp(f.x + (si === 0 ? -38 : 38), STAGE_LEFT + 20, STAGE_RIGHT - 20),
          y: GROUND_Y,
          vx: 0,
          facing: opp.x >= f.x ? 1 : -1,
          hp: 260,
          maxHp: 260,
          state: 'idle',
          stateFrame: 0,
          flashFrames: 0,
          attackCd: 34 + si * 18,
        });
      }
      this.setCallout('IDLE TRANSFIGURATION', spawnCount > 0 ? 'TRANSFIGURED MINIONS' : 'SOUL SURGE', 'crimson', 34);
      this.spawnImpactRing(f.x, f.y - 30, '#e879f9', 58);
      this.spawnSparks(f.x, f.y - 30, '#fdf4ff', '#7e22ce', 16);
      sound.special();
      return;
    }

    // Pain [3]: Base Multi-Headed Dog | Form 1 Human Path Soul Rip | Final Asura Laser Cannon (Beam Clash!)
    if (f.config.id === 'pain') {
      const dmgMult = this.getDamageMult(f);
      const cdMult = this.getCooldownMult(f);
      if (f.formLevel >= 2) {
        f.cdSummon = Math.round(220 * cdMult);
        f.state = 'domainCast';
        f.stateFrame = 0;
        this.setCallout('ASURA LASER CANNON', 'CHAKRA BEAM · CLASH ELIGIBLE', 'crimson', 34);
        this.triggerShake(9, 20);
        sound.special();
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'pain',
          kind: 'asuraLaserCannon',
          x: f.x + f.facing * 175,
          y: f.y - 32,
          originX: f.x + f.facing * 24,
          originY: f.y - 32,
          vx: f.facing * 3.0,
          vy: 0,
          w: 360,
          h: 48,
          damage: Math.round(172 * dmgMult),
          chipDamage: 40,
          knockbackX: f.facing * 11.4,
          knockbackY: -3.2,
          hitstun: 36,
          guardBreak: true,
          life: 36,
          maxLife: 36,
          color: '#9333ea',
          brightColor: '#ffffff',
          hasHit: false,
          multiHit: true,
          frame: 0,
        });
        return;
      }
      if (f.formLevel === 1) {
        f.cdSummon = Math.round(245 * cdMult);
        f.state = 'dash';
        f.stateFrame = 0;
        f.x = clamp(opp.x - f.facing * 28, STAGE_LEFT + 18, STAGE_RIGHT - 18);
        this.setCallout('HUMAN PATH SOUL RIP', 'TRUE DMG + 4S ABILITY SEAL', 'crimson', 34);
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'pain',
          kind: 'humanSoulRip',
          x: opp.x,
          y: opp.y - 32,
          originX: f.x,
          originY: f.y - 32,
          vx: 0,
          vy: 0,
          w: 66,
          h: 66,
          damage: Math.round(138 * dmgMult),
          chipDamage: 32,
          knockbackX: f.facing * 6.0,
          knockbackY: -2.0,
          hitstun: 42,
          guardBreak: true,
          life: 24,
          maxLife: 24,
          color: '#a855f7',
          brightColor: '#67e8f9',
          hasHit: false,
          frame: 0,
        });
        sound.hit('heavy');
        return;
      }
      // Base: Summoning Giant Multi-Headed Dog
      f.cdSummon = Math.round(215 * cdMult);
      f.state = 'summonCast';
      f.stateFrame = 0;
      this.setCallout('MULTI-HEADED DOG', 'ANIMAL PATH SUMMON', 'gold', 32);
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'pain',
        kind: 'multiHeadedDog',
        x: f.x + f.facing * 32,
        y: GROUND_Y - 22,
        originX: f.x,
        originY: GROUND_Y - 22,
        vx: f.facing * 9.8,
        vy: 0,
        w: 64,
        h: 44,
        damage: Math.round(92 * dmgMult),
        chipDamage: 20,
        knockbackX: f.facing * 8.2,
        knockbackY: -3.2,
        hitstun: 28,
        life: 52,
        maxLife: 52,
        color: '#6b21a8',
        brightColor: '#e9d5ff',
        hasHit: false,
        frame: 0,
      });
      sound.hit('heavy');
      return;
    }

    // Kaguya Otsutsuki [3]: Base Hair Needle Barrage | Form 1 Lava World: Magma Eruption | Final Infinite Tsukuyomi: Divine Light!
    if (f.config.id === 'kaguya') {
      const dmgMult = this.getDamageMult(f);
      const cdMult = this.getCooldownMult(f);
      if (f.formLevel >= 2) {
        f.cdSummon = Math.round(440 * cdMult);
        f.state = 'domainCast';
        f.stateFrame = 0;
        f.invulnFrames = 36;
        this.dimensionMode = 'tsukuyomi';
        this.dimensionTimer = 240;
        this.triggerCutIn(f, 'INFINITE TSUKUYOMI', 'DIVINE LIGHT · STRIPS BUFFS & STUNS', '#ef4444', () => {
          this.screenFlashAlpha = 0.85;
          this.screenFlashColor = '#fee2e2';
          this.triggerShake(11, 26);
          sound.koGong();
          opp.groundStunFrames = Math.max(opp.groundStunFrames, 180);
          opp.adaptBuffFrames = 0;
          opp.counterFrames = 0;
          opp.formLevel = 0;
          opp.isKlmActive = false;
          if (opp.baseConfig) opp.config = opp.baseConfig;
          opp.hp = Math.max(1, opp.hp - Math.round(135 * dmgMult));
          opp.flashFrames = 14;
          this.spawnDamagePopup(opp.x, opp.y - 54, `-${Math.round(135 * dmgMult)}`, '#fca5a5', true);
          this.setStatus(opp, 'TSUKUYOMI!', '#ef4444', 90);
          this.spawnImpactRing(opp.x, opp.y - 30, '#ef4444', 110);
        });
        return;
      }
      if (f.formLevel === 1) {
        f.cdSummon = Math.round(250 * cdMult);
        f.state = 'summonCast';
        f.stateFrame = 0;
        this.dimensionMode = 'lava';
        this.dimensionTimer = 240;
        this.setCallout('LAVA WORLD', 'AMENOMINAKA · MAGMA ERUPTION', 'crimson', 34);
        this.triggerShake(8, 18);
        sound.hit('heavy');
        const tx = clamp(opp.x, STAGE_LEFT + 28, STAGE_RIGHT - 28);
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'kaguya',
          kind: 'lavaWorldEruption',
          x: tx,
          y: GROUND_Y - 36,
          originX: tx,
          originY: GROUND_Y,
          vx: 0,
          vy: 0,
          w: 112,
          h: 88,
          damage: Math.round(118 * dmgMult),
          chipDamage: 24,
          knockbackX: f.facing * 4.2,
          knockbackY: -6.8,
          hitstun: 36,
          life: 32,
          maxLife: 32,
          color: '#dc2626',
          brightColor: '#fde047',
          hasHit: false,
          frame: 0,
        });
        return;
      }
      // Base Form: Hair Needle Barrage cone downward!
      f.cdSummon = Math.round(190 * cdMult);
      f.state = 'summonCast';
      f.stateFrame = 0;
      this.setCallout('HAIR NEEDLE BARRAGE', 'PROGENITOR OF CHAKRA', 'gold', 28);
      sound.special();
      for (let ni = 0; ni < 7; ni++) {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'kaguya',
          kind: 'hairNeedle',
          x: f.x + f.facing * (20 + ni * 10),
          y: f.y - 52 + (ni % 2) * 8,
          originX: f.x,
          originY: f.y - 46,
          vx: f.facing * (8.2 + (ni % 3) * 1.4),
          vy: 2.2 + (ni % 3) * 0.7,
          w: 22,
          h: 12,
          damage: Math.round(24 * dmgMult),
          chipDamage: 5,
          knockbackX: f.facing * 3.0,
          knockbackY: -1.0,
          hitstun: 14,
          delayFrames: ni * 3,
          life: 36,
          maxLife: 36,
          color: '#e2e8f0',
          brightColor: '#ffffff',
          hasHit: false,
          frame: 0,
        });
      }
      return;
    }

    // Kenjaku [3]: Base Centipede Trap | Form 1 Cursed Spirit Barrage | Final Form Domain: Womb Profusion!
    if (f.config.id === 'kenjaku') {
      const dmgMult = this.getDamageMult(f);
      const cdMult = this.getCooldownMult(f);
      if (f.formLevel >= 2) {
        f.cdSummon = Math.round(460 * cdMult);
        f.state = 'domainCast';
        f.stateFrame = 0;
        f.invulnFrames = 32;
        this.triggerCutIn(f, 'WOMB PROFUSION', 'DOMAIN EXPANSION · KENJAKU', '#991b1b', () => {
          this.activeDomain = {
            owner: f.slot,
            kind: 'womb_profusion',
            name: 'Womb Profusion',
            effectLabel: 'GRAVITY CRUSH · CURSED PILLAR',
            skyTop: '#16060b',
            skyBottom: '#4c0519',
            accent: '#dc2626',
            bright: '#fecaca',
            timer: 270,
            maxTimer: 270,
            tickFrame: 0,
            slashes: [],
          };
          this.spawnImpactRing(f.x, f.y - 36, '#991b1b', 95);
          this.spawnSparks(f.x, f.y - 36, '#fca5a5', '#09090b', 28);
          this.triggerShake(10, 26);
          sound.koGong();
        });
        return;
      }
      if (f.formLevel === 1) {
        f.cdSummon = Math.round(205 * cdMult);
        f.state = 'summonCast';
        f.stateFrame = 0;
        this.setCallout('CURSED SPIRIT BARRAGE', 'ANTI-GRAVITY SYSTEM', 'gold', 30);
        sound.special();
        for (let bi = 0; bi < 6; bi++) {
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'kenjaku',
            kind: 'cursedBarrage',
            x: f.x + f.facing * (24 + bi * 6),
            y: f.y - 24 - (bi % 3) * 14,
            originX: f.x,
            originY: f.y - 32,
            vx: f.facing * (10.5 + (bi % 2) * 1.4),
            vy: ((bi % 3) - 1) * 0.55,
            w: 28,
            h: 24,
            damage: Math.round(26 * dmgMult),
            chipDamage: 6,
            knockbackX: f.facing * 4.2,
            knockbackY: -1.4,
            hitstun: 16,
            life: 48,
            maxLife: 48,
            delayFrames: bi * 5,
            color: '#581c87',
            brightColor: '#c084fc',
            hasHit: false,
            frame: 0,
          });
        }
        return;
      }
      // Base Form: Centipede Trap erupting underneath opponent!
      f.cdSummon = Math.round(240 * cdMult);
      f.state = 'summonCast';
      f.stateFrame = 0;
      const targetX = clamp(opp.x, STAGE_LEFT + 28, STAGE_RIGHT - 28);
      this.setCallout('CENTIPEDE TRAP', 'PSEUDO-GETO', 'gold', 30);
      this.spawnImpactRing(targetX, GROUND_Y - 12, '#a855f7', 52);
      sound.hit('heavy');
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'kenjaku',
        kind: 'centipedeTrap',
        x: targetX,
        y: GROUND_Y - 26,
        originX: targetX,
        originY: GROUND_Y,
        vx: 0,
        vy: 0,
        w: 68,
        h: 58,
        damage: Math.round(82 * dmgMult),
        chipDamage: 16,
        knockbackX: f.facing * 3.0,
        knockbackY: -4.2,
        hitstun: 46,
        life: 36,
        maxLife: 36,
        color: '#3b0764',
        brightColor: '#d8b4fe',
        hasHit: false,
        frame: 0,
      });
      return;
    }

    // Kurama Link Mode Ability 3: Planetary Rasengan (Upgraded Multi-Hit Vortex)!
    if (f.isKlmActive && f.config.id === 'naruto') {
      f.cdSummon = Math.round(230 * this.getCooldownMult(f));
      f.state = 'summonCast';
      f.stateFrame = 0;
      f.invulnFrames = 18;
      const dmg = Math.round(156 * this.getDamageMult(f));
      this.setCallout('PLANETARY RASENGAN', 'KURAMA 3RD FORM', 'gold', 42);
      sound.superFreeze();
      this.spawnImpactRing(f.x + f.facing * 32, f.y - 34, '#38bdf8', 58);
      this.spawnImpactRing(f.x + f.facing * 32, f.y - 34, '#facc15', 42);
      this.spawnSparks(f.x + f.facing * 32, f.y - 34, '#fef9c3', '#38bdf8', 18);
      this.triggerShake(5, 12);
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'naruto',
        kind: 'planetaryRasengan',
        x: f.x + f.facing * 34,
        y: f.y - 34,
        originX: f.x,
        originY: f.y - 34,
        vx: f.facing * 8.2,
        vy: 0,
        w: 84,
        h: 76,
        damage: dmg,
        chipDamage: 32,
        knockbackX: f.facing * 9.8,
        knockbackY: -5.4,
        hitstun: 34,
        life: 62,
        maxLife: 62,
        color: '#38bdf8',
        brightColor: '#fef08a',
        hasHit: false,
        multiHit: true,
        frame: 0,
      });
      return;
    }

    const sCfg = f.config.summon;
    const behavior = sCfg.behavior ?? 'summon';
    const dmg = Math.round(115 * this.getDamageMult(f));

    // Mahoraga's [3] Wheel Adaptation & Escanor's [3] Pride Flare!
    if (behavior === 'adapt' || f.config.id === 'mahoraga') {
      f.cdSummon = Math.round(sCfg.cooldownFrames * this.getCooldownMult(f));
      f.state = 'summonCast';
      f.stateFrame = 0;
      f.domainStunnedFrames = 0;
      f.domainSlowFrames = 0;
      if (f.config.id === 'escanor') {
        f.adaptBuffFrames = 200;
        const heal = this.isHealingBlocked(f) ? 0 : 135;
        if (heal > 0) {
          f.hp = Math.min(f.maxHpCurrent, f.hp + heal);
          f.displayHp = Math.max(f.displayHp, f.hp);
          this.setStatus(f, `PRIDE +${heal} HP`, '#fde047', 54);
          this.setCallout('PRIDE FLARE', 'SOLAR HEAL + BURST', 'gold', 38);
        } else {
          this.setStatus(f, 'PRIDE ARMOR · NO HEAL', '#fde047', 54);
          this.setCallout('PRIDE FLARE', 'HEAL BLOCKED', 'gold', 38);
        }
        // Knock back close threats with a radiant solar flare ring!
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'escanor',
          kind: 'flameRing',
          x: f.x,
          y: f.y - 30,
          originX: f.x,
          originY: f.y - 30,
          vx: 0,
          vy: 0,
          w: 96,
          h: 84,
          damage: Math.round(dmg * 0.52),
          chipDamage: 14,
          knockbackX: f.facing * 8.4,
          knockbackY: -3.8,
          hitstun: 26,
          life: 24,
          maxLife: 24,
          color: '#f59e0b',
          brightColor: '#fef9c3',
          hasHit: false,
          frame: 0,
        });
        this.spawnImpactRing(f.x, f.y - 38, '#fde047', 66);
        sound.superFreeze();
        return;
      }
      f.adaptBuffFrames = 260;
      const heal = this.isHealingBlocked(f) ? 0 : 180;
      if (heal > 0) {
        f.hp = Math.min(f.maxHpCurrent, f.hp + heal);
        f.displayHp = Math.max(f.displayHp, f.hp);
        this.setStatus(f, `ADAPTED +${heal} HP`, '#fde047', 54);
        this.setCallout('WHEEL ADAPTATION', 'HEAL + ARMOR', 'gold', 38);
      } else {
        this.setStatus(f, 'ADAPT ARMOR · NO HEAL', '#fde047', 54);
        this.setCallout('WHEEL ADAPTATION', 'HEAL BLOCKED', 'gold', 38);
      }
      this.spawnImpactRing(f.x, f.y - 40, '#fde047', 52);
      sound.superFreeze();
      return;
    }

    // Transformed / Awakened [3] special moveset (unique Form 1 & Form 2 moves!)
    if (this.usesAwakenedKit(f)) {
      const spec = getAwakenedKit(f.config.id, f.formLevel).skill3;
      f.cdSummon = Math.round(spec.cooldownFrames * this.getCooldownMult(f));
      this.executeAwakenedMove(f, opp, spec);
      return;
    }

    // Canon Special Techniques (no fake companions for Goku, Luffy, Ichigo, Gojo!)
    if (behavior === 'technique') {
      f.cdSummon = Math.round(sCfg.cooldownFrames * this.getCooldownMult(f));
      f.state = 'skill2';
      f.stateFrame = 0;
      f.invulnFrames = 14;
      this.setCallout(sCfg.name.toUpperCase(), f.config.name, 'gold', 34);
      sound.special();
      this.triggerShake(5, 12);

      if (f.config.id === 'gojo') {
        // Gojo Lapse: Blue gravitational singularity pulling the opponent in!
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'gojo',
          kind: 'orb',
          x: f.x + f.facing * 52,
          y: f.y - 32,
          originX: f.x,
          originY: f.y,
          vx: f.facing * 2.2,
          vy: 0,
          w: 44,
          h: 44,
          damage: Math.round(dmg * 0.8),
          chipDamage: 18,
          knockbackX: 0,
          knockbackY: -1.8,
          hitstun: 22,
          life: 110,
          maxLife: 110,
          color: '#0284c7',
          brightColor: '#e0f2fe',
          hasHit: false,
          multiHit: true,
          pullTarget: true,
          frame: 0,
        });
        this.spawnImpactRing(f.x + f.facing * 52, f.y - 32, '#38bdf8', 46);
      } else if (f.config.id === 'goku') {
        // Goku Dragon Fist: blazing golden dash rush + dragon wave!
        f.vx = f.facing * 12.5;
        this.spawnImpactRing(f.x, f.y - 30, '#facc15', 44);
        this.spawnSparks(f.x, f.y - 30, '#facc15', '#ffffff', 16);
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'goku',
          kind: 'beam',
          x: f.x + f.facing * 32,
          y: f.y - 30,
          originX: f.x + f.facing * 18,
          originY: f.y - 30,
          vx: f.facing * 13,
          vy: 0,
          w: 38,
          h: 36,
          damage: Math.round(dmg * 1.15),
          chipDamage: 24,
          knockbackX: f.facing * 7.8,
          knockbackY: -3.4,
          hitstun: 26,
          life: 24,
          maxLife: 24,
          color: '#facc15',
          brightColor: '#fefce8',
          hasHit: false,
          frame: 0,
        });
      } else if (f.config.id === 'luffy') {
        // Luffy Elephant Gatling: 5-fist staggered Haki barrage burst!
        f.vx = f.facing * 5.2;
        for (let k = 0; k < 5; k++) {
          const isLead = k === 0;
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'luffy',
            kind: isLead ? 'rubberWhip' : 'fist',
            x: f.x + f.facing * (18 + k * 14),
            y: f.y - 18 - ((k * 13) % 28),
            originX: f.x,
            originY: f.y - 26,
            vx: f.facing * (13.5 + k * 0.9),
            vy: ((k % 3) - 1) * 0.55,
            w: isLead ? 40 : 30,
            h: isLead ? 32 : 24,
            damage: Math.round(dmg * 0.28),
            chipDamage: 6,
            knockbackX: f.facing * (k === 4 ? 7.8 : 3.2),
            knockbackY: k === 4 ? -3.6 : -1.0,
            hitstun: 18,
            life: isLead ? 24 : 26 + k * 3,
            maxLife: isLead ? 24 : 26 + k * 3,
            color: '#18181b',
            brightColor: k % 2 === 0 ? '#ef4444' : '#fde047',
            hasHit: false,
            frame: 0,
          });
        }
      } else if (f.config.id === 'ichigo') {
        // Ichigo Getsuga Jujisho: twin crossing crimson-black slash waves!
        for (const offsetY of [-44, -22]) {
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'ichigo',
            kind: 'getsuga',
            x: f.x + f.facing * 30,
            y: f.y + offsetY,
            originX: f.x,
            originY: f.y,
            vx: f.facing * 8.4,
            vy: 0,
            w: 38,
            h: 64,
            damage: Math.round(dmg * 0.65),
            chipDamage: 18,
            knockbackX: f.facing * 6.0,
            knockbackY: -2.8,
            hitstun: 24,
            life: 58,
            maxLife: 58,
            color: '#e11d48',
            brightColor: '#09090b',
            hasHit: false,
            frame: 0,
          });
        }
      } else if (f.config.id === 'yuji') {
        // Yuji Divergent Soul Break: instant black-flash shockpoint right on target!
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'yuji',
          kind: 'blackFlash',
          x: opp.x,
          y: opp.y - 28,
          originX: f.x,
          originY: f.y - 28,
          vx: 0,
          vy: 0,
          w: 68,
          h: 68,
          damage: Math.round(dmg * 1.12),
          chipDamage: 24,
          knockbackX: f.facing * 7.8,
          knockbackY: -4.2,
          hitstun: 30,
          life: 24,
          maxLife: 24,
          color: '#09090b',
          brightColor: '#ef4444',
          hasHit: false,
          frame: 0,
        });
      } else if (f.config.id === 'zoro') {
        // Zoro Nine-Sword Asura: fanning emerald-purple phantom slashes!
        for (let k = 0; k < 3; k++) {
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'zoro',
            kind: 'slashWave',
            x: f.x + f.facing * (24 + k * 10),
            y: f.y - 16 - k * 14,
            originX: f.x,
            originY: f.y,
            vx: f.facing * (10 + k * 1.1),
            vy: 0,
            w: 46,
            h: 20,
            damage: Math.round(dmg * 0.38),
            chipDamage: 10,
            knockbackX: f.facing * 4.6,
            knockbackY: -1.8,
            hitstun: 20,
            life: 42,
            maxLife: 42,
            color: k % 2 === 0 ? '#22c55e' : '#a855f7',
            brightColor: '#ffffff',
            hasHit: false,
            frame: 0,
          });
        }
      } else if (f.config.id === 'vegeta') {
        // Vegeta Big Bang Attack: dense blazing cyan-gold energy sphere!
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'vegeta',
          kind: 'orb',
          x: f.x + f.facing * 32,
          y: f.y - 30,
          originX: f.x,
          originY: f.y,
          vx: f.facing * 6.8,
          vy: 0,
          w: 48,
          h: 48,
          damage: Math.round(dmg * 1.12),
          chipDamage: 24,
          knockbackX: f.facing * 7.6,
          knockbackY: -3.6,
          hitstun: 28,
          life: 72,
          maxLife: 72,
          color: '#38bdf8',
          brightColor: '#fef08a',
          hasHit: false,
          multiHit: true,
          frame: 0,
        });
      } else if (f.config.id === 'toji') {
        // Toji Inverted Spear of Heaven on real animated steel chain!
        f.vx = f.facing * 8;
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'toji',
          kind: 'chainSpear',
          x: f.x + f.facing * 24,
          y: f.y - 26,
          originX: f.x,
          originY: f.y - 26,
          vx: f.facing * 15,
          vy: 0,
          w: 46,
          h: 28,
          damage: Math.round(dmg * 1.1),
          chipDamage: 22,
          knockbackX: -f.facing * 5.2,
          knockbackY: -2.4,
          hitstun: 28,
          life: 32,
          maxLife: 32,
          color: '#94a3b8',
          brightColor: '#38bdf8',
          hasHit: false,
          frame: 0,
        });
      } else if (f.config.id === 'tanjiro') {
        // Constant Flux: dual water/fire spiraling dragon wave!
        f.vx = f.facing * 8.5;
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'tanjiro',
          kind: 'fluxDragon',
          x: f.x + f.facing * 32,
          y: f.y - 30,
          originX: f.x,
          originY: f.y,
          vx: f.facing * 9.4,
          vy: 0,
          w: 70,
          h: 46,
          damage: Math.round(dmg * 1.12),
          chipDamage: 22,
          knockbackX: f.facing * 7.0,
          knockbackY: -3.4,
          hitstun: 26,
          life: 52,
          maxLife: 52,
          color: '#0ea5e9',
          brightColor: '#f97316',
          hasHit: false,
          frame: 0,
        });
      } else if (f.config.id === 'levi') {
        // Ackerman Thunder Spear: flies on wire, sticks with ticking fuse, then detonates!
        f.vx = -f.facing * 3.5;
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'levi',
          kind: 'thunderSpear',
          x: f.x + f.facing * 26,
          y: f.y - 28,
          originX: f.x,
          originY: f.y - 28,
          targetX: clamp(opp.x, STAGE_LEFT + 20, STAGE_RIGHT - 20),
          targetY: opp.y - 28,
          vx: f.facing * 13.5,
          vy: 0,
          w: 44,
          h: 22,
          damage: Math.round(dmg * 1.14),
          chipDamage: 24,
          knockbackX: f.facing * 7.8,
          knockbackY: -4.2,
          hitstun: 30,
          life: 32,
          maxLife: 32,
          color: '#facc15',
          brightColor: '#f97316',
          hasHit: false,
          impactDone: false,
          frame: 0,
        });
      } else if (f.config.id === 'saitama') {
        // Serious Side Hops: rapid dust-blur blink rush + shock ring + brief invuln!
        f.invulnFrames = 26;
        this.spawnSparks(f.x, f.y - 24, '#e2e8f0', '#ffffff', 14);
        f.x = clamp(opp.x - f.facing * 42, STAGE_LEFT + 18, STAGE_RIGHT - 18);
        f.facing = opp.x >= f.x ? 1 : -1;
        this.spawnImpactRing(f.x, f.y - 28, '#ffffff', 60);
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'saitama',
          kind: 'seriousShockCone',
          x: f.x + f.facing * 26,
          y: f.y - 30,
          originX: f.x,
          originY: f.y,
          vx: f.facing * 12.6,
          vy: 0,
          w: 70,
          h: 68,
          damage: Math.round(dmg * 1.16),
          chipDamage: 26,
          knockbackX: f.facing * 10.6,
          knockbackY: -4.2,
          hitstun: 30,
          life: 30,
          maxLife: 30,
          color: '#ffffff',
          brightColor: '#e2e8f0',
          hasHit: false,
          frame: 0,
        });
      } else if (f.config.id === 'broly') {
        // Rage Roar: green expanding shockwave dome around Broly!
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'broly',
          kind: 'explosionDome',
          x: f.x,
          y: f.y - 26,
          originX: f.x,
          originY: f.y - 26,
          vx: 0,
          vy: 0,
          w: 36,
          h: 36,
          damage: Math.round(dmg * 1.12),
          chipDamage: 24,
          knockbackX: f.facing * 7.8,
          knockbackY: -4.2,
          hitstun: 28,
          life: 30,
          maxLife: 30,
          color: '#16a34a',
          brightColor: '#dcfce7',
          hasHit: false,
          impactDone: false,
          frame: 0,
        });
      } else if (f.config.id === 'aizen') {
        // Kyoka Suigetsu Shatter: floating mirror shards hovering & shattering diagonally!
        f.x = clamp(opp.x - f.facing * 42, STAGE_LEFT + 14, STAGE_RIGHT - 14);
        f.facing = opp.x >= f.x ? 1 : -1;
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'aizen',
          kind: 'kyokaShatter',
          x: opp.x,
          y: GROUND_Y,
          originX: opp.x,
          originY: GROUND_Y,
          vx: 0,
          vy: 0,
          w: 84,
          h: 88,
          damage: Math.round(dmg * 1.12),
          chipDamage: 22,
          knockbackX: f.facing * 6.8,
          knockbackY: -3.8,
          hitstun: 30,
          life: 32,
          maxLife: 32,
          color: '#c084fc',
          brightColor: '#ffffff',
          hasHit: false,
          frame: 0,
        });
      } else if (f.config.id === 'killua') {
        // Whirlwind Blink: instant Godspeed flash behind target + electric paralysis palm!
        this.spawnSparks(f.x, f.y - 28, '#38bdf8', '#ffffff', 12);
        f.x = clamp(opp.x + (opp.x > LOGICAL_WIDTH / 2 ? -36 : 36), STAGE_LEFT + 16, STAGE_RIGHT - 16);
        f.facing = opp.x >= f.x ? 1 : -1;
        this.spawnImpactRing(f.x, f.y - 28, '#38bdf8', 42);
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'killua',
          kind: 'lightningPalm',
          x: opp.x,
          y: opp.y - 28,
          originX: f.x,
          originY: f.y - 28,
          vx: f.facing * 3.2,
          vy: 0,
          w: 58,
          h: 48,
          damage: Math.round(dmg * 0.96),
          chipDamage: 18,
          knockbackX: f.facing * 4.4,
          knockbackY: -2.4,
          hitstun: 34,
          life: 20,
          maxLife: 20,
          color: '#38bdf8',
          brightColor: '#ffffff',
          hasHit: false,
          frame: 0,
        });
      } else if (f.config.id === 'rengoku') {
        // Scorching Sun: rising vertical Flame Dragon launcher!
        f.vx = f.facing * 8.0;
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'rengoku',
          kind: 'flameDragon',
          x: f.x + f.facing * 36,
          y: GROUND_Y - 22,
          originX: f.x + f.facing * 36,
          originY: GROUND_Y - 12,
          vx: f.facing * 7.2,
          vy: -4.2,
          w: 64,
          h: 56,
          damage: Math.round(dmg * 1.1),
          chipDamage: 22,
          knockbackX: f.facing * 5.2,
          knockbackY: -5.8,
          hitstun: 30,
          life: 44,
          maxLife: 44,
          color: '#f97316',
          brightColor: '#fef08a',
          hasHit: false,
          frame: 0,
        });
      } else if (f.config.id === 'sukuna') {
        // World-Cutting Slash: massive space-splitting crimson-white wave!
        this.spawnImpactRing(f.x + f.facing * 24, f.y - 30, '#fef2f2', 52);
        this.screenFlashAlpha = Math.max(this.screenFlashAlpha, 0.35);
        this.screenFlashColor = '#fca5a5';
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'sukuna',
          kind: 'sukunaDismantle',
          x: f.x + f.facing * 32,
          y: f.y - 32,
          originX: f.x,
          originY: f.y - 32,
          vx: f.facing * 11.2,
          vy: 0,
          w: 58,
          h: 66,
          damage: Math.round(dmg * 1.18),
          chipDamage: 32,
          knockbackX: f.facing * 8.4,
          knockbackY: -2.8,
          hitstun: 28,
          life: 36,
          maxLife: 36,
          color: '#dc2626',
          brightColor: '#fef2f2',
          hasHit: false,
          frame: 0,
        });
        this.timeSlashLines.push({
          x1: Math.max(0, f.x + f.facing * 14),
          y1: f.y - 68,
          x2: clamp(f.x + f.facing * 220, 0, LOGICAL_WIDTH),
          y2: f.y - 8,
          color: '#dc2626',
          bright: '#ffffff',
          life: 16,
          maxLife: 16,
        });
      } else if (f.config.id === 'megumi') {
        // Totality Hound: leaping shadow wolf slash + puddle burst!
        f.vx = f.facing * 7.8;
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'megumi',
          kind: 'shadowPool',
          x: clamp(opp.x, STAGE_LEFT + 32, STAGE_RIGHT - 32),
          y: GROUND_Y - 12,
          originX: f.x,
          originY: GROUND_Y,
          vx: 0,
          vy: 0,
          w: 72,
          h: 42,
          damage: Math.round(dmg * 0.62),
          chipDamage: 16,
          knockbackX: f.facing * 2.5,
          knockbackY: -4.2,
          hitstun: 24,
          life: 52,
          maxLife: 52,
          color: '#0284c7',
          brightColor: '#e0f2fe',
          hasHit: false,
          multiHit: false,
          frame: 0,
        });
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'megumi',
          kind: 'slashWave',
          x: f.x + f.facing * 30,
          y: f.y - 26,
          originX: f.x,
          originY: f.y - 26,
          vx: f.facing * 10.5,
          vy: 0,
          w: 42,
          h: 34,
          damage: Math.round(dmg * 0.72),
          chipDamage: 14,
          knockbackX: f.facing * 6.4,
          knockbackY: -2.6,
          hitstun: 22,
          life: 32,
          maxLife: 32,
          color: '#0f172a',
          brightColor: '#38bdf8',
          hasHit: false,
          frame: 0,
        });
      }
      return;
    }

    // Authentic Companion / Shikigami / Chakra Avatar Summons (Rika, Susanoo, Kurama, Igris)
    f.cdSummon = Math.round(sCfg.cooldownFrames * this.getCooldownMult(f));
    f.state = 'summonCast';
    f.stateFrame = 0;
    f.invulnFrames = 20;
    const callPrefix = sCfg.roleLabel === 'AVATAR' ? 'MANIFEST' : 'SUMMON';
    this.setCallout(`${callPrefix}: ${sCfg.name.toUpperCase()}`, f.config.name, 'gold', 42);
    sound.superFreeze();
    this.spawnImpactRing(f.x + f.facing * 42, GROUND_Y - 34, sCfg.color, 44);
    this.triggerShake(5, 12);

    this.summons.push({
      id: this.nextId++,
      owner: f.slot,
      kind: sCfg.kind,
      name: sCfg.name,
      x: clamp(f.x + f.facing * 46, STAGE_LEFT + 20, STAGE_RIGHT - 20),
      y: GROUND_Y,
      vx: 0,
      vy: 0,
      facing: opp.x >= f.x ? 1 : -1,
      color: sCfg.color,
      brightColor: sCfg.brightColor,
      life: sCfg.durationFrames,
      maxLife: sCfg.durationFrames,
      attackCooldown: 18,
      attackAnim: 0,
      frame: 0,
    });
  }

  private castExtraAbility(f: FighterRuntime, opp: FighterRuntime) {
    if (!f.extraAbility) return;
    const cfg = EXTRA_ABILITIES[f.extraAbility];
    if (!cfg || cfg.kind === 'form') return;
    f.cdExtra = Math.round(cfg.cooldownFrames * this.getCooldownMult(f));
    f.state = 'summonCast';
    f.stateFrame = 0;
    f.invulnFrames = 28;

    if (f.extraAbility === 'summon_mahoraga') {
      // Remove any existing extra Mahoraga owned by this player so it refreshes cleanly
      this.summons = this.summons.filter((s) => !(s.owner === f.slot && s.isExtraSummon));
      // Immediate Wheel Adaptation burst on Sukuna!
      f.domainStunnedFrames = 0;
      f.domainSlowFrames = 0;
      f.domainSilencedFrames = 0;
      f.adaptBuffFrames = Math.max(f.adaptBuffFrames, 240);
      const heal = this.isHealingBlocked(f) ? 0 : 120;
      if (heal > 0) {
        f.hp = Math.min(f.maxHpCurrent, f.hp + heal);
        f.displayHp = Math.max(f.displayHp, f.hp);
        this.spawnDamagePopup(f.x, f.y - 54, `+${heal}`, '#fde047', false);
      }
      this.setStatus(f, 'MAHORAGA ADAPTATION!', '#fde047', 65);
      this.setCallout('MAHORAGA SUMMONED', 'DIVINE GENERAL · EXTRA ABILITY', 'gold', 56);
      this.screenFlashAlpha = Math.max(this.screenFlashAlpha, 0.48);
      this.screenFlashColor = '#fef9c3';
      sound.superFreeze();
      this.spawnImpactRing(f.x + f.facing * 44, GROUND_Y - 38, '#fde047', 68);
      this.spawnSparks(f.x + f.facing * 44, GROUND_Y - 38, '#ffffff', '#fde047', 22);
      this.triggerShake(7, 16);

      this.summons.push({
        id: this.nextId++,
        owner: f.slot,
        kind: 'mahoraga',
        name: 'Mahoraga',
        x: clamp(f.x + f.facing * 50, STAGE_LEFT + 22, STAGE_RIGHT - 22),
        y: GROUND_Y,
        vx: 0,
        vy: 0,
        facing: opp.x >= f.x ? 1 : -1,
        color: cfg.color,
        brightColor: cfg.brightColor,
        life: cfg.durationFrames,
        maxLife: cfg.durationFrames,
        attackCooldown: 16,
        attackAnim: 0,
        frame: 0,
        isExtraSummon: true,
        specialCooldown: 55,
        specialStep: 0,
      });
    } else if (f.extraAbility === 'summon_igris') {
      // Remove any existing extra Shadow Igris owned by this player
      this.summons = this.summons.filter((s) => !(s.owner === f.slot && s.isExtraSummon));
      this.setStatus(f, 'ARISE · SHADOW IGRIS!', '#c084fc', 65);
      this.setCallout('IGRIS ARISEN', 'SHADOW COMMANDER · EXTRA ABILITY', 'gold', 56);
      this.screenFlashAlpha = Math.max(this.screenFlashAlpha, 0.42);
      this.screenFlashColor = '#7e22ce';
      sound.superFreeze();
      this.spawnImpactRing(f.x + f.facing * 44, GROUND_Y - 38, '#a855f7', 68);
      this.spawnSparks(f.x + f.facing * 44, GROUND_Y - 38, '#c084fc', '#09090b', 24);
      this.triggerShake(7, 16);

      this.summons.push({
        id: this.nextId++,
        owner: f.slot,
        kind: 'igris',
        name: 'Shadow Igris',
        x: clamp(f.x + f.facing * 46, STAGE_LEFT + 22, STAGE_RIGHT - 22),
        y: GROUND_Y,
        vx: 0,
        vy: 0,
        facing: opp.x >= f.x ? 1 : -1,
        color: '#4c1d95',
        brightColor: '#c084fc',
        life: cfg.durationFrames,
        maxLife: cfg.durationFrames,
        attackCooldown: 14,
        attackAnim: 0,
        frame: 0,
        isExtraSummon: true,
        shadowTint: true,
        specialCooldown: 48,
        specialStep: 0,
      });
    }
  }

  private getEffectiveDomain(f: FighterRuntime): FighterConfig['domain'] & {
    effectLabel?: string;
    ultSpec?: AwakenedUltimateSpec;
  } {
    if (f.visualVariant === 'mahito_boss') {
      return {
        kind: 'self_embodiment',
        name: 'Self-Embodiment of Perfection',
        shortLabel: 'Self-Embod.',
        roleLabel: 'DOMAIN',
        isDomain: true,
        cooldownFrames: 520,
        durationFrames: 250,
        skyTop: '#090418',
        skyBottom: '#3b0764',
        accent: '#c084fc',
        bright: '#f5d0fe',
        effectLabel: 'IDLE TRANSFIGURATION · SOUL LOCK',
      };
    }
    const base = f.config.domain;
    const evolved = getAwakenedUltimate(f.config.id, f.formLevel);
    if (!evolved) return base;
    return {
      kind: evolved.kind ?? base.kind,
      name: evolved.name,
      shortLabel: evolved.shortLabel,
      roleLabel: evolved.roleLabel,
      isDomain: evolved.isDomain ?? base.isDomain,
      cooldownFrames: evolved.cooldownFrames,
      durationFrames: evolved.durationFrames ?? base.durationFrames,
      skyTop: evolved.skyTop ?? base.skyTop,
      skyBottom: evolved.skyBottom ?? base.skyBottom,
      accent: evolved.accent,
      bright: evolved.bright,
      effectLabel: evolved.effectLabel,
      ultSpec: evolved,
    };
  }

  private getDomainEffectLabel(kind: string, override?: string): string {
    if (override) return override;
    if (kind === 'void') return 'FULL LOCK · BUFFS OFF';
    if (kind === 'shrine') return 'CLEAVE + GUARD SHRED';
    if (kind === 'shadow_garden') return 'SLOW · NO DASH';
    if (kind === 'monarch_domain') return 'SLOW · SHADOW DRAIN';
    if (kind === 'mutual_love') return 'SLASH + RCE HEAL';
    if (kind === 'benevolent_shrine') return 'METER STEAL · NO HEAL';
    if (kind === 'self_embodiment') return 'IDLE TRANSFIGURATION · SOUL LOCK';
    if (kind === 'tsukuyomi') return 'GENJUTSU · BUFFS OFF';
    return 'SURE-HIT';
  }

  private startDomainClash() {
    this.activeDomain = null;
    this.cutIn = null;
    this.cutInCallback = null;
    this.cutInOwnerIsDomain = false;
    this.pendingAiClashFrames = 0;
    this.projectiles = [];
    this.phase = 'DOMAIN_CLASH';
    this.fighters[0].cdDomain = Math.round(this.getEffectiveDomain(this.fighters[0]).cooldownFrames * this.getCooldownMult(this.fighters[0]));
    this.fighters[1].cdDomain = Math.round(this.getEffectiveDomain(this.fighters[1]).cooldownFrames * this.getCooldownMult(this.fighters[1]));
    this.fighters[0].domainStunnedFrames = 0;
    this.fighters[1].domainStunnedFrames = 0;
    this.fighters[0].stunFrames = 0;
    this.fighters[1].stunFrames = 0;
    this.domainClash = {
      phase: 'INTRO',
      frame: 0,
      elapsedSec: 0,
      lastBeat: 'BLACKOUT',
      mashFramesLeft: 600,
      meter: 50,
      p1Clicks: 0,
      p2Clicks: 0,
      aiTapCooldown: 12,
      winner: null,
    };
    this.screenFlashAlpha = 0.9;
    this.screenFlashColor = '#ffffff';
    this.triggerShake(10, 28);
    sound.superFreeze();
    sound.playDomainClashMusic();
    this.pushHud(true);
  }

  private finishDomainClash(winner: 0 | 1) {
    const dc = this.domainClash;
    if (!dc || dc.phase === 'RESOLVE') return;
    dc.phase = 'RESOLVE';
    dc.frame = 0;
    dc.winner = winner;
    this.screenFlashAlpha = 0.92;
    this.screenFlashColor = this.getEffectiveDomain(this.fighters[winner]).bright;
    this.triggerShake(12, 32);
    sound.domainShatter();
    this.pushHud(true);
  }

  private applyDomainOverdriveBonus(
    f: FighterRuntime,
    opp: FighterRuntime,
    d: FighterConfig['domain'] & { effectLabel?: string; ultSpec?: AwakenedUltimateSpec }
  ) {
    const spec = d.ultSpec;
    if (!spec) return;
    const dmgMult = this.getDamageMult(f);
    if (spec.healAmount && spec.healAmount > 0) {
      f.hp = Math.min(f.maxHpCurrent, f.hp + spec.healAmount);
      f.displayHp = Math.max(f.displayHp, f.hp);
      this.spawnDamagePopup(f.x, f.y - 62, `+${spec.healAmount} HP`, '#4ade80', true);
    }
    if (d.kind === 'void') {
      // Gojo Form 1 fires Blue orb; Form 2 fires 200% Hollow Purple sphere!
      const isHollow = f.formLevel === 2;
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'gojo',
        kind: 'orb',
        x: f.x + f.facing * 42,
        y: f.y - 40,
        originX: f.x,
        originY: f.y - 40,
        vx: f.facing * (isHollow ? 5.6 : 4.8),
        vy: 0,
        w: isHollow ? 86 : 62,
        h: isHollow ? 86 : 62,
        damage: Math.round(spec.damage * dmgMult),
        chipDamage: spec.chipDamage,
        knockbackX: f.facing * (isHollow ? 9.4 : 6.4),
        knockbackY: -4.2,
        hitstun: 36,
        life: 96,
        maxLife: 96,
        color: isHollow ? '#a855f7' : '#38bdf8',
        brightColor: '#ffffff',
        hasHit: false,
        multiHit: true,
        pullTarget: !isHollow,
        frame: 0,
      });
    } else if (d.kind === 'shrine') {
      if (f.formLevel === 1) {
        // Sukuna Form 1: Fuga Arrow!
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'sukuna',
          kind: 'arrow',
          x: f.x + f.facing * 36,
          y: f.y - 34,
          originX: f.x,
          originY: f.y - 34,
          vx: f.facing * 11.4,
          vy: 0,
          w: 72,
          h: 34,
          damage: Math.round(spec.damage * dmgMult),
          chipDamage: spec.chipDamage,
          knockbackX: f.facing * 8.2,
          knockbackY: -4.0,
          hitstun: 32,
          life: 62,
          maxLife: 62,
          color: '#ea580c',
          brightColor: '#fef08a',
          hasHit: false,
          frame: 0,
        });
      } else {
        // Sukuna Form 2: World-Cutting Shrine + crimson Flame Wall!
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'sukuna',
          kind: 'flameWall',
          x: f.x + f.facing * 34,
          y: GROUND_Y - 32,
          originX: f.x + f.facing * 28,
          originY: GROUND_Y - 32,
          vx: f.facing * 8.2,
          vy: 0,
          w: 72,
          h: 82,
          damage: Math.round(spec.damage * dmgMult),
          chipDamage: spec.chipDamage,
          knockbackX: f.facing * 8.6,
          knockbackY: -4.6,
          hitstun: 34,
          life: 52,
          maxLife: 52,
          color: '#dc2626',
          brightColor: '#fef08a',
          hasHit: false,
          frame: 0,
        });
      }
    } else if (d.kind === 'benevolent_shrine') {
      // Yuji Form 1: 1 Black Flash; Form 2: Twin Black Flash bursts!
      const bursts = f.formLevel === 2 ? 2 : 1;
      for (let b = 0; b < bursts; b++) {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'yuji',
          kind: 'blackFlash',
          x: clamp(opp.x + (b === 1 ? -f.facing * 26 : 0), STAGE_LEFT + 18, STAGE_RIGHT - 18),
          y: opp.y - 28 - b * 14,
          originX: f.x,
          originY: f.y - 28,
          vx: 0,
          vy: 0,
          w: 76,
          h: 76,
          damage: Math.round((spec.damage / bursts) * dmgMult),
          chipDamage: Math.round(spec.chipDamage / bursts),
          knockbackX: f.facing * 7.8,
          knockbackY: -4.6,
          hitstun: 34,
          life: 28 + b * 10,
          maxLife: 28 + b * 10,
          color: '#09090b',
          brightColor: b === 0 ? '#ef4444' : '#fde047',
          hasHit: false,
          frame: 0,
        });
      }
    } else if (d.kind === 'shadow_garden' || d.kind === 'monarch_domain') {
      if (spec.cloneCount && spec.cloneCount > 0) {
        this.spawnCloneSquad(
          f,
          opp,
          spec.cloneCount,
          spec.cloneVariant ?? 'monarch',
          20,
          56,
          36,
          d.accent,
          d.bright,
          d.shortLabel
        );
      }
      if (d.kind === 'shadow_garden' && f.formLevel === 2) {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'megumi',
          kind: 'wheelJudgment',
          x: opp.x,
          y: GROUND_Y,
          originX: opp.x,
          originY: 54,
          vx: 0,
          vy: 0,
          w: 78,
          h: GROUND_Y,
          damage: Math.round(spec.damage * dmgMult),
          chipDamage: spec.chipDamage,
          knockbackX: f.facing * 7.2,
          knockbackY: -4.8,
          hitstun: 34,
          life: 44,
          maxLife: 44,
          color: '#f59e0b',
          brightColor: '#fef08a',
          hasHit: false,
          impactDone: false,
          frame: 0,
        });
      }
    } else if (d.kind === 'mutual_love') {
      if (f.formLevel === 1) {
        // Yuta Form 1: Jacob's Ladder sky bolt!
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'yuta',
          kind: 'lightning',
          x: opp.x,
          y: GROUND_Y,
          originX: opp.x,
          originY: 0,
          vx: 0,
          vy: 0,
          w: 68,
          h: GROUND_Y,
          damage: Math.round(spec.damage * dmgMult),
          chipDamage: spec.chipDamage,
          knockbackX: f.facing * 6.8,
          knockbackY: -4.8,
          hitstun: 34,
          life: 36,
          maxLife: 36,
          color: '#f472b6',
          brightColor: '#fef08a',
          hasHit: false,
          frame: 0,
        });
      } else {
        // Yuta Form 2: Pure Love beam cannon!
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'yuta',
          kind: 'beam',
          x: f.x + f.facing * 32,
          y: f.y - 34,
          originX: f.x + f.facing * 32,
          originY: f.y - 34,
          vx: f.facing * 13.5,
          vy: 0,
          w: 58,
          h: 64,
          damage: Math.round(spec.damage * dmgMult),
          chipDamage: spec.chipDamage,
          knockbackX: f.facing * 8.6,
          knockbackY: -4.4,
          hitstun: 34,
          life: 44,
          maxLife: 44,
          color: '#ec4899',
          brightColor: '#ffffff',
          hasHit: false,
          frame: 0,
        });
      }
    }
  }

  private activateWinnerDomain(winner: FighterRuntime, loser: FighterRuntime) {
    const d = this.getEffectiveDomain(winner);
    this.activeDomain = {
      owner: winner.slot,
      kind: d.kind,
      name: d.name,
      effectLabel: this.getDomainEffectLabel(d.kind, d.effectLabel),
      skyTop: d.skyTop,
      skyBottom: d.skyBottom,
      accent: d.accent,
      bright: d.bright,
      timer: d.durationFrames,
      maxTimer: d.durationFrames,
      tickFrame: 0,
      slashes: [],
    };
    // Balanced domain shatter penalty on the clash loser!
    const shatterDmg = 125;
    loser.hp = Math.max(0, loser.hp - shatterDmg);
    winner.damageDealtMatch += shatterDmg;
    loser.flashFrames = 10;
    loser.domainStunnedFrames = d.kind === 'void' ? d.durationFrames : 50;
    if (d.kind === 'void') {
      loser.domainSilencedFrames = d.durationFrames;
      loser.adaptBuffFrames = 0;
      loser.perfectParryFrames = 0;
      this.projectiles = this.projectiles.filter((p) => p.owner !== loser.slot);
    } else if (d.kind === 'shrine') {
      this.projectiles = this.projectiles.filter((p) => p.owner !== loser.slot);
    }
    this.applyDomainOverdriveBonus(winner, loser, d);
    loser.vx = winner.facing * 6.4;
    this.setStatus(loser, d.kind === 'void' ? 'VOID LOCKED!' : 'DOMAIN SHATTERED!', d.kind === 'void' ? '#a5f3fc' : '#ef4444', 66);
    this.setCallout(`${winner.config.name} WINS CLASH!`, d.name.toUpperCase(), 'gold', 56);
    if (d.kind === 'shrine') {
      for (let k = 0; k < 6; k++) {
        this.activeDomain.slashes.push({
          x: loser.x + (Math.random() - 0.5) * 52,
          y: loser.y - 12 - Math.random() * 48,
          angle: (k * Math.PI) / 6 + 0.25,
          len: 136,
          color: '#ef4444',
          bright: '#ffffff',
          life: 20,
          maxLife: 20,
          width: 4,
        });
      }
    }
    this.spawnDamagePopup(loser.x, loser.y - 54, `-${shatterDmg}!`, '#f87171', true);
    this.spawnImpactRing(loser.x, loser.y - 32, d.bright, 76);
    this.spawnImpactRing(loser.x, loser.y - 32, d.accent, 52);
    this.spawnSparks(loser.x, loser.y - 32, d.accent, '#ffffff', 28);
    this.screenFlashAlpha = 0.72;
    this.screenFlashColor = d.bright;
    this.triggerShake(9, 24);
  }

  private castEvolvedUltimate(
    f: FighterRuntime,
    opp: FighterRuntime,
    d: FighterConfig['domain'] & { effectLabel?: string; ultSpec?: AwakenedUltimateSpec },
    spec: AwakenedUltimateSpec
  ) {
    const dmgMult = this.getDamageMult(f);
    const dmg = Math.round(spec.damage * dmgMult);
    const chip = spec.chipDamage;
    const stun = spec.stunFrames ?? 40;
    const style = spec.ultStyle;

    if (spec.healAmount && spec.healAmount > 0) {
      f.hp = Math.min(f.maxHpCurrent, f.hp + spec.healAmount);
      f.displayHp = Math.max(f.displayHp, f.hp);
      this.spawnDamagePopup(f.x, f.y - 62, `+${spec.healAmount} HP`, '#4ade80', true);
    }

    if (style === 'tsukuyomi_wave' || style === 'tsukuyomi_clones' || style === 'tsukuyomi_meteor') {
      this.activeDomain = {
        owner: f.slot,
        kind: 'tsukuyomi',
        name: d.name,
        effectLabel: this.getDomainEffectLabel('tsukuyomi', spec.effectLabel),
        skyTop: d.skyTop,
        skyBottom: d.skyBottom,
        accent: d.accent,
        bright: d.bright,
        timer: d.durationFrames,
        maxTimer: d.durationFrames,
        tickFrame: 0,
        slashes: [],
      };
      opp.domainStunnedFrames = stun;
      opp.domainSilencedFrames = Math.max(opp.domainSilencedFrames, Math.floor(d.durationFrames * 0.65));
      opp.adaptBuffFrames = 0;
      if (style === 'tsukuyomi_wave') {
        for (let k = 0; k < 2; k++) {
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: f.config.id,
            kind: 'getsuga',
            x: f.x + f.facing * (34 + k * 28),
            y: f.y - 44 - k * 14,
            originX: f.x,
            originY: f.y,
            vx: f.facing * (9.2 + k * 1.4),
            vy: 0,
            w: 62,
            h: 126,
            damage: Math.round(dmg * 0.56),
            chipDamage: Math.round(chip * 0.56),
            knockbackX: f.facing * 7.8,
            knockbackY: -4.2,
            hitstun: 32,
            life: 60,
            maxLife: 60,
            color: d.accent,
            brightColor: d.bright,
            hasHit: false,
            frame: 0,
          });
        }
      } else if (style === 'tsukuyomi_clones') {
        this.spawnCloneSquad(
          f,
          opp,
          spec.cloneCount ?? 4,
          spec.cloneVariant ?? 'crow',
          Math.round(dmg * 0.14),
          Math.round(dmg * 0.3),
          48,
          d.accent,
          d.bright,
          d.shortLabel
        );
      } else {
        this.spawnCloneSquad(
          f,
          opp,
          spec.cloneCount ?? 4,
          spec.cloneVariant ?? 'shadow',
          Math.round(dmg * 0.1),
          Math.round(dmg * 0.2),
          40,
          d.accent,
          d.bright,
          d.shortLabel
        );
        const tx = clamp(opp.x, STAGE_LEFT + 32, STAGE_RIGHT - 32);
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: f.config.id,
          kind: 'meteor',
          x: tx - f.facing * 120,
          y: -76,
          originX: tx - f.facing * 120,
          originY: -76,
          targetX: tx,
          targetY: GROUND_Y - 18,
          vx: 0,
          vy: 0,
          w: 88,
          h: 88,
          damage: Math.round(dmg * 0.65),
          chipDamage: Math.round(chip * 0.65),
          knockbackX: f.facing * 8.4,
          knockbackY: -6.0,
          hitstun: 40,
          life: 52,
          maxLife: 52,
          color: d.accent,
          brightColor: d.bright,
          hasHit: false,
          impactDone: false,
          frame: 0,
        });
      }
      this.setStatus(opp, d.shortLabel.toUpperCase() + '!', d.accent, 58);
      return;
    }

    if (style === 'mega_wave') {
      if (spec.cloneCount && spec.cloneCount > 0) {
        this.spawnCloneSquad(
          f,
          opp,
          spec.cloneCount,
          spec.cloneVariant ?? 'haki',
          Math.round(dmg * 0.08),
          Math.round(dmg * 0.16),
          32,
          d.accent,
          d.bright,
          d.shortLabel
        );
      }
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'getsuga',
        x: f.x + f.facing * 44,
        y: f.y - 62,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 9.8,
        vy: 0,
        w: 84,
        h: 164,
        damage: dmg,
        chipDamage: chip,
        knockbackX: f.facing * 9.6,
        knockbackY: -5.2,
        hitstun: stun,
        life: 72,
        maxLife: 72,
        color: d.accent,
        brightColor: d.bright,
        hasHit: false,
        frame: 0,
      });
    } else if (style === 'twin_wave') {
      if (spec.cloneCount && spec.cloneCount > 0) {
        this.spawnCloneSquad(
          f,
          opp,
          spec.cloneCount,
          spec.cloneVariant ?? 'shadow',
          Math.round(dmg * 0.09),
          Math.round(dmg * 0.18),
          30,
          d.accent,
          d.bright,
          d.shortLabel
        );
      }
      const isNaruto = f.config.id === 'naruto';
      for (let k = 0; k < 2; k++) {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: f.config.id,
          kind: isNaruto ? 'shuriken' : 'getsuga',
          x: f.x + f.facing * (34 + k * 28),
          y: f.y - (isNaruto ? 30 + k * 36 : 44 + k * 24),
          originX: f.x,
          originY: f.y,
          vx: f.facing * (isNaruto ? 7.2 + k * 1.1 : 9.4 + k * 1.4),
          vy: 0,
          w: isNaruto ? 74 : 68,
          h: isNaruto ? 74 : 138,
          damage: Math.round(dmg * 0.56),
          chipDamage: Math.round(chip * 0.56),
          knockbackX: f.facing * 8.4,
          knockbackY: -4.8,
          hitstun: 36,
          life: 78,
          maxLife: 78,
          color: k === 0 ? d.accent : d.bright,
          brightColor: '#ffffff',
          hasHit: false,
          multiHit: isNaruto,
          frame: 0,
        });
      }
    } else if (style === 'clone_storm_ult') {
      const cnt = spec.cloneCount ?? 4;
      this.spawnCloneSquad(
        f,
        opp,
        cnt,
        spec.cloneVariant ?? 'shadow',
        Math.round(dmg * 0.12),
        Math.round(dmg * 0.24),
        42,
        d.accent,
        d.bright,
        d.shortLabel
      );
      const isNaruto = f.config.id === 'naruto';
      const isLevi = f.config.id === 'levi';
      if (isLevi) {
        for (let k = 0; k < 2; k++) {
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'levi',
            kind: 'thunderSpear',
            x: f.x + f.facing * (28 + k * 18),
            y: f.y - 24 - k * 18,
            originX: f.x,
            originY: f.y - 24 - k * 18,
            targetX: clamp(opp.x + (k === 0 ? -12 : 12), STAGE_LEFT + 20, STAGE_RIGHT - 20),
            targetY: opp.y - 26,
            vx: f.facing * (13.5 + k),
            vy: 0,
            w: 52,
            h: 26,
            damage: Math.round(dmg * 0.34),
            chipDamage: Math.round(chip * 0.35),
            knockbackX: f.facing * 7.8,
            knockbackY: -4.0,
            hitstun: 32,
            life: 36,
            maxLife: 36,
            color: d.accent,
            brightColor: d.bright,
            hasHit: false,
            impactDone: false,
            frame: 0,
          });
        }
      } else {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: f.config.id,
          kind: isNaruto ? 'shuriken' : 'getsuga',
          x: f.x + f.facing * 42,
          y: f.y - (isNaruto ? 40 : 62),
          originX: f.x,
          originY: f.y,
          vx: f.facing * (isNaruto ? 7.0 : 9.4),
          vy: 0,
          w: isNaruto ? 84 : 74,
          h: isNaruto ? 84 : 148,
          damage: Math.round(dmg * 0.62),
          chipDamage: Math.round(chip * 0.62),
          knockbackX: f.facing * 8.8,
          knockbackY: -5.0,
          hitstun: 38,
          life: 84,
          maxLife: 84,
          color: d.accent,
          brightColor: d.bright,
          hasHit: false,
          multiHit: isNaruto,
          frame: 0,
        });
      }
    } else if (style === 'double_fist') {
      const tx1 = clamp(opp.x - f.facing * 18, STAGE_LEFT + 34, STAGE_RIGHT - 34);
      const tx2 = clamp(opp.x + f.facing * 26, STAGE_LEFT + 34, STAGE_RIGHT - 34);
      [tx1, tx2].forEach((tx, idx) => {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: f.config.id,
          kind: 'bajrangFist',
          x: tx,
          y: -95 - idx * 65,
          originX: tx,
          originY: -120 - idx * 65,
          targetX: tx,
          targetY: GROUND_Y - 36,
          vx: 0,
          vy: 0,
          w: 98,
          h: 88,
          damage: Math.round(dmg * 0.54),
          chipDamage: Math.round(chip * 0.54),
          knockbackX: f.facing * 7.8,
          knockbackY: -5.6,
          hitstun: 38,
          life: 52 + idx * 14,
          maxLife: 52 + idx * 14,
          color: '#18181b',
          brightColor: d.bright,
          hasHit: false,
          impactDone: false,
          frame: 0,
        });
      });
    } else if (style === 'fist_nova') {
      const isLuffy = f.config.id === 'luffy';
      if (isLuffy) {
        const tx = clamp(opp.x, STAGE_LEFT + 36, STAGE_RIGHT - 36);
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'luffy',
          kind: 'bajrangFist',
          x: tx,
          y: -102,
          originX: tx,
          originY: -130,
          targetX: tx,
          targetY: GROUND_Y - 38,
          vx: 0,
          vy: 0,
          w: 122,
          h: 108,
          damage: Math.round(dmg * 0.68),
          chipDamage: Math.round(chip * 0.68),
          knockbackX: f.facing * 9.0,
          knockbackY: -6.4,
          hitstun: 44,
          life: 58,
          maxLife: 58,
          color: '#18181b',
          brightColor: d.bright,
          hasHit: false,
          impactDone: false,
          frame: 0,
        });
      } else {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: f.config.id,
          kind: 'fist',
          x: f.x + f.facing * 44,
          y: f.y - 38,
          originX: f.x,
          originY: f.y,
          vx: f.facing * 12.8,
          vy: 0,
          w: 126,
          h: 100,
          damage: Math.round(dmg * 0.72),
          chipDamage: Math.round(chip * 0.72),
          knockbackX: f.facing * 12.8,
          knockbackY: -5.8,
          hitstun: 46,
          life: 64,
          maxLife: 64,
          color: d.accent,
          brightColor: d.bright,
          hasHit: false,
          frame: 0,
        });
      }
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'explosionDome',
        x: isLuffy ? clamp(opp.x, STAGE_LEFT + 36, STAGE_RIGHT - 36) : f.x,
        y: GROUND_Y - 26,
        originX: isLuffy ? opp.x : f.x,
        originY: GROUND_Y - 26,
        vx: 0,
        vy: 0,
        w: 54,
        h: 54,
        damage: Math.round(dmg * 0.44),
        chipDamage: Math.round(chip * 0.44),
        knockbackX: f.facing * 9.6,
        knockbackY: -6.4,
        hitstun: 42,
        life: 48,
        maxLife: 48,
        color: d.accent,
        brightColor: d.bright,
        hasHit: false,
        impactDone: false,
        frame: 0,
      });
    } else if (style === 'explosion_dome') {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'explosionDome',
        x: f.x,
        y: f.y - 26,
        originX: f.x,
        originY: f.y - 26,
        vx: 0,
        vy: 0,
        w: 62,
        h: 62,
        damage: dmg,
        chipDamage: chip,
        knockbackX: f.facing * 11.2,
        knockbackY: -7.2,
        hitstun: stun,
        life: 52,
        maxLife: 52,
        color: d.accent,
        brightColor: d.bright,
        hasHit: false,
        impactDone: false,
        frame: 0,
      });
    } else if (style === 'dome_and_orb') {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'explosionDome',
        x: f.x,
        y: f.y - 26,
        originX: f.x,
        originY: f.y - 26,
        vx: 0,
        vy: 0,
        w: 54,
        h: 54,
        damage: Math.round(dmg * 0.45),
        chipDamage: Math.round(chip * 0.45),
        knockbackX: f.facing * 8.4,
        knockbackY: -5.4,
        hitstun: 36,
        life: 42,
        maxLife: 42,
        color: d.accent,
        brightColor: d.bright,
        hasHit: false,
        impactDone: false,
        frame: 0,
      });
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'orb',
        x: f.x + f.facing * 48,
        y: f.y - 54,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 5.2,
        vy: 0,
        w: 98,
        h: 98,
        damage: Math.round(dmg * 0.68),
        chipDamage: Math.round(chip * 0.68),
        knockbackX: f.facing * 10.2,
        knockbackY: -5.8,
        hitstun: 42,
        life: 112,
        maxLife: 112,
        color: d.accent,
        brightColor: d.bright,
        hasHit: false,
        multiHit: true,
        frame: 0,
      });
    } else if (style === 'beam_cannon') {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'beam',
        x: f.x + f.facing * 32,
        y: f.y - 34,
        originX: f.x + f.facing * 32,
        originY: f.y - 34,
        vx: f.facing * 14.5,
        vy: 0,
        w: 66,
        h: 72,
        damage: dmg,
        chipDamage: chip,
        knockbackX: f.facing * 9.8,
        knockbackY: -4.8,
        hitstun: stun,
        life: 48,
        maxLife: 48,
        color: d.accent,
        brightColor: d.bright,
        hasHit: false,
        frame: 0,
      });
    } else if (style === 'dome_and_beam') {
      if (f.config.id === 'sasuke') {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'sasuke',
          kind: 'lightning',
          x: opp.x,
          y: GROUND_Y,
          originX: opp.x,
          originY: 0,
          vx: 0,
          vy: 0,
          w: 78,
          h: GROUND_Y,
          damage: Math.round(dmg * 0.45),
          chipDamage: Math.round(chip * 0.45),
          knockbackX: f.facing * 6.8,
          knockbackY: -4.6,
          hitstun: 36,
          life: 36,
          maxLife: 36,
          color: d.accent,
          brightColor: d.bright,
          hasHit: false,
          frame: 0,
        });
      } else {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: f.config.id,
          kind: 'explosionDome',
          x: f.x,
          y: f.y - 26,
          originX: f.x,
          originY: f.y - 26,
          vx: 0,
          vy: 0,
          w: 58,
          h: 58,
          damage: Math.round(dmg * 0.45),
          chipDamage: Math.round(chip * 0.45),
          knockbackX: f.facing * 9.2,
          knockbackY: -5.8,
          hitstun: 38,
          life: 44,
          maxLife: 44,
          color: d.accent,
          brightColor: d.bright,
          hasHit: false,
          impactDone: false,
          frame: 0,
        });
      }
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'beam',
        x: f.x + f.facing * 32,
        y: f.y - 34,
        originX: f.x + f.facing * 32,
        originY: f.y - 34,
        vx: f.facing * 14.5,
        vy: 0,
        w: 68,
        h: 74,
        damage: Math.round(dmg * 0.68),
        chipDamage: Math.round(chip * 0.68),
        knockbackX: f.facing * 10.2,
        knockbackY: -5.0,
        hitstun: 42,
        life: 52,
        maxLife: 52,
        color: d.accent,
        brightColor: d.bright,
        hasHit: false,
        frame: 0,
      });
    } else if (style === 'meteor_rain') {
      const isBroly = f.config.id === 'broly';
      const offsets = [-64, 0, 64];
      offsets.forEach((off, idx) => {
        const tx = clamp(opp.x + off, STAGE_LEFT + 32, STAGE_RIGHT - 32);
        const sx = tx - f.facing * 110;
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: f.config.id,
          kind: isBroly ? 'brolyOrbBurst' : 'meteor',
          x: isBroly ? sx : sx,
          y: -72 - idx * 42,
          originX: sx,
          originY: -72 - idx * 42,
          targetX: tx,
          targetY: GROUND_Y - 18,
          vx: isBroly ? ((tx - sx) / 30) : 0,
          vy: isBroly ? ((GROUND_Y - 18 - (-72 - idx * 42)) / 30) : 0,
          w: 76,
          h: 76,
          damage: Math.round(dmg * 0.37),
          chipDamage: Math.round(chip * 0.37),
          knockbackX: f.facing * 7.4,
          knockbackY: -5.6,
          hitstun: 34,
          life: 48 + idx * 10,
          maxLife: 48 + idx * 10,
          color: d.accent,
          brightColor: d.bright,
          hasHit: false,
          impactDone: false,
          frame: 0,
        });
      });
    } else if (style === 'thunder_volley') {
      for (let k = 0; k < 5; k++) {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: f.config.id,
          kind: 'thunderSpear',
          x: f.x + f.facing * (24 + k * 12),
          y: f.y - 16 - k * 11,
          originX: f.x,
          originY: f.y - 16 - k * 11,
          targetX: clamp(opp.x + (k - 2) * 14, STAGE_LEFT + 20, STAGE_RIGHT - 20),
          targetY: opp.y - 26,
          vx: f.facing * (12.6 + k * 0.6),
          vy: 0,
          w: 48,
          h: 24,
          damage: Math.round(dmg * 0.22),
          chipDamage: Math.round(chip * 0.22),
          knockbackX: f.facing * 6.4,
          knockbackY: -3.2,
          hitstun: 26,
          life: 36,
          maxLife: 36,
          color: d.accent,
          brightColor: d.bright,
          hasHit: false,
          impactDone: false,
          frame: 0,
        });
      }
    } else if (style === 'dragon_twister_ult') {
      for (let k = 0; k < 2; k++) {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: f.config.id,
          kind: 'dragonTwister',
          x: f.x + f.facing * (44 + k * 42),
          y: GROUND_Y - 56,
          originX: f.x,
          originY: GROUND_Y,
          vx: f.facing * (8.6 + k * 1.4),
          vy: 0,
          w: 72,
          h: 128,
          damage: Math.round(dmg * 0.56),
          chipDamage: Math.round(chip * 0.56),
          knockbackX: f.facing * 8.0,
          knockbackY: -5.8,
          hitstun: 38,
          life: 58,
          maxLife: 58,
          color: d.accent,
          brightColor: d.bright,
          hasHit: false,
          multiHit: true,
          frame: 0,
        });
      }
    } else if (style === 'solar_halo_ult') {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'flameDragon',
        x: f.x + f.facing * 42,
        y: f.y - 38,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 10.6,
        vy: 0,
        w: 92,
        h: 72,
        damage: Math.round(dmg * 0.68),
        chipDamage: Math.round(chip * 0.68),
        knockbackX: f.facing * 8.6,
        knockbackY: -4.8,
        hitstun: 38,
        life: 62,
        maxLife: 62,
        color: d.accent,
        brightColor: d.bright,
        hasHit: false,
        frame: 0,
      });
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'sunWheel',
        x: f.x + f.facing * 30,
        y: f.y - 36,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 9.0,
        vy: 0,
        w: 84,
        h: 84,
        damage: Math.round(dmg * 0.36),
        chipDamage: Math.round(chip * 0.36),
        knockbackX: f.facing * 7.2,
        knockbackY: -3.8,
        hitstun: 32,
        life: 58,
        maxLife: 58,
        color: '#ea580c',
        brightColor: '#fef9c3',
        hasHit: false,
        frame: 0,
      });
    } else if (style === 'cruel_sun_ult') {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'escanor',
        kind: 'cruelSun',
        x: f.x + f.facing * 52,
        y: f.y - 68,
        originX: f.x,
        originY: f.y - 68,
        vx: f.facing * 2.8,
        vy: 0,
        w: 96,
        h: 96,
        damage: Math.round(dmg * 0.65),
        chipDamage: Math.round(chip * 0.65),
        knockbackX: f.facing * 7.2,
        knockbackY: -4.2,
        hitstun: 36,
        life: 86,
        maxLife: 86,
        color: '#f59e0b',
        brightColor: '#fffbeb',
        hasHit: false,
        multiHit: true,
        frame: 0,
      });
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'escanor',
        kind: 'rhittaCleave',
        x: f.x + f.facing * 44,
        y: f.y - 34,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 10.2,
        vy: 0,
        w: 88,
        h: 88,
        damage: Math.round(dmg * 0.44),
        chipDamage: Math.round(chip * 0.44),
        knockbackX: f.facing * 9.8,
        knockbackY: -5.4,
        hitstun: 40,
        life: 44,
        maxLife: 44,
        color: '#facc15',
        brightColor: '#ffffff',
        hasHit: false,
        frame: 0,
      });
    } else if (style === 'narukami_storm') {
      const boltCount = f.formLevel === 2 ? 4 : 3;
      for (let b = 0; b < boltCount; b++) {
        const bx = clamp(opp.x + (b - (boltCount - 1) / 2) * 34, STAGE_LEFT + 22, STAGE_RIGHT - 22);
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'killua',
          kind: 'lightning',
          x: bx,
          y: GROUND_Y,
          originX: bx,
          originY: 0,
          vx: 0,
          vy: 0,
          w: 54,
          h: GROUND_Y,
          damage: Math.round(dmg / boltCount * 1.15),
          chipDamage: Math.round(chip / boltCount),
          knockbackX: f.facing * 5.2,
          knockbackY: -4.2,
          hitstun: 36,
          life: 24 + b * 6,
          maxLife: 24 + b * 6,
          color: '#38bdf8',
          brightColor: '#ffffff',
          hasHit: false,
          frame: 0,
        });
      }
      opp.groundStunFrames = Math.max(opp.groundStunFrames, 54);
    } else if (style === 'kurohitsugi_ult') {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'aizen',
        kind: 'kurohitsugi',
        x: opp.x,
        y: GROUND_Y,
        originX: opp.x,
        originY: GROUND_Y,
        vx: 0,
        vy: 0,
        w: 112,
        h: 138,
        damage: dmg,
        chipDamage: chip,
        knockbackX: f.facing * 5.2,
        knockbackY: -5.4,
        hitstun: stun,
        life: 44,
        maxLife: 44,
        color: '#581c87',
        brightColor: '#e879f9',
        hasHit: false,
        frame: 0,
      });
      opp.domainStunnedFrames = Math.max(opp.domainStunnedFrames, stun);
    } else if (style === 'black_flame_pillar') {
      [-26, 26].forEach((off) => {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: f.config.id,
          kind: 'blackFlames',
          x: clamp(opp.x + off, STAGE_LEFT + 20, STAGE_RIGHT - 20),
          y: GROUND_Y,
          originX: opp.x + off,
          originY: GROUND_Y,
          vx: 0,
          vy: 0,
          w: 66,
          h: 112,
          damage: Math.round(dmg * 0.56),
          chipDamage: Math.round(chip * 0.56),
          knockbackX: f.facing * 5.2,
          knockbackY: -4.8,
          hitstun: 36,
          life: 58,
          maxLife: 58,
          color: '#09090b',
          brightColor: d.accent,
          hasHit: false,
          frame: 0,
        });
      });
      opp.burnFrames = 210;
      opp.burnOwner = f.slot;
    } else if (style === 'shadow_pool_ult') {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'shadowPool',
        x: opp.x,
        y: GROUND_Y,
        originX: opp.x,
        originY: GROUND_Y,
        vx: 0,
        vy: 0,
        w: 92,
        h: 108,
        damage: Math.round(dmg * 0.5),
        chipDamage: Math.round(chip * 0.5),
        knockbackX: f.facing * 5.0,
        knockbackY: -5.2,
        hitstun: 38,
        life: 50,
        maxLife: 50,
        color: '#1e1b4b',
        brightColor: d.accent,
        hasHit: false,
        frame: 0,
      });
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'lightning',
        x: opp.x,
        y: GROUND_Y,
        originX: opp.x,
        originY: 0,
        vx: 0,
        vy: 0,
        w: 78,
        h: GROUND_Y,
        damage: Math.round(dmg * 0.56),
        chipDamage: Math.round(chip * 0.56),
        knockbackX: f.facing * 8.0,
        knockbackY: -5.8,
        hitstun: 38,
        life: 38,
        maxLife: 38,
        color: d.accent,
        brightColor: d.bright,
        hasHit: false,
        frame: 0,
      });
    } else if (style === 'time_slash_ult') {
      f.x = clamp(opp.x - f.facing * 44, STAGE_LEFT + 14, STAGE_RIGHT - 14);
      opp.domainStunnedFrames = Math.max(opp.domainStunnedFrames, stun);
      for (let k = 0; k < 6; k++) {
        this.particles.push({
          x: opp.x + (Math.random() - 0.5) * 60,
          y: opp.y - 12 - Math.random() * 52,
          vx: 0,
          vy: 0,
          size: 86,
          color: k % 2 === 0 ? d.accent : d.bright,
          life: 24,
          maxLife: 24,
          gravity: 0,
          kind: 'slashLine',
          angle: (k * Math.PI) / 6 + 0.15,
        });
      }
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'getsuga',
        x: opp.x - f.facing * 12,
        y: opp.y - 54,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 9.8,
        vy: 0,
        w: 84,
        h: 162,
        damage: dmg,
        chipDamage: chip,
        knockbackX: f.facing * 9.8,
        knockbackY: -5.4,
        hitstun: stun,
        life: 58,
        maxLife: 58,
        color: f.config.id === 'ichigo' ? '#09090b' : d.accent,
        brightColor: d.bright,
        hasHit: false,
        frame: 0,
      });
    } else if (style === 'dharma_judgment' || style === 'dharma_overdrive') {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'wheelJudgment',
        x: opp.x,
        y: GROUND_Y,
        originX: opp.x,
        originY: 54,
        vx: 0,
        vy: 0,
        w: style === 'dharma_overdrive' ? 98 : 88,
        h: GROUND_Y,
        damage: style === 'dharma_overdrive' ? Math.round(dmg * 0.68) : dmg,
        chipDamage: style === 'dharma_overdrive' ? Math.round(chip * 0.68) : chip,
        knockbackX: f.facing * 8.4,
        knockbackY: -5.8,
        hitstun: stun,
        life: 48,
        maxLife: 48,
        color: d.accent,
        brightColor: d.bright,
        hasHit: false,
        impactDone: false,
        frame: 0,
      });
      if (style === 'dharma_overdrive') {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: f.config.id,
          kind: 'explosionDome',
          x: opp.x,
          y: GROUND_Y - 26,
          originX: opp.x,
          originY: GROUND_Y - 26,
          vx: 0,
          vy: 0,
          w: 58,
          h: 58,
          damage: Math.round(dmg * 0.44),
          chipDamage: Math.round(chip * 0.44),
          knockbackX: f.facing * 9.0,
          knockbackY: -6.0,
          hitstun: 42,
          life: 46,
          maxLife: 46,
          color: d.accent,
          brightColor: d.bright,
          hasHit: false,
          impactDone: false,
          frame: 0,
        });
      }
      opp.domainStunnedFrames = stun;
    } else {
      // Fallback: roaring lightning / energy strike
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'lightning',
        x: opp.x,
        y: GROUND_Y,
        originX: opp.x,
        originY: 0,
        vx: 0,
        vy: 0,
        w: 80,
        h: GROUND_Y,
        damage: dmg,
        chipDamage: chip,
        knockbackX: f.facing * 8.2,
        knockbackY: -5.6,
        hitstun: stun,
        life: 40,
        maxLife: 40,
        color: d.accent,
        brightColor: d.bright,
        hasHit: false,
        frame: 0,
      });
    }
    this.setStatus(opp, `${d.shortLabel.toUpperCase()}!`, d.accent, 48);
  }

  private castDomain(f: FighterRuntime, opp: FighterRuntime) {
    // Mahito Phase 2 Raid Boss [4]: Domain Expansion — Self-Embodiment of Perfection!
    if (f.visualVariant === 'mahito_boss') {
      f.cdDomain = 520;
      f.state = 'domainCast';
      f.stateFrame = 0;
      f.invulnFrames = 44;
      this.triggerCutIn(f, 'SELF-EMBODIMENT OF PERFECTION', 'DOMAIN EXPANSION · MAHITO', '#c084fc', () => {
        this.activeDomain = {
          owner: f.slot,
          kind: 'self_embodiment',
          name: 'Self-Embodiment of Perfection',
          effectLabel: 'IDLE TRANSFIGURATION · SOUL LOCK',
          skyTop: '#090418',
          skyBottom: '#3b0764',
          accent: '#c084fc',
          bright: '#f5d0fe',
          timer: 250,
          maxTimer: 250,
          tickFrame: 0,
          slashes: [],
        };
        opp.domainSlowFrames = Math.max(opp.domainSlowFrames, 90);
        this.setStatus(opp, 'SOUL LOCKED!', '#f5d0fe', 62);
        this.spawnImpactRing(f.x, f.y - 34, '#c084fc', 96);
        this.spawnImpactRing(opp.x, opp.y - 30, '#e879f9', 64);
        this.spawnSparks(f.x, f.y - 34, '#fdf4ff', '#581c87', 26);
        this.screenFlashAlpha = 0.72;
        this.screenFlashColor = '#e9d5ff';
        this.triggerShake(9, 24);
        sound.koGong();
      });
      return;
    }

    // Pain [4]: Base Chakra Receiver Combo | Form 1 Super Almighty Push | Final Six Paths Cataclysm!
    if (f.config.id === 'pain') {
      const dmgMult = this.getDamageMult(f);
      const cdMult = this.getCooldownMult(f);
      if (f.formLevel >= 2) {
        f.cdDomain = Math.round(450 * cdMult);
        f.state = 'domainCast';
        f.stateFrame = 0;
        f.invulnFrames = 42;
        this.triggerCutIn(f, 'SIX PATHS CATACLYSM', 'ALL SIX PATHS RUSH IN UNISON', '#9333ea', () => {
          this.screenFlashAlpha = 0.8;
          this.screenFlashColor = '#e9d5ff';
          this.triggerShake(13, 30);
          sound.koGong();
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'pain',
            kind: 'sixPathsCataclysm',
            x: opp.x,
            y: opp.y - 34,
            originX: f.x,
            originY: f.y - 34,
            vx: 0,
            vy: 0,
            w: 240,
            h: 110,
            damage: Math.round(295 * dmgMult),
            chipDamage: 60,
            knockbackX: f.facing * 12.2,
            knockbackY: -5.4,
            hitstun: 58,
            guardBreak: true,
            life: 44,
            maxLife: 44,
            color: '#9333ea',
            brightColor: '#fae8ff',
            hasHit: false,
            frame: 0,
          });
        });
        return;
      }
      if (f.formLevel === 1) {
        f.cdDomain = Math.round(340 * cdMult);
        f.state = 'domainCast';
        f.stateFrame = 0;
        f.invulnFrames = 32;
        this.triggerCutIn(f, 'SUPER ALMIGHTY PUSH', 'SHINRA TENSEI · FULL ARENA', '#a855f7', () => {
          this.screenFlashAlpha = 0.72;
          this.screenFlashColor = '#f3e8ff';
          this.triggerShake(12, 26);
          sound.domainShatter();
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'pain',
            kind: 'superAlmightyPush',
            x: f.x,
            y: f.y - 32,
            originX: f.x,
            originY: f.y - 32,
            vx: 0,
            vy: 0,
            w: 440,
            h: 260,
            damage: Math.round(215 * dmgMult),
            chipDamage: 48,
            knockbackX: f.facing * 14.5,
            knockbackY: -5.8,
            hitstun: 52,
            guardBreak: true,
            life: 32,
            maxLife: 32,
            color: '#a855f7',
            brightColor: '#ffffff',
            hasHit: false,
            frame: 0,
          });
        });
        return;
      }
      // Base: Chakra Receiver Combo (4-hit black rod strike that briefly slows enemy cooldowns!)
      f.cdDomain = Math.round(205 * cdMult);
      f.state = 'm1_3';
      f.stateFrame = 0;
      f.x = clamp(opp.x - f.facing * 30, STAGE_LEFT + 18, STAGE_RIGHT - 18);
      this.setCallout('CHAKRA RECEIVER COMBO', 'SLOWS ENEMY COOLDOWNS', 'crimson', 32);
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'pain',
        kind: 'chakraRodCombo',
        x: opp.x,
        y: opp.y - 30,
        originX: f.x,
        originY: f.y - 30,
        vx: 0,
        vy: 0,
        w: 76,
        h: 64,
        damage: Math.round(118 * dmgMult),
        chipDamage: 24,
        knockbackX: f.facing * 6.5,
        knockbackY: -2.2,
        hitstun: 30,
        life: 26,
        maxLife: 26,
        color: '#09090b',
        brightColor: '#c084fc',
        hasHit: false,
        frame: 0,
      });
      sound.hit('heavy');
      return;
    }

    // Kaguya Otsutsuki [4]: Base Yomotsu Portal | Form 1 Gravity Dimension Crush | Final Expansive Truth-Seeking Orb!
    if (f.config.id === 'kaguya') {
      const dmgMult = this.getDamageMult(f);
      const cdMult = this.getCooldownMult(f);
      if (f.formLevel >= 2) {
        f.cdDomain = Math.round(450 * cdMult);
        f.state = 'domainCast';
        f.stateFrame = 0;
        f.invulnFrames = 38;
        this.triggerCutIn(f, 'EXPANSIVE TRUTH-SEEKING ORB', 'DIMENSIONAL ANNIHILATION', '#991b1b', () => {
          this.screenFlashAlpha = 0.78;
          this.screenFlashColor = '#fca5a5';
          this.triggerShake(13, 30);
          sound.koGong();
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'kaguya',
            kind: 'expansiveTso',
            x: f.x + f.facing * 52,
            y: Math.max(82, f.y - 54),
            originX: f.x,
            originY: f.y - 54,
            vx: f.facing * 3.8,
            vy: 0,
            w: 112,
            h: 112,
            damage: Math.round(255 * dmgMult),
            chipDamage: 56,
            knockbackX: f.facing * 12.8,
            knockbackY: -6.2,
            hitstun: 46,
            guardBreak: true,
            life: 62,
            maxLife: 62,
            color: '#09090b',
            brightColor: '#ef4444',
            hasHit: false,
            frame: 0,
          });
        });
        return;
      }
      if (f.formLevel === 1) {
        f.cdDomain = Math.round(330 * cdMult);
        f.state = 'domainCast';
        f.stateFrame = 0;
        this.setCallout('GRAVITY DIMENSION CRUSH', 'STAGE-WIDE PIN', 'crimson', 38);
        this.triggerShake(10, 22);
        sound.hit('heavy');
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'kaguya',
          kind: 'kaguyaGravityCrush',
          x: LOGICAL_WIDTH / 2,
          y: GROUND_Y - 26,
          originX: LOGICAL_WIDTH / 2,
          originY: GROUND_Y,
          vx: 0,
          vy: 0,
          w: 440,
          h: 92,
          damage: Math.round(138 * dmgMult),
          chipDamage: 30,
          knockbackX: 0,
          knockbackY: 9.0,
          hitstun: 48,
          life: 44,
          maxLife: 44,
          color: '#7f1d1d',
          brightColor: '#f43f5e',
          hasHit: false,
          multiHit: true,
          frame: 0,
        });
        return;
      }
      // Base Form: Yomotsu Hirasaka Portal — teleport behind opponent + heavy palm strike!
      f.cdDomain = Math.round(230 * cdMult);
      f.state = 'heavy';
      f.stateFrame = 0;
      f.invulnFrames = 14;
      const behindX = clamp(opp.x - opp.facing * 42, STAGE_LEFT + 22, STAGE_RIGHT - 22);
      this.spawnImpactRing(f.x, f.y - 32, '#09090b', 42);
      f.x = behindX;
      f.y = GROUND_Y;
      f.facing = opp.x >= f.x ? 1 : -1;
      this.spawnImpactRing(f.x, f.y - 32, '#c084fc', 48);
      this.setCallout('YOMOTSU HIRASAKA', 'PORTAL AMBUSH', 'gold', 28);
      sound.special();
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'kaguya',
        kind: 'byakuganPulse',
        x: f.x + f.facing * 30,
        y: f.y - 32,
        originX: f.x,
        originY: f.y - 32,
        vx: f.facing * 2.2,
        vy: 0,
        w: 66,
        h: 58,
        damage: Math.round(108 * dmgMult),
        chipDamage: 24,
        knockbackX: f.facing * 10.6,
        knockbackY: -3.2,
        hitstun: 34,
        life: 16,
        maxLife: 16,
        color: '#a855f7',
        brightColor: '#f8fafc',
        hasHit: false,
        frame: 0,
      });
      return;
    }

    // Kenjaku [4]: Base Cursed Energy Reinforcement | Form 1 Reverse Cursed Technique | Final Tengen's Barrier Shatter!
    if (f.config.id === 'kenjaku') {
      const dmgMult = this.getDamageMult(f);
      const cdMult = this.getCooldownMult(f);
      if (f.formLevel >= 2) {
        f.cdDomain = Math.round(420 * cdMult);
        f.state = 'domainCast';
        f.stateFrame = 0;
        f.invulnFrames = 36;
        // Destroy ALL enemy summons on the field!
        const destroyedCount = this.summons.filter((s) => s.owner !== f.slot).length;
        this.summons = this.summons.filter((s) => s.owner === f.slot);
        this.triggerCutIn(f, "TENGEN'S BARRIER SHATTER", destroyedCount > 0 ? `SHATTERED ${destroyedCount} SUMMON(S)!` : 'MASSIVE DARK SHOCKWAVE', '#991b1b', () => {
          this.screenFlashAlpha = 0.8;
          this.screenFlashColor = '#fca5a5';
          this.triggerShake(13, 30);
          this.spawnImpactRing(f.x, f.y - 34, '#7f1d1d', 150);
          this.spawnImpactRing(f.x, f.y - 34, '#09090b', 110);
          this.spawnSparks(f.x, f.y - 34, '#fca5a5', '#581c87', 36);
          sound.domainShatter();
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'kenjaku',
            kind: 'barrierShatter',
            x: f.x,
            y: f.y - 36,
            originX: f.x,
            originY: f.y - 36,
            vx: 0,
            vy: 0,
            w: 380,
            h: 180,
            damage: Math.round(255 * dmgMult),
            chipDamage: 52,
            knockbackX: f.facing * 12.5,
            knockbackY: -6.0,
            hitstun: 46,
            life: 28,
            maxLife: 28,
            color: '#09090b',
            brightColor: '#ef4444',
            hasHit: false,
            frame: 0,
          });
        });
        return;
      }
      if (f.formLevel === 1) {
        // Reverse Cursed Technique: cyan positive energy heal + full debuff cleanse!
        f.cdDomain = Math.round(340 * cdMult);
        f.state = 'transform';
        f.stateFrame = 0;
        f.invulnFrames = 24;
        const heal = this.isHealingBlocked(f) ? 0 : 260;
        if (heal > 0) {
          f.hp = Math.min(f.maxHpCurrent, f.hp + heal);
          f.displayHp = Math.max(f.displayHp, f.hp);
          this.spawnDamagePopup(f.x, f.y - 54, `+${heal} HP`, '#67e8f9', true);
        }
        f.burnFrames = 0;
        f.groundStunFrames = 0;
        f.domainSlowFrames = 0;
        f.domainSilencedFrames = 0;
        f.domainStunnedFrames = 0;
        f.guardBrokenFrames = 0;
        f.guardHp = 100;
        this.spawnImpactRing(f.x, f.y - 32, '#22d3ee', 66);
        this.spawnImpactRing(f.x, f.y - 32, '#ecfeff', 42);
        this.spawnSparks(f.x, f.y - 32, '#67e8f9', '#ffffff', 22);
        this.setStatus(f, heal > 0 ? `RCT +${heal} HP · CLEANSED` : 'DEBUFFS CLEANSED', '#67e8f9', 65);
        this.setCallout('REVERSE CURSED TECHNIQUE', 'POSITIVE ENERGY', 'gold', 38);
        sound.spiritFull();
        return;
      }
      // Base Form: Cursed Energy Reinforcement — guard-breaking dark purple palm dash!
      f.cdDomain = Math.round(240 * cdMult);
      f.state = 'heavy';
      f.stateFrame = 0;
      f.vx = f.facing * 14.2;
      f.invulnFrames = Math.max(f.invulnFrames, 16);
      this.spawnImpactRing(f.x + f.facing * 24, f.y - 30, '#a855f7', 52);
      this.spawnSparks(f.x + f.facing * 24, f.y - 30, '#d8b4fe', '#3b0764', 18);
      this.setCallout('CURSED REINFORCEMENT', 'GUARD BREAK DASH', 'gold', 30);
      sound.dash();
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'kenjaku',
        kind: 'miniUzumaki',
        x: f.x + f.facing * 42,
        y: f.y - 30,
        originX: f.x,
        originY: f.y - 30,
        vx: f.facing * 11.5,
        vy: 0,
        w: 58,
        h: 48,
        damage: Math.round(112 * dmgMult),
        chipDamage: 32,
        knockbackX: f.facing * 10.5,
        knockbackY: -3.2,
        hitstun: 36,
        guardBreak: true,
        life: 16,
        maxLife: 16,
        color: '#581c87',
        brightColor: '#e9d5ff',
        hasHit: false,
        frame: 0,
      });
      return;
    }

    // Kurama Link Mode Ability 4: Kurama Avatar Roar (Massive AoE + Roar Buff)!
    if (f.isKlmActive && f.config.id === 'naruto') {
      this.activeSequence = null;
      f.cdDomain = Math.round(390 * this.getCooldownMult(f));
      f.state = 'domainCast';
      f.stateFrame = 0;
      f.invulnFrames = 40;
      f.adaptBuffFrames = Math.max(f.adaptBuffFrames, 180);
      const dmg = Math.round(225 * this.getDamageMult(f));
      this.triggerCutIn(f, 'KURAMA AVATAR ROAR', '3RD FINAL FORM · NINE-TAILS WRATH', '#facc15', () => {
        this.screenFlashAlpha = 0.82;
        this.screenFlashColor = '#fef08a';
        this.triggerShake(13, 34);
        this.spawnImpactRing(f.x, f.y - 40, '#fef08a', 140);
        this.spawnImpactRing(f.x, f.y - 40, '#f97316', 105);
        this.spawnImpactRing(f.x, f.y - 40, '#ef4444', 76);
        this.spawnSparks(f.x, f.y - 40, '#fef9c3', '#f97316', 38);
        sound.koGong();
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'naruto',
          kind: 'kuramaRoar',
          x: f.x + f.facing * 26,
          y: f.y - 46,
          originX: f.x,
          originY: f.y - 46,
          vx: f.facing * 2.2,
          vy: 0,
          w: 240,
          h: 140,
          damage: dmg,
          chipDamage: 55,
          knockbackX: f.facing * 13.5,
          knockbackY: -6.8,
          hitstun: 40,
          life: 36,
          maxLife: 36,
          color: '#facc15',
          brightColor: '#fef9c3',
          hasHit: false,
          frame: 0,
        });
      });
      return;
    }

    this.activeSequence = null;
    const d = this.getEffectiveDomain(f);
    const isRealJjkDomain = Boolean(d.isDomain);

    // NON-JJK ULTIMATES & GENJUTSU (never trigger Domain Clash!)
    if (!isRealJjkDomain) {
      f.cdDomain = Math.round(d.cooldownFrames * this.getCooldownMult(f));
      f.state = 'domainCast';
      f.stateFrame = 0;
      f.invulnFrames = 36;
      const kicker =
        d.roleLabel === 'GENJUTSU'
          ? 'MANGEKYO GENJUTSU'
          : f.formLevel === 2
          ? 'FINAL FORM ULTIMATE'
          : f.formLevel === 1
          ? 'AWAKENED ULTIMATE'
          : 'ULTIMATE TECHNIQUE';

      this.triggerCutIn(f, d.name, kicker, d.accent, () => {
        const dmgMult = this.getDamageMult(f);
        if (d.ultSpec) {
          this.castEvolvedUltimate(f, opp, d, d.ultSpec);
          this.screenFlashAlpha = 0.8;
          this.screenFlashColor = d.bright;
          this.triggerShake(10, 26);
          this.spawnImpactRing(f.x, f.y - 34, d.accent, 88);
          return;
        }
        if (d.kind === 'tsukuyomi') {
          this.activeDomain = {
            owner: f.slot,
            kind: 'tsukuyomi',
            name: d.name,
            effectLabel: 'GENJUTSU STUN',
            skyTop: d.skyTop,
            skyBottom: d.skyBottom,
            accent: d.accent,
            bright: d.bright,
            timer: d.durationFrames,
            maxTimer: d.durationFrames,
            tickFrame: 0,
            slashes: [],
          };
          opp.domainStunnedFrames = 58;
          this.setStatus(opp, 'GENJUTSU STUN!', '#ef4444', 52);
        } else if (f.config.id === 'goku') {
          // Colossal Super Spirit Bomb!
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'goku',
            kind: 'orb',
            x: f.x + f.facing * 48,
            y: f.y - 52,
            originX: f.x,
            originY: f.y,
            vx: f.facing * 4.4,
            vy: 0,
            w: 88,
            h: 88,
            damage: Math.round(280 * dmgMult),
            chipDamage: 48,
            knockbackX: f.facing * 9.2,
            knockbackY: -5.4,
            hitstun: 38,
            life: 110,
            maxLife: 110,
            color: '#38bdf8',
            brightColor: '#ffffff',
            hasHit: false,
            multiHit: true,
            frame: 0,
          });
        } else if (f.config.id === 'naruto') {
          // Giant Baryon Rasenshuriken!
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'naruto',
            kind: 'shuriken',
            x: f.x + f.facing * 44,
            y: f.y - 38,
            originX: f.x,
            originY: f.y,
            vx: f.facing * 6.4,
            vy: 0,
            w: 76,
            h: 76,
            damage: Math.round(265 * dmgMult),
            chipDamage: 44,
            knockbackX: f.facing * 8.4,
            knockbackY: -4.8,
            hitstun: 36,
            life: 92,
            maxLife: 92,
            color: '#f97316',
            brightColor: '#fef08a',
            hasHit: false,
            multiHit: true,
            frame: 0,
          });
        } else if (f.config.id === 'luffy') {
          // Bajrang Gun: colossal sky-descending Gear 5 Haki fist!
          const targetX = clamp(opp.x, STAGE_LEFT + 34, STAGE_RIGHT - 34);
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'luffy',
            kind: 'bajrangFist',
            x: targetX,
            y: -95,
            originX: targetX,
            originY: -120,
            targetX,
            targetY: GROUND_Y - 36,
            vx: 0,
            vy: 0,
            w: 112,
            h: 98,
            damage: Math.round(270 * dmgMult),
            chipDamage: 46,
            knockbackX: f.facing * 8.4,
            knockbackY: -6.2,
            hitstun: 42,
            life: 54,
            maxLife: 54,
            color: '#18181b',
            brightColor: '#ef4444',
            hasHit: false,
            impactDone: false,
            frame: 0,
          });
          this.setStatus(opp, 'BAJRANG GUN!', '#fde047', 48);
        } else if (f.config.id === 'ichigo') {
          // Final Mugetsu arena-splitting pitch-black blade wave!
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'ichigo',
            kind: 'getsuga',
            x: f.x + f.facing * 48,
            y: f.y - 68,
            originX: f.x,
            originY: f.y,
            vx: f.facing * 9.0,
            vy: 0,
            w: 72,
            h: 156,
            damage: Math.round(275 * dmgMult),
            chipDamage: 48,
            knockbackX: f.facing * 9.0,
            knockbackY: -4.8,
            hitstun: 38,
            life: 72,
            maxLife: 72,
            color: '#09090b',
            brightColor: '#e11d48',
            hasHit: false,
            frame: 0,
          });
        } else if (f.config.id === 'zoro') {
          // Dragon Damnation: colossal rising emerald dragon tornado!
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'zoro',
            kind: 'dragonTwister',
            x: f.x + f.facing * 48,
            y: GROUND_Y - 62,
            originX: f.x,
            originY: GROUND_Y,
            vx: f.facing * 8.6,
            vy: 0,
            w: 78,
            h: 138,
            damage: Math.round(270 * dmgMult),
            chipDamage: 48,
            knockbackX: f.facing * 9.0,
            knockbackY: -5.6,
            hitstun: 36,
            life: 62,
            maxLife: 62,
            color: '#16a34a',
            brightColor: '#e9d5ff',
            hasHit: false,
            multiHit: true,
            frame: 0,
          });
          this.setStatus(opp, 'DRAGON DAMNATION!', '#4ade80', 44);
        } else if (f.config.id === 'vegeta') {
          // Final Atonement: self-centered expanding golden-violet explosion dome!
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'vegeta',
            kind: 'explosionDome',
            x: f.x,
            y: f.y - 24,
            originX: f.x,
            originY: f.y - 24,
            vx: 0,
            vy: 0,
            w: 44,
            h: 44,
            damage: Math.round(285 * dmgMult),
            chipDamage: 50,
            knockbackX: f.facing * 9.0,
            knockbackY: -6.0,
            hitstun: 40,
            life: 44,
            maxLife: 44,
            color: '#9333ea',
            brightColor: '#fde047',
            hasHit: false,
            impactDone: false,
            frame: 0,
          });
          this.setStatus(opp, 'FINAL ATONEMENT!', '#e879f9', 46);
        } else if (f.config.id === 'toji') {
          // Apex Hunter: blinding blink + chain spear reel + red Playful Cloud crush!
          f.vx = f.facing * 14;
          f.x = clamp(opp.x - f.facing * 44, STAGE_LEFT + 14, STAGE_RIGHT - 14);
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'toji',
            kind: 'chainSpear',
            x: f.x + f.facing * 20,
            y: f.y - 28,
            originX: f.x,
            originY: f.y - 28,
            vx: f.facing * 14,
            vy: 0,
            w: 58,
            h: 36,
            damage: Math.round(130 * dmgMult),
            chipDamage: 22,
            knockbackX: -f.facing * 5.6,
            knockbackY: -2.4,
            hitstun: 30,
            life: 30,
            maxLife: 30,
            color: '#94a3b8',
            brightColor: '#38bdf8',
            hasHit: false,
            frame: 0,
          });
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'toji',
            kind: 'playfulCloud',
            x: opp.x,
            y: opp.y - 42,
            originX: f.x,
            originY: f.y,
            vx: f.facing * 8.4,
            vy: -3.2,
            w: 64,
            h: 54,
            damage: Math.round(150 * dmgMult),
            chipDamage: 26,
            knockbackX: f.facing * 8.8,
            knockbackY: -4.8,
            hitstun: 36,
            life: 44,
            maxLife: 44,
            color: '#ef4444',
            brightColor: '#fef08a',
            hasHit: false,
            frame: 0,
          });
          this.setStatus(opp, 'APEX HUNTER!', '#38bdf8', 46);
        } else if (f.config.id === 'tanjiro') {
          // Sun Halo Dance: blazing solar dragon + spinning sun wheel!
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'tanjiro',
            kind: 'sunWheel',
            x: f.x + f.facing * 36,
            y: f.y - 36,
            originX: f.x,
            originY: f.y,
            vx: f.facing * 9.8,
            vy: 0,
            w: 84,
            h: 84,
            damage: Math.round(150 * dmgMult),
            chipDamage: 26,
            knockbackX: f.facing * 8.2,
            knockbackY: -4.2,
            hitstun: 34,
            life: 58,
            maxLife: 58,
            color: '#ea580c',
            brightColor: '#fef08a',
            hasHit: false,
            frame: 0,
          });
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'tanjiro',
            kind: 'flameDragon',
            x: f.x + f.facing * 42,
            y: f.y - 36,
            originX: f.x,
            originY: f.y,
            vx: f.facing * 10.2,
            vy: 0,
            w: 86,
            h: 64,
            damage: Math.round(130 * dmgMult),
            chipDamage: 22,
            knockbackX: f.facing * 9.2,
            knockbackY: -4.6,
            hitstun: 36,
            life: 62,
            maxLife: 62,
            color: '#f97316',
            brightColor: '#fef9c3',
            hasHit: false,
            frame: 0,
          });
          this.setStatus(opp, 'SUN HALO DANCE!', '#fb923c', 44);
        } else if (f.config.id === 'levi') {
          // Thunder Spears: triple stick-and-detonate explosive Thunder Spears!
          for (let k = 0; k < 3; k++) {
            this.projectiles.push({
              id: this.nextId++,
              owner: f.slot,
              fighterId: 'levi',
              kind: 'thunderSpear',
              x: f.x + f.facing * (26 + k * 14),
              y: f.y - 20 - k * 14,
              originX: f.x,
              originY: f.y - 20 - k * 14,
              targetX: clamp(opp.x + (k - 1) * 14, STAGE_LEFT + 20, STAGE_RIGHT - 20),
              targetY: opp.y - 28,
              vx: f.facing * (12.5 + k * 0.8),
              vy: 0,
              w: 48,
              h: 24,
              damage: Math.round(92 * dmgMult),
              chipDamage: 16,
              knockbackX: f.facing * 6.8,
              knockbackY: -3.2,
              hitstun: 26,
              life: 36,
              maxLife: 36,
              color: '#facc15',
              brightColor: '#ffffff',
              hasHit: false,
              impactDone: false,
              frame: 0,
            });
          }
          this.setStatus(opp, 'THUNDER SPEARS!', '#fde047', 44);
        } else if (f.config.id === 'killua') {
          // Narukami: twin sky thunderbolts + heavy stun paralysis!
          [-24, 24].forEach((off, idx) => {
            const bx = clamp(opp.x + off, STAGE_LEFT + 20, STAGE_RIGHT - 20);
            this.projectiles.push({
              id: this.nextId++,
              owner: f.slot,
              fighterId: 'killua',
              kind: 'lightning',
              x: bx,
              y: GROUND_Y,
              originX: bx,
              originY: 0,
              vx: 0,
              vy: 0,
              w: 58,
              h: GROUND_Y,
              damage: Math.round(135 * dmgMult),
              chipDamage: 22,
              knockbackX: f.facing * 5.8,
              knockbackY: -4.4,
              hitstun: 36,
              life: 28 + idx * 8,
              maxLife: 28 + idx * 8,
              color: '#38bdf8',
              brightColor: '#ffffff',
              hasHit: false,
              frame: 0,
            });
          });
          opp.groundStunFrames = Math.max(opp.groundStunFrames, 50);
          this.setStatus(opp, 'PARALYZED!', '#38bdf8', 48);
        } else if (f.config.id === 'rengoku') {
          // 9th Form: Rengoku — roaring full-lane Flame Dragon + burn DoT!
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'rengoku',
            kind: 'flameDragon',
            x: f.x + f.facing * 42,
            y: f.y - 34,
            originX: f.x,
            originY: f.y,
            vx: f.facing * 10.6,
            vy: 0,
            w: 96,
            h: 72,
            damage: Math.round(280 * dmgMult),
            chipDamage: 48,
            knockbackX: f.facing * 9.4,
            knockbackY: -4.8,
            hitstun: 38,
            life: 62,
            maxLife: 62,
            color: '#f97316',
            brightColor: '#fef08a',
            hasHit: false,
            frame: 0,
          });
          this.setStatus(opp, 'SET ABLAZE!', '#fb923c', 48);
        } else if (f.config.id === 'escanor') {
          // Super Slash: hovering Cruel Sun + giant golden Rhitta axe cleave!
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'escanor',
            kind: 'cruelSun',
            x: f.x + f.facing * 48,
            y: f.y - 68,
            originX: f.x,
            originY: f.y - 68,
            vx: f.facing * 2.8,
            vy: 0,
            w: 84,
            h: 84,
            damage: Math.round(140 * dmgMult),
            chipDamage: 24,
            knockbackX: f.facing * 6.0,
            knockbackY: -3.6,
            hitstun: 34,
            life: 72,
            maxLife: 72,
            color: '#f59e0b',
            brightColor: '#fffbeb',
            hasHit: false,
            multiHit: true,
            frame: 0,
          });
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'escanor',
            kind: 'rhittaCleave',
            x: f.x + f.facing * 44,
            y: f.y - 34,
            originX: f.x,
            originY: f.y,
            vx: f.facing * 10.0,
            vy: 0,
            w: 88,
            h: 86,
            damage: Math.round(165 * dmgMult),
            chipDamage: 30,
            knockbackX: f.facing * 9.8,
            knockbackY: -5.4,
            hitstun: 40,
            life: 44,
            maxLife: 44,
            color: '#facc15',
            brightColor: '#ffffff',
            hasHit: false,
            frame: 0,
          });
          this.setStatus(opp, 'SUPER SLASH!', '#fde047', 48);
        } else if (f.config.id === 'saitama') {
          // Serious Punch: colossal full-lane shockwave fist!
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'saitama',
            kind: 'fist',
            x: f.x + f.facing * 42,
            y: f.y - 36,
            originX: f.x,
            originY: f.y,
            vx: f.facing * 12.2,
            vy: 0,
            w: 112,
            h: 88,
            damage: Math.round(295 * dmgMult),
            chipDamage: 54,
            knockbackX: f.facing * 12.0,
            knockbackY: -5.4,
            hitstun: 44,
            life: 62,
            maxLife: 62,
            color: '#ef4444',
            brightColor: '#fef9c3',
            hasHit: false,
            frame: 0,
          });
          this.setStatus(opp, 'SERIOUS PUNCH!', '#facc15', 48);
        } else if (f.config.id === 'broly') {
          // Omega Blaster: massive expanding emerald explosion dome!
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'broly',
            kind: 'explosionDome',
            x: f.x,
            y: f.y - 26,
            originX: f.x,
            originY: f.y - 26,
            vx: 0,
            vy: 0,
            w: 50,
            h: 50,
            damage: Math.round(285 * dmgMult),
            chipDamage: 52,
            knockbackX: f.facing * 9.5,
            knockbackY: -6.2,
            hitstun: 40,
            life: 46,
            maxLife: 46,
            color: '#16a34a',
            brightColor: '#dcfce7',
            hasHit: false,
            impactDone: false,
            frame: 0,
          });
          this.setStatus(opp, 'OMEGA BLASTER!', '#4ade80', 46);
        } else if (f.config.id === 'mahoraga') {
          // Mahoraga Divine Judgment: giant spinning golden Dharma wheel + sky blade slam!
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'mahoraga',
            kind: 'wheelJudgment',
            x: opp.x,
            y: GROUND_Y,
            originX: opp.x,
            originY: 54,
            vx: 0,
            vy: 0,
            w: 84,
            h: GROUND_Y,
            damage: Math.round(260 * dmgMult),
            chipDamage: 46,
            knockbackX: f.facing * 7.8,
            knockbackY: -5.2,
            hitstun: 38,
            life: 44,
            maxLife: 44,
            color: '#f59e0b',
            brightColor: '#fef08a',
            hasHit: false,
            impactDone: false,
            frame: 0,
          });
          opp.domainStunnedFrames = 44;
          this.setStatus(opp, 'JUDGED!', d.accent, 42);
        } else {
          // Sasuke Kirin Storm: real roaring thunder-dragon lightning strike!
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: f.config.id,
            kind: 'lightning',
            x: opp.x,
            y: GROUND_Y,
            originX: opp.x,
            originY: 0,
            vx: 0,
            vy: 0,
            w: 74,
            h: GROUND_Y,
            damage: Math.round(255 * dmgMult),
            chipDamage: 44,
            knockbackX: f.facing * 7.6,
            knockbackY: -5.4,
            hitstun: 36,
            life: 36,
            maxLife: 36,
            color: '#a855f7',
            brightColor: '#e0f2fe',
            hasHit: false,
            frame: 0,
          });
          opp.domainStunnedFrames = 42;
          this.setStatus(opp, 'KIRIN!', d.accent, 42);
        }
        this.screenFlashAlpha = 0.78;
        this.screenFlashColor = d.bright;
        this.triggerShake(9, 24);
        this.spawnImpactRing(f.x, f.y - 34, d.accent, 80);
      });
      return;
    }

    // REAL JJK DOMAIN EXPANSION! Check if opponent's JJK domain is already open -> DOMAIN CLASH!
    if (this.activeDomain && this.activeDomain.owner === opp.slot && this.getEffectiveDomain(opp).isDomain) {
      this.startDomainClash();
      return;
    }

    f.cdDomain = Math.round(d.cooldownFrames * this.getCooldownMult(f));
    f.state = 'domainCast';
    f.stateFrame = 0;
    f.invulnFrames = 44;

    const domainKicker =
      f.formLevel === 2
        ? 'FINAL DOMAIN EXPANSION'
        : f.formLevel === 1
        ? 'AWAKENED DOMAIN EXPANSION'
        : 'DOMAIN EXPANSION';

    this.triggerCutIn(
      f,
      d.name,
      domainKicker,
      d.accent,
      () => {
        this.activeDomain = {
          owner: f.slot,
          kind: d.kind,
          name: d.name,
          effectLabel: this.getDomainEffectLabel(d.kind, d.effectLabel),
          skyTop: d.skyTop,
          skyBottom: d.skyBottom,
          accent: d.accent,
          bright: d.bright,
          timer: d.durationFrames,
          maxTimer: d.durationFrames,
          tickFrame: 0,
          slashes: [],
        };
        // Immediate dramatic effect upon domain activation!
        if (d.kind === 'void') {
          opp.domainStunnedFrames = d.durationFrames;
          opp.domainSilencedFrames = d.durationFrames;
          opp.adaptBuffFrames = 0;
          opp.perfectParryFrames = 0;
          // Erase all stray opponent projectiles immediately!
          this.projectiles = this.projectiles.filter((p) => p.owner === f.slot);
          this.setStatus(opp, 'VOID LOCKED!', '#38bdf8', 70);
          this.spawnImpactRing(opp.x, opp.y - 30, '#e9d5ff', 68);
          this.spawnImpactRing(opp.x, opp.y - 30, '#38bdf8', 46);
        } else if (d.kind === 'shrine') {
          this.projectiles = this.projectiles.filter((p) => p.owner === f.slot);
          for (let k = 0; k < 4; k++) {
            this.activeDomain.slashes.push({
              x: opp.x + (Math.random() - 0.5) * 44,
              y: opp.y - 16 - Math.random() * 40,
              angle: (k * Math.PI) / 4 + 0.3,
              len: 120,
              color: '#ef4444',
              bright: '#ffffff',
              life: 16,
              maxLife: 16,
              width: 4,
            });
          }
          this.setStatus(opp, 'CLEAVE!', '#ef4444', 44);
        } else if (d.kind === 'shadow_garden') {
          opp.domainSlowFrames = d.durationFrames;
          this.setStatus(opp, 'SHADOW BOUND!', '#38bdf8', 56);
          this.spawnImpactRing(opp.x, GROUND_Y - 6, '#38bdf8', 62);
        } else if (d.kind === 'monarch_domain') {
          opp.domainSlowFrames = d.durationFrames;
          this.setStatus(opp, 'ARISE!', '#c084fc', 58);
          this.spawnImpactRing(f.x, GROUND_Y - 6, '#8b5cf6', 78);
          this.spawnImpactRing(opp.x, GROUND_Y - 6, '#c084fc', 64);
        } else if (d.kind === 'mutual_love') {
          this.setStatus(f, 'RCE ACTIVE!', '#f9a8d4', 56);
          this.spawnImpactRing(f.x, f.y - 28, '#ec4899', 56);
        } else if (d.kind === 'benevolent_shrine') {
          this.spawnImpactRing(opp.x, opp.y - 30, '#fbbf24', 56);
          this.setStatus(opp, 'ANTI-HEAL!', '#fbbf24', 58);
        } else if (d.kind === 'self_embodiment') {
          opp.domainSlowFrames = Math.max(opp.domainSlowFrames, 90);
          this.spawnImpactRing(opp.x, opp.y - 30, '#e879f9', 62);
          this.setStatus(opp, 'SOUL LOCKED!', '#f5d0fe', 62);
        }
        this.applyDomainOverdriveBonus(f, opp, d);
        this.screenFlashAlpha = 0.78;
        this.screenFlashColor = d.bright;
        this.triggerShake(7, 22);
        this.spawnImpactRing(f.x, f.y - 30, d.accent, 88);

        // If Player 1 popped a JJK Domain against a JJK AI whose Domain is ready (or close!),
        // trigger an anime counter-Domain Clash right after a brief dramatic beat!
        if (
          (this.mode === '1P' ||
            (this.mode === 'TRAINING' &&
              (this.trainingConfig.dummyBehavior === 'domain' || this.trainingConfig.dummyBehavior === 'ai'))) &&
          f.slot === 0 &&
          f.hp > 0 &&
          opp.hp > 0 &&
          this.getEffectiveDomain(opp).isDomain &&
          (this.mode === 'TRAINING' && this.trainingConfig.dummyBehavior === 'domain' ? true : opp.cdDomain <= 220) &&
          opp.state !== 'ko'
        ) {
          this.pendingAiClashFrames = 26;
        }
      },
      true
    );
  }

  private triggerCutIn(
    f: FighterRuntime,
    headline: string,
    kicker: string,
    accent: string,
    onDone: () => void,
    isDomain = false
  ) {
    const duration = isDomain ? 210 : 120;
    this.phase = 'CUTIN';
    this.cutInOwnerIsDomain = isDomain;
    this.cutIn = {
      slot: f.slot,
      fighterId: f.config.id,
      fighterName: f.config.name,
      headline,
      kicker,
      accent,
      timer: duration,
      maxTimer: duration,
      isDomain,
      domainKind: isDomain ? this.getEffectiveDomain(f).kind : undefined,
    };
    this.cutInCallback = onDone;
    this.screenFlashAlpha = 0.72;
    this.screenFlashColor = accent;
    sound.superFreeze();
    this.pushHud(true);
  }

  private fireSkill1(f: FighterRuntime, opp: FighterRuntime) {
    // Mahito Phase 2 Raid Boss [1]: Soul Multiplicity: Blade-Arm Flurry!
    if (f.visualVariant === 'mahito_boss') {
      f.facing = opp.x >= f.x ? 1 : -1;
      f.vx = f.facing * 13.8;
      this.setCallout('SOUL MULTIPLICITY', 'BLADE-ARM FLURRY', 'crimson', 24);
      this.spawnImpactRing(f.x + f.facing * 24, f.y - 30, '#e879f9', 42);
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'mahitoBladeDash',
        x: f.x + f.facing * 36,
        y: f.y - 30,
        originX: f.x,
        originY: f.y - 30,
        vx: f.facing * 12.2,
        vy: 0,
        w: 66,
        h: 46,
        damage: 84,
        chipDamage: 20,
        knockbackX: f.facing * 7.8,
        knockbackY: -3.2,
        hitstun: 24,
        life: 24,
        maxLife: 24,
        color: '#94a3b8',
        brightColor: '#e879f9',
        hasHit: false,
        frame: 0,
      });
      sound.dash();
      return;
    }

    // Pain [1]: Base Almighty Push (reflects projectiles!) | Form 1 Asura Missile Barrage | Final Planetary Devastation (Chibaku Tensei)!
    if (f.config.id === 'pain') {
      const dmgMult = this.getDamageMult(f);
      if (f.formLevel >= 2) {
        this.setCallout('CHIBAKU TENSEI', 'PLANETARY DEVASTATION', 'crimson', 38);
        this.triggerShake(10, 22);
        sound.domainShatter();
        const tx = clamp(opp.x, STAGE_LEFT + 44, STAGE_RIGHT - 44);
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'pain',
          kind: 'chibakuTensei',
          x: tx,
          y: GROUND_Y - 110,
          originX: tx,
          originY: GROUND_Y - 110,
          vx: 0,
          vy: 1.4,
          w: 165,
          h: 190,
          damage: Math.round(185 * dmgMult),
          chipDamage: 38,
          knockbackX: 0,
          knockbackY: -6.2,
          hitstun: 64,
          guardBreak: true,
          life: 60,
          maxLife: 60,
          color: '#09090b',
          brightColor: '#c084fc',
          hasHit: false,
          pullTarget: true,
          frame: 0,
        });
        return;
      }
      if (f.formLevel === 1) {
        this.setCallout('ASURA MISSILES', 'HOMING ROCKET BARRAGE', 'gold', 30);
        sound.special();
        for (let mi = 0; mi < 5; mi++) {
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'pain',
            kind: 'asuraMissile',
            x: f.x + f.facing * (22 + mi * 8),
            y: f.y - 26 - (mi - 2) * 8,
            originX: f.x,
            originY: f.y - 26,
            vx: f.facing * (9.2 + mi * 0.45),
            vy: (mi - 2) * 0.45,
            w: 32,
            h: 16,
            damage: Math.round(34 * dmgMult),
            chipDamage: 8,
            knockbackX: f.facing * 4.2,
            knockbackY: -1.4,
            hitstun: 16,
            delayFrames: mi * 6,
            life: 52,
            maxLife: 52,
            color: '#ef4444',
            brightColor: '#fde047',
            hasHit: false,
            frame: 0,
          });
        }
        return;
      }
      // Base: Almighty Push (Shinra Tensei) — reflects enemy projectiles & blasts back nearby foes!
      let reflected = 0;
      for (const proj of this.projectiles) {
        if (proj.owner !== f.slot && Math.hypot(proj.x - f.x, proj.y - (f.y - 30)) < 140) {
          proj.owner = f.slot;
          proj.vx = -proj.vx * 1.15;
          proj.knockbackX = -proj.knockbackX;
          reflected++;
        }
      }
      this.setCallout('ALMIGHTY PUSH', reflected > 0 ? `REFLECTED ${reflected}!` : 'SHINRA TENSEI', 'gold', 30);
      this.triggerShake(7, 14);
      sound.hit('heavy');
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'pain',
        kind: 'almightyPush',
        x: f.x,
        y: f.y - 30,
        originX: f.x,
        originY: f.y - 30,
        vx: 0,
        vy: 0,
        w: 196,
        h: 140,
        damage: Math.round(88 * dmgMult),
        chipDamage: 22,
        knockbackX: f.facing * 12.6,
        knockbackY: -4.2,
        hitstun: 34,
        guardBreak: true,
        life: 24,
        maxLife: 24,
        color: '#a855f7',
        brightColor: '#f3e8ff',
        hasHit: false,
        frame: 0,
      });
      return;
    }

    // Kaguya Otsutsuki [1]: Base Ash Bones | Form 1 Eighty Gods Vacuum Attack | Final God Tree Root Apocalypse!
    if (f.config.id === 'kaguya') {
      const dmgMult = this.getDamageMult(f);
      if (f.formLevel >= 2) {
        this.setCallout('GOD TREE ROOTS', 'CHAKRA DRAIN', 'crimson', 34);
        this.triggerShake(8, 18);
        sound.hit('heavy');
        const tx = clamp(opp.x, STAGE_LEFT + 32, STAGE_RIGHT - 32);
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'kaguya',
          kind: 'godTreeRoots',
          x: tx,
          y: GROUND_Y - 30,
          originX: tx,
          originY: GROUND_Y,
          vx: 0,
          vy: 0,
          w: 118,
          h: 82,
          damage: Math.round(126 * dmgMult),
          chipDamage: 24,
          knockbackX: 0,
          knockbackY: -2.0,
          hitstun: 44,
          life: 36,
          maxLife: 36,
          color: '#3f2720',
          brightColor: '#a855f7',
          hasHit: false,
          frame: 0,
        });
        return;
      }
      if (f.formLevel === 1) {
        this.setCallout('EIGHTY GODS VACUUM ATTACK', 'GUARD-SHREDDING FISTS', 'crimson', 34);
        this.triggerShake(7, 16);
        sound.special();
        for (let fi = 0; fi < 5; fi++) {
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'kaguya',
            kind: 'vacuumFists',
            x: f.x + f.facing * (28 + fi * 12),
            y: f.y - 26 - (fi % 3) * 10,
            originX: f.x,
            originY: f.y - 32,
            vx: f.facing * (12.2 + (fi % 2) * 1.4),
            vy: 0,
            w: 44,
            h: 34,
            damage: Math.round(38 * dmgMult),
            chipDamage: 10,
            knockbackX: f.facing * 5.8,
            knockbackY: -1.4,
            hitstun: 18,
            guardBreak: fi === 4,
            delayFrames: fi * 4,
            life: 44,
            maxLife: 44,
            color: '#c084fc',
            brightColor: '#f8fafc',
            hasHit: false,
            frame: 0,
          });
        }
        return;
      }
      // Base Form: All-Killing Ash Bones (guard-piercing + DoT!)
      this.setCallout('ALL-KILLING ASH BONES', 'GUARD PIERCE · DOT', 'gold', 26);
      sound.special();
      for (let bi = 0; bi < 3; bi++) {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'kaguya',
          kind: 'ashBone',
          x: f.x + f.facing * (24 + bi * 10),
          y: f.y - 30 - (bi - 1) * 8,
          originX: f.x,
          originY: f.y - 30,
          vx: f.facing * 12.6,
          vy: 0,
          w: 30,
          h: 10,
          damage: Math.round(38 * dmgMult),
          chipDamage: 14,
          knockbackX: f.facing * 4.5,
          knockbackY: -1.2,
          hitstun: 20,
          guardBreak: true,
          delayFrames: bi * 5,
          life: 48,
          maxLife: 48,
          color: '#64748b',
          brightColor: '#e2e8f0',
          hasHit: false,
          frame: 0,
        });
      }
      return;
    }

    // Kenjaku [1]: Base Spirit Swarm | Form 1 Gravity Crush | Final Maximum: Uzumaki!
    if (f.config.id === 'kenjaku') {
      const dmgMult = this.getDamageMult(f);
      if (f.formLevel >= 2) {
        this.spawnImpactRing(f.x + f.facing * 32, f.y - 34, '#991b1b', 62);
        this.spawnImpactRing(f.x + f.facing * 32, f.y - 34, '#09090b', 42);
        this.spawnSparks(f.x + f.facing * 32, f.y - 34, '#fca5a5', '#581c87', 24);
        this.triggerShake(9, 20);
        this.setCallout('MAXIMUM: UZUMAKI', 'SCREEN-WIDE BEAM', 'crimson', 40);
        sound.koGong();
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'kenjaku',
          kind: 'maximumUzumaki',
          x: f.x + f.facing * 185,
          y: f.y - 34,
          originX: f.x + f.facing * 26,
          originY: f.y - 34,
          vx: f.facing * 2.2,
          vy: 0,
          w: 360,
          h: 64,
          damage: Math.round(195 * dmgMult),
          chipDamage: 42,
          knockbackX: f.facing * 12.2,
          knockbackY: -4.8,
          hitstun: 44,
          guardBreak: true,
          life: 34,
          maxLife: 34,
          color: '#09090b',
          brightColor: '#ef4444',
          hasHit: false,
          multiHit: true,
          frame: 0,
        });
        return;
      }
      if (f.formLevel === 1) {
        this.spawnImpactRing(f.x, GROUND_Y - 12, '#7e22ce', 96);
        this.spawnImpactRing(f.x, f.y - 24, '#e9d5ff', 68);
        this.triggerShake(7, 16);
        this.setCallout('GRAVITY CRUSH', 'ANTI-GRAVITY FIELD', 'gold', 30);
        sound.hit('heavy');
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'kenjaku',
          kind: 'gravityCrush',
          x: f.x,
          y: GROUND_Y - 18,
          originX: f.x,
          originY: GROUND_Y,
          vx: 0,
          vy: 0,
          w: 196,
          h: 72,
          damage: Math.round(118 * dmgMult),
          chipDamage: 24,
          knockbackX: f.facing * 2.4,
          knockbackY: 8.5,
          hitstun: 54,
          life: 26,
          maxLife: 26,
          color: '#7e22ce',
          brightColor: '#e9d5ff',
          hasHit: false,
          frame: 0,
        });
        return;
      }
      // Base Form: Cursed Spirit Swarm rushing along the ground!
      this.spawnSparks(f.x + f.facing * 28, f.y - 20, '#a855f7', '#09090b', 16);
      this.setCallout('CURSED SPIRIT SWARM', 'PSEUDO-GETO', 'gold', 24);
      sound.special();
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'kenjaku',
        kind: 'cursedSwarm',
        x: f.x + f.facing * 36,
        y: GROUND_Y - 22,
        originX: f.x,
        originY: GROUND_Y - 22,
        vx: f.facing * 8.4,
        vy: 0,
        w: 66,
        h: 44,
        damage: Math.round(92 * dmgMult),
        chipDamage: 18,
        knockbackX: f.facing * 8.5,
        knockbackY: -3.2,
        hitstun: 26,
        life: 52,
        maxLife: 52,
        color: '#3b0764',
        brightColor: '#c084fc',
        hasHit: false,
        frame: 0,
      });
      return;
    }

    // Kurama Link Mode Ability 1: Chakra Claw Rush (Triple Extending Arms + Lunge)!
    if (f.isKlmActive && f.config.id === 'naruto') {
      const dmg = Math.round(78 * this.getDamageMult(f));
      f.vx = f.facing * 12.8;
      f.invulnFrames = Math.max(f.invulnFrames, 18);
      this.spawnSparks(f.x + f.facing * 24, f.y - 28, '#facc15', '#fef9c3', 18);
      this.spawnImpactRing(f.x + f.facing * 20, f.y - 28, '#fde047', 42);
      this.triggerShake(4, 10);
      this.setCallout('CHAKRA CLAW RUSH', 'KURAMA 3RD FORM', 'gold', 26);
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'naruto',
        kind: 'chakraClawRush',
        x: f.x + f.facing * 44,
        y: f.y - 30,
        originX: f.x,
        originY: f.y - 30,
        vx: f.facing * 12.2,
        vy: 0,
        w: 84,
        h: 52,
        damage: dmg,
        chipDamage: 22,
        knockbackX: f.facing * 5.8,
        knockbackY: -2.6,
        hitstun: 26,
        life: 32,
        maxLife: 32,
        color: '#facc15',
        brightColor: '#fef08a',
        hasHit: false,
        multiHit: true,
        frame: 0,
      });
      return;
    }

    const id = f.config.id;
    const formBonus = 1 + f.formLevel * 0.16;
    const dmg = Math.round(f.config.moves.skill1.damage * this.getDamageMult(f));

    if (id === 'mahoraga') {
      // Extermination Dharma Wheel: spinning golden 8-spoked blade crescent!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'mahoraga',
        kind: 'dharmaSlash',
        x: f.x + f.facing * 34,
        y: f.y - 32,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 8.6,
        vy: 0,
        w: 58,
        h: 58,
        damage: dmg,
        chipDamage: 22,
        knockbackX: f.facing * 6.8,
        knockbackY: -3.2,
        hitstun: 26,
        life: 62,
        maxLife: 62,
        color: '#f59e0b',
        brightColor: '#fef08a',
        hasHit: false,
        frame: 0,
      });
      return;
    }

    if (id === 'goku') {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: id,
        kind: 'beam',
        x: f.x + f.facing * 24,
        y: f.y - 28,
        originX: f.x + f.facing * 24,
        originY: f.y - 28,
        vx: f.facing * (12 + f.formLevel * 1.5),
        vy: 0,
        w: 22,
        h: Math.round(28 * formBonus),
        damage: dmg,
        chipDamage: 18 + f.formLevel * 6,
        knockbackX: f.facing * 6.2,
        knockbackY: -2.4,
        hitstun: 24,
        life: 32,
        maxLife: 32,
        color:
          f.formLevel === 2 ? '#e2e8f0' : f.formLevel === 1 ? '#facc15' : '#0284c7',
        brightColor: '#ffffff',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'yuta') {
      // Cursed Katana Rush: forward lunge + pink crescent slash!
      f.vx = f.facing * 9.5;
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'yuta',
        kind: 'katanaRush',
        x: f.x + f.facing * 32,
        y: f.y - 30,
        originX: f.x,
        originY: f.y - 30,
        vx: f.facing * 11.4,
        vy: 0,
        w: 58,
        h: 48,
        damage: dmg,
        chipDamage: 16,
        knockbackX: f.facing * 6.2,
        knockbackY: -2.4,
        hitstun: 24,
        life: 32,
        maxLife: 32,
        color: '#ec4899',
        brightColor: '#fdf2f8',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'vegeta') {
      // Galick Volley: rapid 4-orb burst fanning out!
      for (let k = 0; k < 4; k++) {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'vegeta',
          kind: 'kiVolley',
          x: f.x + f.facing * (22 + k * 14),
          y: f.y - 22 - (k % 2) * 16,
          originX: f.x,
          originY: f.y,
          vx: f.facing * (10.4 + k * 0.9),
          vy: (k - 1.5) * 0.45,
          w: 24,
          h: 20,
          damage: Math.round(dmg * 0.32),
          chipDamage: 5,
          knockbackX: f.facing * 3.8,
          knockbackY: -1.4,
          hitstun: 16,
          life: 44,
          maxLife: 44,
          color: f.formLevel === 2 ? '#e879f9' : '#9333ea',
          brightColor: '#ffffff',
          hasHit: false,
          frame: 0,
        });
      }
    } else if (id === 'gojo') {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: id,
        kind: 'orb',
        x: f.x + f.facing * 28,
        y: f.y - 29,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 7.0,
        vy: 0,
        w: 30,
        h: 30,
        damage: dmg,
        chipDamage: 16,
        knockbackX: f.facing * 6.8,
        knockbackY: -2.8,
        hitstun: 24,
        life: 62,
        maxLife: 62,
        color: '#ef4444',
        brightColor: '#fee2e2',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'naruto') {
      // Kurama Chakra Claw Rake: blazing triple fox-claw swipe!
      f.vx = f.facing * 6.8;
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'naruto',
        kind: 'baryonClaw',
        x: f.x + f.facing * 28,
        y: f.y - 30,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 9.8,
        vy: 0,
        w: 58,
        h: 48,
        damage: dmg,
        chipDamage: 16,
        knockbackX: f.facing * 6.2,
        knockbackY: -2.6,
        hitstun: 24,
        life: 44,
        maxLife: 44,
        color: '#f97316',
        brightColor: '#fef08a',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'sasuke') {
      // Chidori Stream: snapping zigzag lightning bolt straight from Sasuke's arm!
      f.vx = f.facing * 7.2;
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'sasuke',
        kind: 'chidoriBolt',
        x: f.x + f.facing * 30,
        y: f.y - 28,
        originX: f.x,
        originY: f.y - 28,
        vx: f.facing * 12.6,
        vy: 0,
        w: 44,
        h: 28,
        damage: dmg,
        chipDamage: 16,
        knockbackX: f.facing * 5.8,
        knockbackY: -2.4,
        hitstun: 24,
        life: 24,
        maxLife: 24,
        color: '#38bdf8',
        brightColor: '#ffffff',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'luffy') {
      // Gum-Gum Jet Pistol: elastic rubber arm tethered to Luffy snapping out & back!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'luffy',
        kind: 'rubberWhip',
        x: f.x + f.facing * 24,
        y: f.y - 28,
        originX: f.x,
        originY: f.y - 28,
        vx: f.facing * 14,
        vy: 0,
        w: 36,
        h: 28,
        damage: dmg,
        chipDamage: 14,
        knockbackX: f.facing * 6.0,
        knockbackY: -2.2,
        hitstun: 22,
        life: 22,
        maxLife: 22,
        color: '#18181b',
        brightColor: '#ef4444',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'ichigo') {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: id,
        kind: 'getsuga',
        x: f.x + f.facing * 28,
        y: f.y - 32,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 6.5,
        vy: 0,
        w: 30,
        h: 58,
        damage: dmg,
        chipDamage: 16,
        knockbackX: f.facing * 5.4,
        knockbackY: -2.4,
        hitstun: 22,
        life: 62,
        maxLife: 62,
        color: '#e11d48',
        brightColor: '#09090b',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'megumi') {
      // Nue lightning strike right on opponent!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: id,
        kind: 'lightning',
        x: opp.x,
        y: GROUND_Y,
        originX: opp.x,
        originY: 0,
        vx: 0,
        vy: 0,
        w: 28,
        h: GROUND_Y,
        damage: dmg,
        chipDamage: 14,
        knockbackX: f.facing * 3.8,
        knockbackY: -4.2,
        hitstun: 24,
        life: 16,
        maxLife: 16,
        color: '#38bdf8',
        brightColor: '#ffffff',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'sukuna') {
      // Dismantle '#': crisp invisible razor grid snapping directly over the enemy!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'sukuna',
        kind: 'sukunaDismantle',
        x: opp.x,
        y: opp.y - 28,
        originX: f.x,
        originY: f.y - 28,
        vx: 0,
        vy: 0,
        w: 68,
        h: 68,
        damage: dmg,
        chipDamage: 18,
        knockbackX: f.facing * 5.4,
        knockbackY: -2.2,
        hitstun: 24,
        life: 24,
        maxLife: 24,
        color: '#ef4444',
        brightColor: '#ffffff',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'yuji') {
      // Divergent Fist lunge + blue-red delayed cursed energy burst!
      f.vx = f.facing * 9.5;
      this.spawnImpactRing(f.x + f.facing * 20, f.y - 28, '#38bdf8', 28);
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'yuji',
        kind: 'fist',
        x: f.x + f.facing * 22,
        y: f.y - 28,
        originX: f.x + f.facing * 6,
        originY: f.y - 28,
        vx: f.facing * 10,
        vy: 0,
        w: 24,
        h: 20,
        damage: dmg,
        chipDamage: 14,
        knockbackX: f.facing * 5.8,
        knockbackY: -2.0,
        hitstun: 22,
        life: 20,
        maxLife: 20,
        color: '#2563eb',
        brightColor: '#ef4444',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'zoro') {
      // Dragon Twister: rising spinning emerald vortex along the ground!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'zoro',
        kind: 'dragonTwister',
        x: f.x + f.facing * 36,
        y: GROUND_Y - 46,
        originX: f.x,
        originY: GROUND_Y,
        vx: f.facing * 7.6,
        vy: 0,
        w: 54,
        h: 92,
        damage: dmg,
        chipDamage: 18,
        knockbackX: f.facing * 5.2,
        knockbackY: -4.8,
        hitstun: 26,
        life: 54,
        maxLife: 54,
        color: '#22c55e',
        brightColor: '#bbf7d0',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'madara') {
      // Majestic Destroyer Flame: roaring rolling wall of fire!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'madara',
        kind: 'flameWall',
        x: f.x + f.facing * 32,
        y: GROUND_Y - 28,
        originX: f.x + f.facing * 26,
        originY: GROUND_Y - 28,
        vx: f.facing * 7.4,
        vy: 0,
        w: 58,
        h: 62,
        damage: dmg,
        chipDamage: 18,
        knockbackX: f.facing * 6.0,
        knockbackY: -2.8,
        hitstun: 24,
        life: 44,
        maxLife: 44,
        color: '#ea580c',
        brightColor: '#fef08a',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'toji') {
      // Chain of a Thousand Miles: real animated steel chain + Inverted Spear snapping out & back!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'toji',
        kind: 'chainSpear',
        x: f.x + f.facing * 24,
        y: f.y - 28,
        originX: f.x,
        originY: f.y - 28,
        vx: f.facing * 14,
        vy: 0,
        w: 44,
        h: 26,
        damage: dmg,
        chipDamage: 16,
        knockbackX: -f.facing * 4.8,
        knockbackY: -2.0,
        hitstun: 24,
        life: 30,
        maxLife: 30,
        color: '#94a3b8',
        brightColor: '#38bdf8',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'tanjiro') {
      // Water Breathing: sinuous undulating Water Dragon serpent!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'tanjiro',
        kind: 'waterDragon',
        x: f.x + f.facing * 32,
        y: f.y - 30,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 8.2,
        vy: 0,
        w: 62,
        h: 36,
        damage: dmg,
        chipDamage: 16,
        knockbackX: f.facing * 5.8,
        knockbackY: -2.6,
        hitstun: 24,
        life: 52,
        maxLife: 52,
        color: '#0ea5e9',
        brightColor: '#e0f2fe',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'levi') {
      // ODM Thunder Spear: sticks with fuse then detonates!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'levi',
        kind: 'thunderSpear',
        x: f.x + f.facing * 24,
        y: f.y - 28,
        originX: f.x,
        originY: f.y - 28,
        targetX: clamp(opp.x, STAGE_LEFT + 20, STAGE_RIGHT - 20),
        targetY: opp.y - 28,
        vx: f.facing * 13.5,
        vy: 0,
        w: 40,
        h: 20,
        damage: dmg,
        chipDamage: 16,
        knockbackX: f.facing * 6.2,
        knockbackY: -3.2,
        hitstun: 26,
        life: 32,
        maxLife: 32,
        color: '#facc15',
        brightColor: '#f97316',
        hasHit: false,
        impactDone: false,
        frame: 0,
      });
    } else if (id === 'saitama') {
      // Normal Punch: zero-magic pure white air-pressure shock cone & rubble!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'saitama',
        kind: 'seriousShockCone',
        x: f.x + f.facing * 30,
        y: f.y - 30,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 11.2,
        vy: 0,
        w: 62,
        h: 58,
        damage: dmg,
        chipDamage: 22,
        knockbackX: f.facing * 9.8,
        knockbackY: -3.2,
        hitstun: 28,
        life: 38,
        maxLife: 38,
        color: '#ffffff',
        brightColor: '#e2e8f0',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'broly') {
      // Eraser Cannon: jagged growing green ki boulder crackling with lightning!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'broly',
        kind: 'brolyOrbBurst',
        x: f.x + f.facing * 34,
        y: f.y - 30,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 6.4,
        vy: 0,
        w: 38,
        h: 38,
        damage: dmg,
        chipDamage: 22,
        knockbackX: f.facing * 7.6,
        knockbackY: -3.4,
        hitstun: 26,
        life: 68,
        maxLife: 68,
        color: '#16a34a',
        brightColor: '#dcfce7',
        hasHit: false,
        multiHit: true,
        frame: 0,
      });
    } else if (id === 'aizen') {
      // Kurohitsugi (#90): towering obsidian coffin slamming shut & skewering inward!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'aizen',
        kind: 'kurohitsugi',
        x: opp.x,
        y: GROUND_Y,
        originX: opp.x,
        originY: GROUND_Y,
        vx: 0,
        vy: 0,
        w: 74,
        h: 92,
        damage: dmg,
        chipDamage: 20,
        knockbackX: f.facing * 4.4,
        knockbackY: -4.4,
        hitstun: 32,
        life: 36,
        maxLife: 36,
        color: '#581c87',
        brightColor: '#e879f9',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'killua') {
      // Lightning Palm: snapping electric palm dash that paralyzes on contact!
      f.vx = f.facing * 9.8;
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'killua',
        kind: 'lightningPalm',
        x: f.x + f.facing * 30,
        y: f.y - 28,
        originX: f.x,
        originY: f.y - 28,
        vx: f.facing * 12.2,
        vy: 0,
        w: 48,
        h: 40,
        damage: dmg,
        chipDamage: 16,
        knockbackX: f.facing * 4.8,
        knockbackY: -2.2,
        hitstun: 30,
        life: 24,
        maxLife: 24,
        color: '#38bdf8',
        brightColor: '#ffffff',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'jinwoo') {
      // Ruler's Authority: telekinetic violet hoist & slam right on opponent!
      this.spawnImpactRing(opp.x, opp.y - 30, '#a855f7', 46);
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'jinwoo',
        kind: 'shadowPool',
        x: opp.x,
        y: GROUND_Y,
        originX: opp.x,
        originY: GROUND_Y,
        vx: 0,
        vy: 0,
        w: 58,
        h: 92,
        damage: dmg,
        chipDamage: 18,
        knockbackX: -f.facing * 3.2,
        knockbackY: -5.4,
        hitstun: 28,
        life: 28,
        maxLife: 28,
        color: '#4c1d95',
        brightColor: '#e9d5ff',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'rengoku') {
      // Unknowing Fire: blazing dash forward trailing a roaring flame dragon!
      f.vx = f.facing * 11.4;
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'rengoku',
        kind: 'flameDragon',
        x: f.x + f.facing * 32,
        y: f.y - 28,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 10.6,
        vy: 0,
        w: 66,
        h: 48,
        damage: dmg,
        chipDamage: 18,
        knockbackX: f.facing * 6.8,
        knockbackY: -2.8,
        hitstun: 26,
        life: 44,
        maxLife: 44,
        color: '#f97316',
        brightColor: '#fef08a',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'escanor') {
      // Cruel Sun: slow hovering miniature sun drifting forward & burning repeatedly!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'escanor',
        kind: 'cruelSun',
        x: f.x + f.facing * 38,
        y: f.y - 58,
        originX: f.x,
        originY: f.y - 58,
        vx: f.facing * 2.5,
        vy: 0,
        w: 58,
        h: 58,
        damage: dmg,
        chipDamage: 18,
        knockbackX: f.facing * 4.6,
        knockbackY: -2.6,
        hitstun: 24,
        life: 86,
        maxLife: 86,
        color: '#f59e0b',
        brightColor: '#fffbeb',
        hasHit: false,
        multiHit: true,
        frame: 0,
      });
    } else {
      // Itachi Crow Storm burst
      for (let i = 0; i < 3; i++) {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: id,
          kind: 'crow',
          x: f.x + f.facing * 20,
          y: f.y - 18 - i * 14,
          originX: f.x,
          originY: f.y,
          vx: f.facing * (6.2 + i * 0.9),
          vy: 0,
          w: 18,
          h: 12,
          damage: Math.round(dmg * 0.38),
          chipDamage: 7,
          knockbackX: f.facing * 3.0,
          knockbackY: -1.0,
          hitstun: 16,
          life: 58,
          maxLife: 58,
          color: '#18181b',
          brightColor: '#ef4444',
          hasHit: false,
          frame: 0,
        });
      }
    }
  }

  private fireSkill2(f: FighterRuntime, opp: FighterRuntime) {
    // Mahito Phase 2 Raid Boss [2]: Body Repel — surging transfigured soul wave!
    if (f.visualVariant === 'mahito_boss') {
      f.facing = opp.x >= f.x ? 1 : -1;
      this.setCallout('BODY REPEL', 'TRANSFIGURED SOUL WAVE', 'crimson', 26);
      this.spawnImpactRing(f.x + f.facing * 26, f.y - 30, '#c084fc', 50);
      this.spawnSparks(f.x + f.facing * 26, f.y - 30, '#fdf4ff', '#7e22ce', 14);
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: f.config.id,
        kind: 'mahitoBodyRepel',
        x: f.x + f.facing * 32,
        y: f.y - 28,
        originX: f.x,
        originY: f.y - 28,
        vx: f.facing * 8.4,
        vy: 0,
        w: 62,
        h: 44,
        damage: 92,
        chipDamage: 24,
        knockbackX: f.facing * 9.8,
        knockbackY: -4.2,
        hitstun: 28,
        life: 52,
        maxLife: 52,
        color: '#a855f7',
        brightColor: '#f5d0fe',
        hasHit: false,
        frame: 0,
      });
      this.triggerShake(5.5, 10);
      sound.hit('heavy');
      return;
    }

    // Pain [2]: Base Universal Pull | Form 1 Preta Path Absorption | Final King of Hell: Revival!
    if (f.config.id === 'pain') {
      const dmgMult = this.getDamageMult(f);
      if (f.formLevel >= 2) {
        const heal = 340;
        f.hp = Math.min(f.maxHpCurrent, f.hp + heal);
        f.burnFrames = 0;
        f.stunFrames = 0;
        f.groundStunFrames = 0;
        this.spawnDamagePopup(f.x, f.y - 58, `+${heal} HP`, '#4ade80', true);
        this.setCallout('KING OF HELL', 'REVIVAL · CLEARED DEBUFFS', 'gold', 34);
        sound.koGong();
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'pain',
          kind: 'kingOfHellRevival',
          x: f.x - f.facing * 14,
          y: f.y - 40,
          originX: f.x,
          originY: f.y - 40,
          vx: 0,
          vy: 0,
          w: 96,
          h: 96,
          damage: 0,
          chipDamage: 0,
          knockbackX: 0,
          knockbackY: 0,
          hitstun: 0,
          life: 44,
          maxLife: 44,
          color: '#22c55e',
          brightColor: '#bbf7d0',
          hasHit: true,
          frame: 0,
        });
        return;
      }
      if (f.formLevel === 1) {
        let absorbed = 0;
        for (let pi = this.projectiles.length - 1; pi >= 0; pi--) {
          const proj = this.projectiles[pi];
          if (proj.owner !== f.slot && Math.hypot(proj.x - f.x, proj.y - (f.y - 30)) < 120) {
            absorbed += Math.max(40, Math.round(proj.damage * 0.85));
            this.projectiles.splice(pi, 1);
          }
        }
        const totalHeal = Math.max(95, absorbed);
        f.hp = Math.min(f.maxHpCurrent, f.hp + totalHeal);
        f.invulnFrames = Math.max(f.invulnFrames, 36);
        this.spawnDamagePopup(f.x, f.y - 54, `+${totalHeal}`, '#c084fc', false);
        this.setCallout('PRETA ABSORPTION', absorbed > 0 ? `ABSORBED +${totalHeal} HP!` : 'ENERGY BARRIER', 'gold', 30);
        sound.special();
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'pain',
          kind: 'pretaBarrier',
          x: f.x,
          y: f.y - 30,
          originX: f.x,
          originY: f.y - 30,
          vx: 0,
          vy: 0,
          w: 84,
          h: 84,
          damage: Math.round(42 * dmgMult),
          chipDamage: 12,
          knockbackX: f.facing * 5.0,
          knockbackY: -2.0,
          hitstun: 18,
          life: 44,
          maxLife: 44,
          color: '#a855f7',
          brightColor: '#e9d5ff',
          hasHit: false,
          frame: 0,
        });
        return;
      }
      // Base: Universal Pull (Banshō Ten'in) — yanks opponent straight to Pain and impales with black rod!
      this.setCallout('UNIVERSAL PULL', 'BANSHŌ TEN’IN', 'crimson', 30);
      sound.special();
      opp.x = clamp(f.x + f.facing * 42, STAGE_LEFT + 18, STAGE_RIGHT - 18);
      opp.y = GROUND_Y;
      opp.vy = 0;
      this.spawnImpactRing(opp.x, opp.y - 30, '#c084fc', 56);
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'pain',
        kind: 'universalPull',
        x: opp.x,
        y: opp.y - 30,
        originX: f.x,
        originY: f.y - 30,
        vx: 0,
        vy: 0,
        w: 78,
        h: 72,
        damage: Math.round(86 * dmgMult),
        chipDamage: 18,
        knockbackX: -f.facing * 2.0,
        knockbackY: -1.5,
        hitstun: 44,
        life: 24,
        maxLife: 24,
        color: '#a855f7',
        brightColor: '#f3e8ff',
        hasHit: false,
        frame: 0,
      });
      return;
    }

    // Kaguya Otsutsuki [2]: Base Byakugan Pulse | Form 1 Ice World: Freezing Prison | Final Dimensional Bone Storm!
    if (f.config.id === 'kaguya') {
      const dmgMult = this.getDamageMult(f);
      if (f.formLevel >= 2) {
        this.setCallout('DIMENSIONAL BONE STORM', '4-PORTAL CROSSFIRE', 'crimson', 34);
        sound.special();
        const origins = [
          { x: STAGE_LEFT + 20, y: GROUND_Y - 34, vx: 11.4, vy: 0 },
          { x: STAGE_RIGHT - 20, y: GROUND_Y - 34, vx: -11.4, vy: 0 },
          { x: clamp(opp.x - 50, STAGE_LEFT + 24, STAGE_RIGHT - 24), y: 58, vx: 2.8, vy: 6.4 },
          { x: clamp(opp.x + 50, STAGE_LEFT + 24, STAGE_RIGHT - 24), y: 58, vx: -2.8, vy: 6.4 },
        ];
        origins.forEach((o, idx) => {
          this.spawnImpactRing(o.x, o.y, '#09090b', 30);
          this.projectiles.push({
            id: this.nextId++,
            owner: f.slot,
            fighterId: 'kaguya',
            kind: 'ashBone',
            x: o.x,
            y: o.y,
            originX: o.x,
            originY: o.y,
            vx: o.vx,
            vy: o.vy,
            w: 32,
            h: 12,
            damage: Math.round(48 * dmgMult),
            chipDamage: 16,
            knockbackX: Math.sign(o.vx) * 4.5,
            knockbackY: -1.6,
            hitstun: 22,
            guardBreak: true,
            delayFrames: idx * 6,
            life: 48,
            maxLife: 48,
            color: '#64748b',
            brightColor: '#f8fafc',
            hasHit: false,
            frame: 0,
          });
        });
        return;
      }
      if (f.formLevel === 1) {
        this.dimensionMode = 'ice';
        this.dimensionTimer = 240;
        this.setCallout('ICE WORLD: FREEZING PRISON', '2-SECOND FREEZE', 'gold', 34);
        this.triggerShake(7, 16);
        sound.hit('heavy');
        const tx = clamp(opp.x, STAGE_LEFT + 28, STAGE_RIGHT - 28);
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'kaguya',
          kind: 'iceWorldPrison',
          x: tx,
          y: GROUND_Y - 34,
          originX: tx,
          originY: GROUND_Y,
          vx: 0,
          vy: 0,
          w: 112,
          h: 82,
          damage: Math.round(92 * dmgMult),
          chipDamage: 20,
          knockbackX: 0,
          knockbackY: -1.5,
          hitstun: 118,
          life: 32,
          maxLife: 32,
          color: '#38bdf8',
          brightColor: '#e0f2fe',
          hasHit: false,
          frame: 0,
        });
        return;
      }
      // Base Form: Byakugan Chakra Pulse
      this.spawnImpactRing(f.x, f.y - 30, '#e9d5ff', 88);
      this.triggerShake(5.5, 12);
      this.setCallout('BYAKUGAN CHAKRA PULSE', 'KNOCKBACK & STUN', 'gold', 24);
      sound.hit('heavy');
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'kaguya',
        kind: 'byakuganPulse',
        x: f.x,
        y: f.y - 30,
        originX: f.x,
        originY: f.y - 30,
        vx: 0,
        vy: 0,
        w: 168,
        h: 82,
        damage: Math.round(78 * dmgMult),
        chipDamage: 18,
        knockbackX: f.facing * 10.2,
        knockbackY: -3.2,
        hitstun: 36,
        life: 18,
        maxLife: 18,
        color: '#e2e8f0',
        brightColor: '#c084fc',
        hasHit: false,
        frame: 0,
      });
      return;
    }

    // Kenjaku [2]: Base Playful Cloud 3-Hit | Form 1 Ganesha Stomp | Final Mini Uzumaki Counter!
    if (f.config.id === 'kenjaku') {
      const dmgMult = this.getDamageMult(f);
      if (f.formLevel >= 2) {
        this.spawnImpactRing(f.x + f.facing * 34, f.y - 32, '#ef4444', 56);
        this.spawnImpactRing(f.x + f.facing * 34, f.y - 32, '#09090b', 34);
        this.triggerShake(7, 14);
        this.setCallout('MINI UZUMAKI', 'POINT-BLANK BLAST', 'crimson', 26);
        sound.superFreeze();
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'kenjaku',
          kind: 'miniUzumaki',
          x: f.x + f.facing * 40,
          y: f.y - 32,
          originX: f.x,
          originY: f.y - 32,
          vx: f.facing * 12.6,
          vy: 0,
          w: 72,
          h: 62,
          damage: Math.round(132 * dmgMult),
          chipDamage: 26,
          knockbackX: f.facing * 14.0,
          knockbackY: -4.2,
          hitstun: 38,
          life: 24,
          maxLife: 24,
          color: '#09090b',
          brightColor: '#f87171',
          hasHit: false,
          frame: 0,
        });
        return;
      }
      if (f.formLevel === 1) {
        // Special Grade: Ganesha — summons elephant curse behind him & reflects projectiles + pushes back!
        this.spawnImpactRing(f.x + f.facing * 18, f.y - 32, '#c084fc', 88);
        this.triggerShake(6, 14);
        this.setCallout('SPECIAL GRADE: GANESHA', 'OBSTACLE REMOVED', 'gold', 32);
        sound.hit('heavy');
        // Push back / clear opposing projectiles!
        this.projectiles = this.projectiles.filter(
          (pr) => pr.owner === f.slot || Math.abs(pr.x - f.x) > 165
        );
        // Spawn brief Ganesha summon visual behind Kenjaku
        this.summons = this.summons.filter((s) => !(s.owner === f.slot && s.kind === 'ganesha'));
        this.summons.push({
          id: this.nextId++,
          owner: f.slot,
          kind: 'ganesha',
          name: 'GANESHA',
          x: clamp(f.x - f.facing * 26, STAGE_LEFT + 22, STAGE_RIGHT - 22),
          y: GROUND_Y,
          vx: 0,
          vy: 0,
          facing: f.facing,
          color: '#a855f7',
          brightColor: '#f3e8ff',
          life: 96,
          maxLife: 96,
          attackCooldown: 40,
          attackAnim: 20,
          frame: 0,
        });
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'kenjaku',
          kind: 'ganeshaStomp',
          x: f.x + f.facing * 52,
          y: GROUND_Y - 26,
          originX: f.x,
          originY: GROUND_Y,
          vx: f.facing * 4.6,
          vy: 0,
          w: 148,
          h: 82,
          damage: Math.round(98 * dmgMult),
          chipDamage: 22,
          knockbackX: f.facing * 12.2,
          knockbackY: -4.2,
          hitstun: 36,
          life: 24,
          maxLife: 24,
          color: '#a855f7',
          brightColor: '#f3e8ff',
          hasHit: false,
          frame: 0,
        });
        return;
      }
      // Base Form: Playful Cloud Strike — rapid 3-hit melee flurry with red three-section staff!
      f.vx = f.facing * 9.5;
      this.setCallout('PLAYFUL CLOUD', '3-HIT STRIKE', 'crimson', 24);
      sound.swing(true);
      for (let hi = 0; hi < 3; hi++) {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'kenjaku',
          kind: 'playfulCloud',
          x: f.x + f.facing * (34 + hi * 14),
          y: f.y - 30 - (hi === 1 ? 8 : 0),
          originX: f.x,
          originY: f.y - 30,
          vx: f.facing * 6.2,
          vy: 0,
          w: 58,
          h: 36,
          damage: Math.round((34 + hi * 8) * dmgMult),
          chipDamage: 9,
          knockbackX: f.facing * (hi === 2 ? 7.8 : 2.6),
          knockbackY: hi === 2 ? -3.4 : -0.8,
          hitstun: hi === 2 ? 26 : 16,
          delayFrames: hi * 6,
          life: 16,
          maxLife: 16,
          color: '#dc2626',
          brightColor: '#fca5a5',
          hasHit: false,
          frame: 0,
        });
      }
      return;
    }

    // Kurama Link Mode Ability 2: Mini Tailed Beast Bomb (High-Speed Explosive Sphere)!
    if (f.isKlmActive && f.config.id === 'naruto') {
      const dmg = Math.round(138 * this.getDamageMult(f));
      const aimY = clamp((opp.y - 30 - (f.y - 30)) * 0.09, -3.2, 3.2);
      this.spawnImpactRing(f.x + f.facing * 30, f.y - 30, '#a855f7', 48);
      this.spawnImpactRing(f.x + f.facing * 30, f.y - 30, '#facc15', 30);
      this.spawnSparks(f.x + f.facing * 30, f.y - 30, '#e879f9', '#09090b', 16);
      this.triggerShake(5, 12);
      this.setCallout('MINI BIJUU BOMB', 'KURAMA 3RD FORM', 'gold', 30);
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'naruto',
        kind: 'miniBijuuBomb',
        x: f.x + f.facing * 34,
        y: f.y - 30,
        originX: f.x,
        originY: f.y - 30,
        vx: f.facing * 12.8,
        vy: aimY,
        w: 56,
        h: 56,
        damage: dmg,
        chipDamage: 34,
        knockbackX: f.facing * 9.5,
        knockbackY: -4.6,
        hitstun: 32,
        life: 52,
        maxLife: 52,
        color: '#09090b',
        brightColor: '#c084fc',
        hasHit: false,
        frame: 0,
      });
      return;
    }

    const id = f.config.id;
    const sizeScale = 1 + f.formLevel * 0.22;
    const dmg = Math.round(f.config.moves.skill2.damage * this.getDamageMult(f));

    if (id === 'mahoraga') {
      // Adapt Charge: uninterruptible golden shoulder ram crushing enemy projectiles!
      f.vx = f.facing * 12.6;
      f.invulnFrames = 20;
      this.spawnImpactRing(f.x, f.y - 36, '#fde047', 42);
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'mahoraga',
        kind: 'adaptCharge',
        x: f.x + f.facing * 30,
        y: f.y - 34,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 11.4,
        vy: 0,
        w: 68,
        h: 66,
        damage: dmg,
        chipDamage: 24,
        knockbackX: f.facing * 8.6,
        knockbackY: -4.4,
        hitstun: 28,
        life: 32,
        maxLife: 32,
        color: '#f59e0b',
        brightColor: '#fef08a',
        hasHit: false,
        frame: 0,
      });
      this.triggerShake(6, 16);
      return;
    }

    if (id === 'gojo') {
      // HOLLOW PURPLE scales MASSIVELY in Six Eyes & Infinity forms!
      const sz = Math.round(58 * sizeScale);
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: id,
        kind: 'orb',
        x: f.x + f.facing * 34,
        y: f.y - 34,
        originX: f.x,
        originY: f.y,
        vx: f.facing * (4.8 + f.formLevel * 0.7),
        vy: 0,
        w: sz,
        h: sz,
        damage: dmg,
        chipDamage: 28 + f.formLevel * 8,
        knockbackX: f.facing * 8.4,
        knockbackY: -4.4,
        hitstun: 34,
        life: 90,
        maxLife: 90,
        color: '#9333ea',
        brightColor: '#f5d0fe',
        hasHit: false,
        multiHit: true,
        frame: 0,
      });
    } else if (id === 'goku') {
      // Spirit Bomb giant energy sphere
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: id,
        kind: 'orb',
        x: f.x + f.facing * 34,
        y: f.y - 42,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 4.2,
        vy: 0,
        w: 54,
        h: 54,
        damage: dmg,
        chipDamage: 24,
        knockbackX: f.facing * 7.4,
        knockbackY: -4.4,
        hitstun: 30,
        life: 92,
        maxLife: 92,
        color: '#38bdf8',
        brightColor: '#ffffff',
        hasHit: false,
        multiHit: true,
        frame: 0,
      });
    } else if (id === 'naruto') {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: id,
        kind: 'shuriken',
        x: f.x + f.facing * 30,
        y: f.y - 30,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 6.0,
        vy: 0,
        w: 42,
        h: 42,
        damage: dmg,
        chipDamage: 22,
        knockbackX: f.facing * 6.4,
        knockbackY: -4.4,
        hitstun: 28,
        life: 78,
        maxLife: 78,
        color: '#38bdf8',
        brightColor: '#ffffff',
        hasHit: false,
        multiHit: true,
        frame: 0,
      });
    } else if (id === 'luffy') {
      // Red Roc flaming giant fist!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: id,
        kind: 'fist',
        x: f.x + f.facing * 26,
        y: f.y - 32,
        originX: f.x + f.facing * 8,
        originY: f.y - 30,
        vx: f.facing * 9.5,
        vy: 0,
        w: 36,
        h: 32,
        damage: dmg,
        chipDamage: 22,
        knockbackX: f.facing * 7.4,
        knockbackY: -4.0,
        hitstun: 28,
        life: 24,
        maxLife: 24,
        color: '#dc2626',
        brightColor: '#fef08a',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'ichigo') {
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'ichigo',
        kind: 'getsuga',
        x: f.x + f.facing * 34,
        y: f.y - 42,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 7.4,
        vy: 0,
        w: 40,
        h: 82,
        damage: dmg,
        chipDamage: 26,
        knockbackX: f.facing * 7.6,
        knockbackY: -4.2,
        hitstun: 30,
        life: 64,
        maxLife: 64,
        color: '#e11d48',
        brightColor: '#09090b',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'yuta') {
      // Pure Love Blast: thick blazing pink-white beam straight from Rika's ring!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'yuta',
        kind: 'beam',
        x: f.x + f.facing * 28,
        y: f.y - 32,
        originX: f.x + f.facing * 28,
        originY: f.y - 32,
        vx: f.facing * 13.5,
        vy: 0,
        w: 38,
        h: 48,
        damage: dmg,
        chipDamage: 26,
        knockbackX: f.facing * 8.0,
        knockbackY: -3.8,
        hitstun: 30,
        life: 36,
        maxLife: 36,
        color: '#ec4899',
        brightColor: '#fdf2f8',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'sukuna') {
      // Fuga Open Furnace: blazing orange-yellow fire arrow!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'sukuna',
        kind: 'arrow',
        x: f.x + f.facing * 26,
        y: f.y - 30,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 11.2,
        vy: 0,
        w: 52,
        h: 22,
        damage: dmg,
        chipDamage: 24,
        knockbackX: f.facing * 7.6,
        knockbackY: -3.8,
        hitstun: 28,
        life: 52,
        maxLife: 52,
        color: '#f97316',
        brightColor: '#fef08a',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'sasuke') {
      // Onyx Chidori Lance: snapping violet-white lightning spear straight from Sasuke!
      f.vx = f.facing * 8;
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'sasuke',
        kind: 'chidoriBolt',
        x: f.x + f.facing * 30,
        y: f.y - 30,
        originX: f.x,
        originY: f.y - 30,
        vx: f.facing * 14,
        vy: 0,
        w: 54,
        h: 34,
        damage: dmg,
        chipDamage: 24,
        knockbackX: f.facing * 7.2,
        knockbackY: -3.6,
        hitstun: 28,
        life: 28,
        maxLife: 28,
        color: '#a855f7',
        brightColor: '#e0f2fe',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'yuji') {
      // BLACK FLASH: spatial distortion fist shockpoint — NOT a sky lightning bolt!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'yuji',
        kind: 'blackFlash',
        x: opp.x,
        y: opp.y - 28,
        originX: f.x,
        originY: f.y - 28,
        vx: 0,
        vy: 0,
        w: 66,
        h: 66,
        damage: Math.round(dmg * 1.15),
        chipDamage: 24,
        knockbackX: f.facing * 7.6,
        knockbackY: -4.4,
        hitstun: 32,
        life: 24,
        maxLife: 24,
        color: '#09090b',
        brightColor: '#ef4444',
        hasHit: false,
        frame: 0,
      });
      this.spawnImpactRing(opp.x, opp.y - 28, '#ef4444', 44);
    } else if (id === 'zoro') {
      // Purge Onigiri: blinding cross-screen dash + wide purple-emerald wave!
      f.vx = f.facing * 13;
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'zoro',
        kind: 'slashWave',
        x: f.x + f.facing * 36,
        y: f.y - 30,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 12,
        vy: 0,
        w: 58,
        h: 34,
        damage: dmg,
        chipDamage: 24,
        knockbackX: f.facing * 7.6,
        knockbackY: -3.8,
        hitstun: 28,
        life: 32,
        maxLife: 32,
        color: '#9333ea',
        brightColor: '#4ade80',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'vegeta') {
      // Final Flash: massive golden-white twin-charged beam!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'vegeta',
        kind: 'beam',
        x: f.x + f.facing * 28,
        y: f.y - 30,
        originX: f.x + f.facing * 28,
        originY: f.y - 30,
        vx: f.facing * 14,
        vy: 0,
        w: 36,
        h: 42,
        damage: dmg,
        chipDamage: 28,
        knockbackX: f.facing * 8.2,
        knockbackY: -3.6,
        hitstun: 30,
        life: 30,
        maxLife: 30,
        color: '#facc15',
        brightColor: '#fef9c3',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'madara') {
      // Tengai Shinsei: REAL blazing craggy meteorite streaking down from the sky!
      const targetX = clamp(opp.x, STAGE_LEFT + 28, STAGE_RIGHT - 28);
      const startX = targetX - f.facing * 125;
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'madara',
        kind: 'meteor',
        x: startX,
        y: -68,
        originX: startX,
        originY: -68,
        targetX,
        targetY: GROUND_Y - 18,
        vx: 0,
        vy: 0,
        w: 72,
        h: 72,
        damage: dmg,
        chipDamage: 26,
        knockbackX: f.facing * 6.8,
        knockbackY: -5.4,
        hitstun: 32,
        life: 48,
        maxLife: 48,
        color: '#7e22ce',
        brightColor: '#fb923c',
        hasHit: false,
        impactDone: false,
        frame: 0,
      });
      this.setStatus(opp, 'TENGAI SHINSEI!', '#fb923c', 44);
    } else if (id === 'toji') {
      // Playful Cloud: bouncing cursed three-section staff hurled across the floor!
      f.vx = f.facing * 6;
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'toji',
        kind: 'playfulCloud',
        x: f.x + f.facing * 26,
        y: f.y - 34,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 8.4,
        vy: -4.2,
        w: 44,
        h: 36,
        damage: dmg,
        chipDamage: 22,
        knockbackX: f.facing * 7.2,
        knockbackY: -3.6,
        hitstun: 28,
        life: 58,
        maxLife: 58,
        color: '#dc2626',
        brightColor: '#fef08a',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'tanjiro') {
      // Hinokami Kagura: blazing spinning fire-katana Sun Wheel!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'tanjiro',
        kind: 'sunWheel',
        x: f.x + f.facing * 30,
        y: f.y - 32,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 9.8,
        vy: 0,
        w: 56,
        h: 56,
        damage: dmg,
        chipDamage: 20,
        knockbackX: f.facing * 6.4,
        knockbackY: -3.2,
        hitstun: 26,
        life: 48,
        maxLife: 48,
        color: '#ea580c',
        brightColor: '#fef08a',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'levi') {
      // Ackerman Spin: parallel twin teal ultrahard steel ODM slash arcs!
      f.vx = f.facing * 11;
      for (let k = 0; k < 2; k++) {
        this.projectiles.push({
          id: this.nextId++,
          owner: f.slot,
          fighterId: 'levi',
          kind: 'odmSlashArc',
          x: f.x + f.facing * (24 + k * 20),
          y: f.y - 24 - k * 14,
          originX: f.x,
          originY: f.y,
          vx: f.facing * (12.2 + k),
          vy: 0,
          w: 54,
          h: 44,
          damage: Math.round(dmg * 0.56),
          chipDamage: 14,
          knockbackX: f.facing * 5.6,
          knockbackY: -2.4,
          hitstun: 22,
          life: 36,
          maxLife: 36,
          color: '#14b8a6',
          brightColor: '#ffffff',
          hasHit: false,
          frame: 0,
        });
      }
    } else if (id === 'saitama') {
      // Consecutive Normal Punches: rapid-fire translucent fist barrage!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'saitama',
        kind: 'consecFists',
        x: f.x + f.facing * 42,
        y: f.y - 30,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 6.4,
        vy: 0,
        w: 76,
        h: 58,
        damage: dmg,
        chipDamage: 24,
        knockbackX: f.facing * 7.8,
        knockbackY: -3.2,
        hitstun: 28,
        life: 44,
        maxLife: 44,
        color: '#ef4444',
        brightColor: '#ffffff',
        hasHit: false,
        multiHit: true,
        frame: 0,
      });
    } else if (id === 'broly') {
      // Gigantic Meteor: craggy emerald ki boulder crashing diagonally from the sky!
      const targetX = clamp(opp.x, STAGE_LEFT + 28, STAGE_RIGHT - 28);
      const startX = targetX - f.facing * 115;
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'broly',
        kind: 'meteor',
        x: startX,
        y: -68,
        originX: startX,
        originY: -68,
        targetX,
        targetY: GROUND_Y - 18,
        vx: 0,
        vy: 0,
        w: 76,
        h: 76,
        damage: dmg,
        chipDamage: 28,
        knockbackX: f.facing * 8.4,
        knockbackY: -5.4,
        hitstun: 32,
        life: 48,
        maxLife: 48,
        color: '#16a34a',
        brightColor: '#dcfce7',
        hasHit: false,
        impactDone: false,
        frame: 0,
      });
      this.setStatus(opp, 'GIGANTIC METEOR!', '#4ade80', 44);
    } else if (id === 'killua') {
      // Heavy Alloy Yo-Yo: long steel chain yo-yo sweeping out and snapping back!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'killua',
        kind: 'yoyoArc',
        x: f.x + f.facing * 24,
        y: f.y - 28,
        originX: f.x,
        originY: f.y - 28,
        vx: f.facing * 15,
        vy: 0,
        w: 38,
        h: 34,
        damage: dmg,
        chipDamage: 18,
        knockbackX: f.facing * 5.8,
        knockbackY: -2.4,
        hitstun: 26,
        life: 32,
        maxLife: 32,
        color: '#38bdf8',
        brightColor: '#ffffff',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'jinwoo') {
      // Kamish's Daggers: twin violet cursed daggers thrown out & recalled back!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'jinwoo',
        kind: 'daggerRecall',
        x: f.x + f.facing * 26,
        y: f.y - 30,
        originX: f.x,
        originY: f.y - 30,
        vx: f.facing * 14.5,
        vy: 0,
        w: 44,
        h: 28,
        damage: dmg,
        chipDamage: 18,
        knockbackX: -f.facing * 4.8,
        knockbackY: -2.4,
        hitstun: 26,
        life: 34,
        maxLife: 34,
        color: '#8b5cf6',
        brightColor: '#ffffff',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'rengoku') {
      // Blooming Flame Undulation: spinning protective ring deleting enemy projectiles!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'rengoku',
        kind: 'flameRing',
        x: f.x,
        y: f.y - 30,
        originX: f.x,
        originY: f.y - 30,
        vx: 0,
        vy: 0,
        w: 94,
        h: 82,
        damage: dmg,
        chipDamage: 18,
        knockbackX: f.facing * 7.4,
        knockbackY: -3.2,
        hitstun: 26,
        life: 34,
        maxLife: 34,
        color: '#f97316',
        brightColor: '#fef08a',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'escanor') {
      // Divine Axe Rhitta: sweeping golden battle-axe crescent launcher!
      f.vx = f.facing * 7.2;
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'escanor',
        kind: 'rhittaCleave',
        x: f.x + f.facing * 38,
        y: f.y - 34,
        originX: f.x,
        originY: f.y,
        vx: f.facing * 8.6,
        vy: 0,
        w: 72,
        h: 72,
        damage: dmg,
        chipDamage: 26,
        knockbackX: f.facing * 8.8,
        knockbackY: -5.2,
        hitstun: 32,
        life: 38,
        maxLife: 38,
        color: '#facc15',
        brightColor: '#ffffff',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'aizen') {
      // Kyoka Mirror Shatter: diamond glass shards hovering then shattering diagonally!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'aizen',
        kind: 'kyokaShatter',
        x: opp.x,
        y: GROUND_Y,
        originX: opp.x,
        originY: GROUND_Y,
        vx: 0,
        vy: 0,
        w: 84,
        h: 88,
        damage: dmg,
        chipDamage: 20,
        knockbackX: f.facing * 6.4,
        knockbackY: -3.2,
        hitstun: 28,
        life: 32,
        maxLife: 32,
        color: '#c084fc',
        brightColor: '#ffffff',
        hasHit: false,
        frame: 0,
      });
    } else if (id === 'itachi') {
      // Amaterasu: erupting inextinguishable black flames rising from the ground + burn DoT!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: 'itachi',
        kind: 'blackFlames',
        x: opp.x,
        y: GROUND_Y,
        originX: opp.x,
        originY: GROUND_Y,
        vx: 0,
        vy: 0,
        w: 52,
        h: 88,
        damage: dmg,
        chipDamage: 20,
        knockbackX: f.facing * 4.4,
        knockbackY: -4.2,
        hitstun: 26,
        life: 40,
        maxLife: 40,
        color: '#09090b',
        brightColor: '#ef4444',
        hasHit: false,
        frame: 0,
      });
    } else {
      // Megumi Shadow Barrage: liquid shadow pool erupting with shadow claws & spikes!
      this.projectiles.push({
        id: this.nextId++,
        owner: f.slot,
        fighterId: id,
        kind: 'shadowPool',
        x: opp.x,
        y: GROUND_Y,
        originX: opp.x,
        originY: GROUND_Y,
        vx: 0,
        vy: 0,
        w: 66,
        h: 82,
        damage: dmg,
        chipDamage: 20,
        knockbackX: f.facing * 4.8,
        knockbackY: -4.8,
        hitstun: 28,
        life: 36,
        maxLife: 36,
        color: '#020617',
        brightColor: '#38bdf8',
        hasHit: false,
        frame: 0,
      });
    }
    this.triggerShake(5, 14);
  }

  private updateSummons() {
    for (let i = this.summons.length - 1; i >= 0; i--) {
      const s = this.summons[i];
      const frozenByVoid = Boolean(
        !s.isExtraSummon &&
          this.activeDomain &&
          this.activeDomain.kind === 'void' &&
          this.activeDomain.owner !== s.owner
      );
      if (frozenByVoid) {
        if (s.life <= 0) {
          this.spawnImpactRing(s.x, s.y - 32, s.color, 26);
          this.summons.splice(i, 1);
        }
        continue;
      }
      s.frame++;
      s.life--;
      if (s.attackAnim > 0) s.attackAnim--;
      if (s.attackCooldown > 0) s.attackCooldown--;

      const opp = this.fighters[s.owner === 0 ? 1 : 0];
      const owner = this.fighters[s.owner];
      const dist = opp.x - s.x;
      s.facing = dist >= 0 ? 1 : -1;

      if (Math.abs(dist) > (s.isExtraSummon ? 42 : 46)) {
        const moveSpd = s.isExtraSummon
          ? 3.35
          : s.kind === 'mahoraga'
            ? 2.4
            : s.kind === 'shrine_spirit'
              ? 2.8
              : 3.1;
        s.vx = s.facing * moveSpd;
        s.x = clamp(s.x + s.vx, STAGE_LEFT + 14, STAGE_RIGHT - 14);
      }

      // Supercharged Extra Ability Mahoraga actually casts his signature techniques!
      if (s.isExtraSummon && s.kind === 'mahoraga' && opp.state !== 'ko') {
        s.specialCooldown = (s.specialCooldown ?? 60) - 1;
        if (s.specialCooldown <= 0) {
          const step = (s.specialStep ?? 0) % 4;
          s.specialStep = step + 1;
          s.specialCooldown = 86;
          s.attackAnim = 22;
          const sDmgMult = this.getDamageMult(owner);

          if (step === 0) {
            // 1. Dharma Slash wave projectile!
            this.setStatus(owner, 'MAHORAGA · DHARMA SLASH', '#fde047', 40);
            sound.special();
            this.spawnImpactRing(s.x + s.facing * 20, s.y - 34, '#fde047', 38);
            this.projectiles.push({
              id: this.nextId++,
              owner: s.owner,
              fighterId: 'mahoraga',
              kind: 'dharmaSlash',
              x: s.x + s.facing * 28,
              y: s.y - 34,
              originX: s.x,
              originY: s.y - 34,
              vx: s.facing * 9.8,
              vy: 0,
              w: 44,
              h: 50,
              damage: Math.round(78 * sDmgMult),
              chipDamage: 20,
              knockbackX: s.facing * 6.8,
              knockbackY: -2.4,
              hitstun: 22,
              life: 36,
              maxLife: 36,
              color: '#f8fafc',
              brightColor: '#fde047',
              hasHit: false,
              frame: 0,
            });
          } else if (step === 1) {
            // 2. Wheel Adaptation! Clears domain stun/slow on Sukuna, heals & grants armor!
            owner.domainStunnedFrames = 0;
            owner.domainSlowFrames = 0;
            owner.domainSilencedFrames = 0;
            owner.adaptBuffFrames = Math.max(owner.adaptBuffFrames, 180);
            const heal = this.isHealingBlocked(owner) ? 0 : 85;
            if (heal > 0) {
              owner.hp = Math.min(owner.maxHpCurrent, owner.hp + heal);
              owner.displayHp = Math.max(owner.displayHp, owner.hp);
              this.spawnDamagePopup(owner.x, owner.y - 54, `ADAPT +${heal}`, '#fde047', false);
            }
            this.setStatus(owner, 'WHEEL ADAPTED!', '#fde047', 42);
            this.spawnImpactRing(s.x, s.y - 46, '#fde047', 58);
            this.spawnImpactRing(owner.x, owner.y - 32, '#fde047', 42);
            sound.superFreeze();
          } else if (step === 2) {
            // 3. Divine Judgment Sky-Blade Slam right onto the opponent!
            const targetX = clamp(opp.x, STAGE_LEFT + 28, STAGE_RIGHT - 28);
            s.x = clamp(targetX - s.facing * 36, STAGE_LEFT + 20, STAGE_RIGHT - 20);
            this.setStatus(owner, 'MAHORAGA · JUDGMENT!', '#fde047', 44);
            this.spawnImpactRing(targetX, GROUND_Y - 24, '#fde047', 62);
            this.triggerShake(5.5, 12);
            sound.hit('heavy');
            this.projectiles.push({
              id: this.nextId++,
              owner: s.owner,
              fighterId: 'mahoraga',
              kind: 'wheelJudgment',
              x: targetX,
              y: GROUND_Y - 40,
              originX: targetX,
              originY: GROUND_Y - 120,
              targetX,
              targetY: GROUND_Y - 16,
              vx: 0,
              vy: 0,
              w: 62,
              h: 92,
              damage: Math.round(92 * sDmgMult),
              chipDamage: 24,
              knockbackX: s.facing * 7.2,
              knockbackY: -4.4,
              hitstun: 26,
              life: 24,
              maxLife: 24,
              color: '#f8fafc',
              brightColor: '#fde047',
              hasHit: false,
              frame: 0,
            });
          } else {
            // 4. Positive-Energy Adaptation Dash Charge!
            s.x = clamp(opp.x - s.facing * 34, STAGE_LEFT + 20, STAGE_RIGHT - 20);
            this.spawnSparks(s.x, s.y - 32, '#fde047', '#ffffff', 16);
            this.projectiles.push({
              id: this.nextId++,
              owner: s.owner,
              fighterId: 'mahoraga',
              kind: 'adaptCharge',
              x: s.x + s.facing * 24,
              y: s.y - 28,
              originX: s.x,
              originY: s.y - 28,
              vx: s.facing * 10.2,
              vy: 0,
              w: 50,
              h: 48,
              damage: Math.round(72 * sDmgMult),
              chipDamage: 18,
              knockbackX: s.facing * 7.5,
              knockbackY: -3.2,
              hitstun: 22,
              life: 20,
              maxLife: 20,
              color: '#fde047',
              brightColor: '#ffffff',
              hasHit: false,
              frame: 0,
            });
            sound.special();
          }
        }
      }

      // Supercharged Extra Ability Shadow Igris actively slashes & casts Monarch waves!
      if (s.isExtraSummon && s.kind === 'igris' && opp.state !== 'ko') {
        s.specialCooldown = (s.specialCooldown ?? 50) - 1;
        if (s.specialCooldown <= 0) {
          const step = (s.specialStep ?? 0) % 3;
          s.specialStep = step + 1;
          s.specialCooldown = 74;
          s.attackAnim = 20;
          const sDmgMult = this.getDamageMult(owner);

          if (step === 0) {
            // 1. Shadow Crescent Wave!
            this.setStatus(owner, 'IGRIS · SHADOW SLASH', '#c084fc', 38);
            sound.special();
            this.projectiles.push({
              id: this.nextId++,
              owner: s.owner,
              fighterId: 'jinwoo',
              kind: 'igrisCrimsonSlash',
              x: s.x + s.facing * 26,
              y: s.y - 34,
              originX: s.x,
              originY: s.y - 34,
              vx: s.facing * 10.2,
              vy: 0,
              w: 44,
              h: 52,
              damage: Math.round(80 * sDmgMult),
              chipDamage: 20,
              knockbackX: s.facing * 6.5,
              knockbackY: -2.2,
              hitstun: 22,
              life: 36,
              maxLife: 36,
              color: '#6b21a8',
              brightColor: '#e9d5ff',
              hasHit: false,
              frame: 0,
            });
          } else if (step === 1) {
            // 2. Shadow Dash Slash right behind/in front of enemy!
            s.x = clamp(opp.x - s.facing * 32, STAGE_LEFT + 18, STAGE_RIGHT - 18);
            this.spawnSparks(s.x, s.y - 30, '#c084fc', '#09090b', 18);
            this.spawnImpactRing(s.x, s.y - 30, '#9333ea', 44);
            this.setStatus(owner, 'IGRIS · DASH CLEAVE', '#c084fc', 36);
            sound.dash();
            this.applyHitResult(
              owner,
              opp,
              {
                damage: Math.round(74 * sDmgMult),
                chipDamage: 18,
                startup: 0,
                active: 1,
                recovery: 0,
                reachX: 52,
                hitY: -28,
                hitH: 48,
                knockbackX: s.facing * 6.0,
                knockbackY: -3.2,
                hitstun: 22,
                blockstun: 10,
                hitstop: 5,
                awakenGain: 8,
                isHeavy: true,
              },
              opp.state === 'block',
              opp.x,
              opp.y - 28
            );
          } else {
            // 3. Monarch Rising Cleave launcher!
            this.spawnImpactRing(opp.x, opp.y - 30, '#a855f7', 50);
            this.spawnSparks(opp.x, opp.y - 30, '#e9d5ff', '#581c87', 16);
            sound.hit('heavy');
            this.applyHitResult(
              owner,
              opp,
              {
                damage: Math.round(88 * sDmgMult),
                chipDamage: 22,
                startup: 0,
                active: 1,
                recovery: 0,
                reachX: 56,
                hitY: -30,
                hitH: 52,
                knockbackX: s.facing * 5.2,
                knockbackY: -5.4,
                hitstun: 26,
                blockstun: 12,
                hitstop: 6,
                awakenGain: 10,
                isHeavy: true,
                isLauncher: true,
              },
              opp.state === 'block',
              opp.x,
              opp.y - 30
            );
          }
        }
      }

      // Autonomous companion attack! Respects invuln, knockdown, block, armor & shows damage popups.
      if (
        Math.abs(dist) < (s.isExtraSummon ? 86 : 76) &&
        s.attackCooldown <= 0 &&
        opp.invulnFrames <= 0 &&
        opp.state !== 'knockdown' &&
        opp.state !== 'ko'
      ) {
        s.attackAnim = 14;
        s.attackCooldown = s.isExtraSummon
          ? 44
          : s.kind === 'mahoraga' || s.kind === 'rika' || s.kind === 'igris'
            ? 54
            : 66;
        const baseRaw = s.isExtraSummon
          ? 58
          : s.kind === 'mahoraga' || s.kind === 'rika' || s.kind === 'igris'
            ? 46
            : 38;
        const baseDmg = Math.round(baseRaw * this.getDamageMult(owner));
        if (opp.state === 'block') {
          const chip = Math.max(6, Math.round(baseDmg * 0.25));
          opp.hp = Math.max(1, opp.hp - chip);
          opp.guardHp = Math.max(0, opp.guardHp - 12);
          owner.damageDealtMatch += chip;
          opp.vx = s.facing * 2.2;
          this.spawnSparks(opp.x, opp.y - 28, '#38bdf8', '#e0f2fe', 7);
          this.spawnDamagePopup(opp.x, opp.y - 44, `-${chip}`, '#bae6fd', false);
          sound.block();
        } else {
          const defPerk = this.getActivePerk(opp);
          const nullified = this.isBuffsNullified(opp);
          let dmg = baseDmg;
          if (!nullified && opp.adaptBuffFrames > 0) dmg = Math.round(dmg * 0.58);
          else if (defPerk === 'toon_armor') dmg = Math.round(dmg * 0.74);
          else if (defPerk === 'adapt_armor') dmg = Math.round(dmg * 0.78);
          opp.hp = Math.max(0, opp.hp - dmg);
          owner.damageDealtMatch += dmg;
          owner.awaken = Math.min(MAX_AWAKEN, owner.awaken + 7);
          owner.comboCount++;
          owner.comboDamage += dmg;
          owner.comboTimer = 48;
          owner.maxComboMatch = Math.max(owner.maxComboMatch, owner.comboCount);
          opp.flashFrames = 4;
          opp.vx = s.facing * 3.6;
          if (opp.state !== 'hitstun') {
            opp.state = 'hitstun';
            opp.stateFrame = 0;
            opp.stunFrames = 14;
          }
          this.spawnDamagePopup(opp.x, opp.y - 44, `-${dmg}`, s.brightColor, false);
          this.spawnSparks(opp.x, opp.y - 28, s.color, s.brightColor, 10);
          this.spawnImpactRing(opp.x, opp.y - 28, s.brightColor, 18);
          this.triggerShake(2.8, 6);
          sound.hit('heavy');
        }
      }

      if (s.life <= 0) {
        this.spawnImpactRing(s.x, s.y - 32, s.color, 26);
        this.summons.splice(i, 1);
      }
    }
  }

  private pickRaidBossTarget(): FighterRuntime {
    const alive: FighterRuntime[] = [];
    if (this.fighters[0].hp > 0) alive.push(this.fighters[0]);
    for (const a of this.raidAllies) {
      if (a.fighter.hp > 0) alive.push(a.fighter);
    }
    if (alive.length === 0) return this.fighters[0];
    const boss = this.fighters[1];
    alive.sort((a, b) => Math.abs(a.x - boss.x) - Math.abs(b.x - boss.x));
    return alive[0];
  }

  private isMinionsOnlyPhase(): boolean {
    return (
      this.mode === 'RAID' &&
      this.raidPhase === 1 &&
      (this.raidId === 'arising_igris' ||
        this.raidId === 'shibuya_incident' ||
        this.raidId === 'destruction_of_konoha')
    );
  }

  private updateRaidAllies() {
    if (this.mode !== 'RAID' || this.raidAllies.length === 0) return;
    const boss = this.fighters[1];
    const minionsOnly = this.isMinionsOnlyPhase();
    for (const ally of this.raidAllies) {
      const f = ally.fighter;
      if (f.displayHp > f.hp) f.displayHp = Math.max(f.hp, f.displayHp - 5.5);
      else f.displayHp = f.hp;
      if (f.flashFrames > 0) f.flashFrames--;
      if (f.invulnFrames > 0) f.invulnFrames--;
      if (f.cdSkill1 > 0) f.cdSkill1--;
      if (f.cdSkill2 > 0) f.cdSkill2--;
      if (f.cdSummon > 0) f.cdSummon--;
      if (f.cdDomain > 0) f.cdDomain--;
      if (f.cdExtra > 0) f.cdExtra--;
      if (f.hp <= 0) {
        f.state = 'ko';
        this.applyPhysicsOnly(f);
        continue;
      }
      this.updateFighter(f, boss, ally.input);
      // Ally melee hit against boss or raid minions
      if (!f.attackHasHit) {
        const hb = this.getActiveHitbox(f);
        if (hb) {
          let hitMinion = false;
          for (const m of this.raidMinions) {
            const mw = m.isBoss ? 22 : 16;
            const mh = m.isBoss ? 60 : 50;
            if (m.hp > 0 && rectsOverlap(hb.x, hb.y, hb.w, hb.h, m.x - mw, m.y - mh, mw * 2, mh)) {
              this.damageRaidMinion(m, hb.data.damage * this.getDamageMult(f), f.facing, f);
              f.attackHasHit = true;
              hitMinion = true;
              break;
            }
          }
          if (!hitMinion && !minionsOnly) {
            this.tryHit(f, boss, hb);
          }
        }
      }
      // Boss melee hit against ally
      if (!boss.attackHasHit && !minionsOnly) {
        const bhb = this.getActiveHitbox(boss);
        if (bhb) this.tryHit(boss, f, bhb);
      }
    }
  }

  private updateRaidMinions() {
    if (this.raidMinions.length === 0) return;
    const players = [this.fighters[0], ...this.raidAllies.map((a) => a.fighter)].filter((p) => p.hp > 0);
    if (players.length === 0) return;

    for (const m of this.raidMinions) {
      if (m.hp <= 0) {
        m.state = 'ko';
        continue;
      }
      if (m.flashFrames > 0) m.flashFrames--;
      if (m.attackCd > 0) m.attackCd--;
      if (m.specialCd && m.specialCd > 0) m.specialCd--;
      m.stateFrame++;

      if (m.state === 'hitstun') {
        m.x = clamp(m.x + m.vx, STAGE_LEFT + 16, STAGE_RIGHT - 16);
        m.vx *= 0.82;
        if (m.stateFrame >= (m.isBoss ? 12 : 16)) {
          m.state = 'idle';
          m.stateFrame = 0;
        }
        continue;
      }

      // Find nearest living player/ally
      let target = players[0];
      let bestDist = Math.abs(target.x - m.x);
      for (const p of players) {
        const d = Math.abs(p.x - m.x);
        if (d < bestDist) {
          bestDist = d;
          target = p;
        }
      }
      m.facing = target.x >= m.x ? 1 : -1;

      // Special attacks for Jogo (fire blasts & meteors) and Hanami (wooden root spikes)
      if (m.kind === 'jogo' && (m.specialCd ?? 0) <= 0) {
        m.specialCd = 128;
        m.state = 'swing';
        m.stateFrame = 0;
        if (Math.random() < 0.56) {
          this.projectiles.push({
            id: this.nextId++,
            owner: 1,
            fighterId: 'rengoku',
            kind: 'jogoFireBlast',
            x: m.x + m.facing * 24,
            y: m.y - 32,
            originX: m.x,
            originY: m.y - 32,
            vx: m.facing * 9.0,
            vy: 0,
            w: 48,
            h: 40,
            damage: 66,
            chipDamage: 16,
            knockbackX: m.facing * 6.4,
            knockbackY: -2.4,
            hitstun: 20,
            life: 48,
            maxLife: 48,
            color: '#ea580c',
            brightColor: '#fef08a',
            hasHit: false,
            frame: 0,
          });
          sound.special();
        } else {
          // Maximum Meteor sky drop!
          this.projectiles.push({
            id: this.nextId++,
            owner: 1,
            fighterId: 'rengoku',
            kind: 'jogoMeteor',
            x: clamp(target.x, STAGE_LEFT + 30, STAGE_RIGHT - 30),
            y: GROUND_Y - 26,
            originX: target.x,
            originY: 20,
            vx: 0,
            vy: 0,
            w: 68,
            h: 64,
            damage: 88,
            chipDamage: 22,
            knockbackX: m.facing * 5.2,
            knockbackY: -4.8,
            hitstun: 28,
            delayFrames: 26,
            life: 46,
            maxLife: 46,
            color: '#b91c1c',
            brightColor: '#fde047',
            hasHit: false,
            frame: 0,
          });
          this.spawnImpactRing(target.x, GROUND_Y - 8, '#f97316', 44);
          sound.koGong();
        }
        continue;
      }

      if (m.kind === 'hanami' && (m.specialCd ?? 0) <= 0) {
        m.specialCd = 148;
        m.state = 'swing';
        m.stateFrame = 0;
        // Wooden root spikes trapping players from the ground!
        const tx = clamp(target.x, STAGE_LEFT + 28, STAGE_RIGHT - 28);
        this.projectiles.push({
          id: this.nextId++,
          owner: 1,
          fighterId: 'megumi',
          kind: 'hanamiRoots',
          x: tx,
          y: GROUND_Y - 28,
          originX: tx,
          originY: GROUND_Y,
          vx: 0,
          vy: 0,
          w: 72,
          h: 62,
          damage: 72,
          chipDamage: 16,
          knockbackX: m.facing * 2.2,
          knockbackY: -2.6,
          hitstun: 44,
          delayFrames: 16,
          life: 42,
          maxLife: 42,
          color: '#78350f',
          brightColor: '#4ade80',
          hasHit: false,
          frame: 0,
        });
        this.spawnImpactRing(tx, GROUND_Y - 8, '#4ade80', 46);
        sound.hit('heavy');
        continue;
      }

      // Special attacks for Asura Path (homing missiles) and Animal Path (giant charging rhinos & hounds)!
      if (m.kind === 'asura_path' && (m.specialCd ?? 0) <= 0) {
        m.specialCd = 122;
        m.state = 'swing';
        m.stateFrame = 0;
        for (let mi = 0; mi < 3; mi++) {
          this.projectiles.push({
            id: this.nextId++,
            owner: 1,
            fighterId: 'pain',
            kind: 'asuraMissile',
            x: m.x + m.facing * 24,
            y: m.y - 30 - (mi - 1) * 10,
            originX: m.x,
            originY: m.y - 30,
            vx: m.facing * (8.4 + mi * 0.5),
            vy: 0,
            w: 32,
            h: 16,
            damage: 52,
            chipDamage: 14,
            knockbackX: m.facing * 5.2,
            knockbackY: -2.0,
            hitstun: 18,
            delayFrames: mi * 8,
            life: 52,
            maxLife: 52,
            color: '#ef4444',
            brightColor: '#fde047',
            hasHit: false,
            frame: 0,
          });
        }
        sound.special();
        continue;
      }
      if (m.kind === 'animal_path' && (m.specialCd ?? 0) <= 0) {
        m.specialCd = 148;
        m.state = 'swing';
        m.stateFrame = 0;
        const summonRhino = Math.random() < 0.5;
        this.projectiles.push({
          id: this.nextId++,
          owner: 1,
          fighterId: 'pain',
          kind: summonRhino ? 'animalRhinoCharge' : 'multiHeadedDog',
          x: m.x + m.facing * 32,
          y: GROUND_Y - 22,
          originX: m.x,
          originY: GROUND_Y - 22,
          vx: m.facing * (summonRhino ? 7.6 : 9.8),
          vy: 0,
          w: summonRhino ? 78 : 64,
          h: summonRhino ? 48 : 42,
          damage: summonRhino ? 78 : 64,
          chipDamage: 18,
          knockbackX: m.facing * 8.4,
          knockbackY: -3.4,
          hitstun: 26,
          life: 62,
          maxLife: 62,
          color: summonRhino ? '#57534e' : '#6b21a8',
          brightColor: '#e9d5ff',
          hasHit: false,
          frame: 0,
        });
        sound.hit('heavy');
        continue;
      }

      const meleeRange = m.isBoss ? 58 : m.kind === 'mahito_minion' ? 40 : 52;
      const meleeDmg = m.isBoss ? 44 : m.kind === 'mahito_minion' ? 20 : 34;
      const moveSpd = m.kind === 'jogo' ? 1.85 : m.kind === 'hanami' ? 1.35 : m.kind === 'mahito_minion' ? 2.2 : 1.45;

      if (m.state === 'windup') {
        if (m.stateFrame >= (m.kind === 'mahito_minion' ? 14 : 20)) {
          m.state = 'swing';
          m.stateFrame = 0;
          if (Math.abs(target.x - m.x) < meleeRange && Math.abs(target.y - m.y) < 42 && target.invulnFrames <= 0) {
            const dmg = target.state === 'block' ? Math.round(meleeDmg * 0.3) : meleeDmg;
            target.hp = Math.max(0, target.hp - dmg);
            target.flashFrames = 8;
            target.invulnFrames = Math.max(target.invulnFrames, 16);
            target.vx = m.facing * 4.2;
            const popCol = m.kind === 'jogo' ? '#fb923c' : m.kind === 'hanami' ? '#4ade80' : m.kind === 'mahito_minion' ? '#e879f9' : '#38bdf8';
            this.spawnDamagePopup(target.x, target.y - 44, `-${dmg}`, popCol, false);
            this.spawnSparks(target.x, target.y - 26, popCol, '#ffffff', 6);
            sound.hit('light');
            if (target.hp <= 0) target.state = 'ko';
          }
        }
      } else if (m.state === 'swing') {
        if (m.stateFrame >= 16) {
          m.state = 'idle';
          m.stateFrame = 0;
          m.attackCd = m.isBoss ? 58 : 68;
        }
      } else if (bestDist > (m.isBoss ? 48 : 36)) {
        m.state = 'walk';
        m.x = clamp(m.x + m.facing * moveSpd, STAGE_LEFT + 16, STAGE_RIGHT - 16);
      } else if (m.attackCd <= 0) {
        m.state = 'windup';
        m.stateFrame = 0;
      } else {
        m.state = 'idle';
      }
    }
  }

  private damageRaidMinion(m: RaidMinion, rawDmg: number, dir: 1 | -1, attacker: FighterRuntime) {
    if (m.hp <= 0 || m.state === 'ko') return;
    const dmg = Math.max(8, Math.round(rawDmg));
    m.hp = Math.max(0, m.hp - dmg);
    m.flashFrames = 8;
    m.vx = dir * (m.isBoss ? 2.4 : 4.2);
    m.state = m.hp <= 0 ? 'ko' : 'hitstun';
    m.stateFrame = 0;
    attacker.damageDealtMatch += dmg;
    attacker.awaken = Math.min(MAX_AWAKEN, attacker.awaken + 4);
    this.spawnDamagePopup(m.x, m.y - (m.isBoss ? 64 : 46), `-${dmg}`, '#facc15', false);
    this.spawnSparks(m.x, m.y - 26, m.kind === 'jogo' ? '#fb923c' : m.kind === 'hanami' ? '#4ade80' : '#bae6fd', '#ffffff', 8);
    sound.hit('light');
  }

  private tickRaidBossSpecials() {
    const boss = this.fighters[1];
    if (boss.hp <= 0 || boss.state === 'ko') return;
    if (this.isMinionsOnlyPhase()) return;
    this.raidBossSpecialTimer--;
    if (this.raidBossSpecialTimer > 0) return;
    const target = this.pickRaidBossTarget();

    if (this.raidId === 'destruction_of_konoha') {
      if (this.raidPhase === 2) {
        // Deva Path Pain: Almighty Push & Universal Pull + black chakra rod stabs!
        this.raidBossSpecialTimer = 132;
        if (Math.random() < 0.52) {
          this.projectiles.push({
            id: this.nextId++,
            owner: 1,
            fighterId: 'pain',
            kind: 'almightyPush',
            x: boss.x,
            y: boss.y - 30,
            originX: boss.x,
            originY: boss.y - 30,
            vx: 0,
            vy: 0,
            w: 220,
            h: 150,
            damage: 92,
            chipDamage: 24,
            knockbackX: boss.facing * 13.0,
            knockbackY: -4.6,
            hitstun: 32,
            guardBreak: true,
            life: 24,
            maxLife: 24,
            color: '#a855f7',
            brightColor: '#f3e8ff',
            hasHit: false,
            frame: 0,
          });
          sound.hit('heavy');
        } else {
          target.x = clamp(boss.x + boss.facing * 42, STAGE_LEFT + 18, STAGE_RIGHT - 18);
          target.y = GROUND_Y;
          this.projectiles.push({
            id: this.nextId++,
            owner: 1,
            fighterId: 'pain',
            kind: 'chakraRodCombo',
            x: target.x,
            y: target.y - 30,
            originX: boss.x,
            originY: boss.y - 30,
            vx: 0,
            vy: 0,
            w: 76,
            h: 64,
            damage: 88,
            chipDamage: 22,
            knockbackX: boss.facing * 6.5,
            knockbackY: -2.0,
            hitstun: 34,
            life: 26,
            maxLife: 26,
            color: '#09090b',
            brightColor: '#c084fc',
            hasHit: false,
            frame: 0,
          });
          sound.special();
        }
      } else {
        // Phase 3: Emaciated Nagato — Full Six Paths (Soul Rip, Asura Laser Cannon & Chibaku Tensei)!
        this.raidBossSpecialTimer = 142;
        const roll = Math.random();
        if (roll < 0.36) {
          this.projectiles.push({
            id: this.nextId++,
            owner: 1,
            fighterId: 'pain',
            kind: 'asuraLaserCannon',
            x: boss.x + boss.facing * 175,
            y: boss.y - 34,
            originX: boss.x + boss.facing * 24,
            originY: boss.y - 34,
            vx: boss.facing * 3.0,
            vy: 0,
            w: 360,
            h: 48,
            damage: 118,
            chipDamage: 28,
            knockbackX: boss.facing * 10.6,
            knockbackY: -3.2,
            hitstun: 34,
            guardBreak: true,
            life: 36,
            maxLife: 36,
            color: '#9333ea',
            brightColor: '#ffffff',
            hasHit: false,
            multiHit: true,
            frame: 0,
          });
          sound.special();
        } else if (roll < 0.7) {
          this.projectiles.push({
            id: this.nextId++,
            owner: 1,
            fighterId: 'pain',
            kind: 'chibakuTensei',
            x: clamp(target.x, STAGE_LEFT + 44, STAGE_RIGHT - 44),
            y: GROUND_Y - 110,
            originX: target.x,
            originY: GROUND_Y - 110,
            vx: 0,
            vy: 1.4,
            w: 160,
            h: 185,
            damage: 116,
            chipDamage: 26,
            knockbackX: 0,
            knockbackY: -5.8,
            hitstun: 42,
            guardBreak: true,
            life: 58,
            maxLife: 58,
            color: '#09090b',
            brightColor: '#c084fc',
            hasHit: false,
            pullTarget: true,
            frame: 0,
          });
          sound.domainShatter();
        } else {
          this.projectiles.push({
            id: this.nextId++,
            owner: 1,
            fighterId: 'pain',
            kind: 'humanSoulRip',
            x: target.x,
            y: target.y - 32,
            originX: boss.x,
            originY: boss.y - 32,
            vx: 0,
            vy: 0,
            w: 72,
            h: 72,
            damage: 98,
            chipDamage: 24,
            knockbackX: boss.facing * 5.2,
            knockbackY: -2.0,
            hitstun: 36,
            guardBreak: true,
            life: 24,
            maxLife: 24,
            color: '#a855f7',
            brightColor: '#67e8f9',
            hasHit: false,
            frame: 0,
          });
          sound.hit('heavy');
        }
      }
      return;
    }

    if (this.raidId === 'final_valley') {
      if (this.raidPhase === 1) {
        // Ten-Tails Madara: Truth-Seeking Orbs & Juubi Lightning Beam!
        this.raidBossSpecialTimer = 138;
        this.projectiles.push({
          id: this.nextId++,
          owner: 1,
          fighterId: 'madara',
          kind: 'juubiLightningBeam',
          x: boss.x + boss.facing * 175,
          y: boss.y - 34,
          originX: boss.x + boss.facing * 24,
          originY: boss.y - 34,
          vx: boss.facing * 2.5,
          vy: 0,
          w: 340,
          h: 44,
          damage: 98,
          chipDamage: 24,
          knockbackX: boss.facing * 10.2,
          knockbackY: -3.0,
          hitstun: 30,
          life: 32,
          maxLife: 32,
          color: '#a855f7',
          brightColor: '#f8fafc',
          hasHit: false,
          multiHit: true,
          frame: 0,
        });
        sound.special();
      } else {
        // Susanoo-Cloaked Kurama: giant purple sword slashes & Tailed Beast Bombs!
        this.raidBossSpecialTimer = 134;
        if (Math.random() < 0.56) {
          this.projectiles.push({
            id: this.nextId++,
            owner: 1,
            fighterId: 'madara',
            kind: 'susanooPurpleSlash',
            x: boss.x + boss.facing * 36,
            y: boss.y - 36,
            originX: boss.x,
            originY: boss.y - 36,
            vx: boss.facing * 10.4,
            vy: 0,
            w: 72,
            h: 82,
            damage: 102,
            chipDamage: 26,
            knockbackX: boss.facing * 9.5,
            knockbackY: -3.4,
            hitstun: 28,
            life: 48,
            maxLife: 48,
            color: '#7e22ce',
            brightColor: '#e9d5ff',
            hasHit: false,
            frame: 0,
          });
        } else {
          this.projectiles.push({
            id: this.nextId++,
            owner: 1,
            fighterId: 'naruto',
            kind: 'miniBijuuBomb',
            x: boss.x + boss.facing * 36,
            y: boss.y - 32,
            originX: boss.x,
            originY: boss.y - 32,
            vx: boss.facing * 10.2,
            vy: 0,
            w: 58,
            h: 58,
            damage: 112,
            chipDamage: 28,
            knockbackX: boss.facing * 11.2,
            knockbackY: -4.2,
            hitstun: 32,
            life: 52,
            maxLife: 52,
            color: '#09090b',
            brightColor: '#a855f7',
            hasHit: false,
            frame: 0,
          });
        }
        sound.hit('heavy');
      }
      return;
    }

    if (this.raidId === 'rabbit_goddess') {
      if (this.raidPhase === 1) {
        // Black Zetsu periodically summons White Zetsu ambushers!
        this.raidBossSpecialTimer = 175;
        const alive = this.raidMinions.filter((m) => m.hp > 0).length;
        if (alive < 5) {
          this.raidMinions.push({
            id: this.nextId++,
            kind: 'white_zetsu',
            name: 'WHITE ZETSU',
            x: clamp(target.x + (Math.random() < 0.5 ? -56 : 56), STAGE_LEFT + 20, STAGE_RIGHT - 20),
            y: GROUND_Y,
            vx: 0,
            facing: -1,
            hp: 260,
            maxHp: 260,
            state: 'idle',
            stateFrame: 0,
            flashFrames: 0,
            attackCd: 36,
          });
          this.spawnImpactRing(target.x, GROUND_Y - 6, '#e2e8f0', 48);
        }
        sound.special();
      } else if (this.raidPhase === 2) {
        // Kaguya Otsutsuki swaps between Ice World & Lava World while shooting Ash Bones!
        this.raidBossSpecialTimer = 132;
        if (Math.random() < 0.42) {
          this.dimensionMode = this.dimensionMode === 'ice' ? 'lava' : 'ice';
          this.dimensionTimer = 260;
          this.setCallout(
            this.dimensionMode === 'ice' ? 'ICE DIMENSION' : 'LAVA DIMENSION',
            'AMENOMINAKA SHIFT',
            this.dimensionMode === 'ice' ? 'gold' : 'crimson',
            44
          );
          sound.koGong();
        }
        for (let bi = 0; bi < 3; bi++) {
          this.projectiles.push({
            id: this.nextId++,
            owner: 1,
            fighterId: 'kaguya',
            kind: 'ashBone',
            x: boss.x + boss.facing * (24 + bi * 10),
            y: boss.y - 30 - (bi - 1) * 10,
            originX: boss.x,
            originY: boss.y - 30,
            vx: boss.facing * 10.6,
            vy: 0,
            w: 30,
            h: 10,
            damage: 56,
            chipDamage: 16,
            knockbackX: boss.facing * 4.5,
            knockbackY: -1.4,
            hitstun: 20,
            guardBreak: true,
            delayFrames: bi * 6,
            life: 52,
            maxLife: 52,
            color: '#64748b',
            brightColor: '#e2e8f0',
            hasHit: false,
            frame: 0,
          });
        }
        sound.special();
      } else {
        // Phase 3: Giant Unstable Rabbit Tailed Beast fires massive expanding Truth-Seeking Orbs!
        this.raidBossSpecialTimer = 152;
        this.projectiles.push({
          id: this.nextId++,
          owner: 1,
          fighterId: 'kaguya',
          kind: 'expansiveTso',
          x: boss.x + boss.facing * 44,
          y: Math.max(96, boss.y - 48),
          originX: boss.x,
          originY: boss.y - 48,
          vx: boss.facing * 4.4,
          vy: 0,
          w: 96,
          h: 96,
          damage: 138,
          chipDamage: 32,
          knockbackX: boss.facing * 10.8,
          knockbackY: -4.2,
          hitstun: 34,
          guardBreak: true,
          life: 62,
          maxLife: 62,
          color: '#09090b',
          brightColor: '#ef4444',
          hasHit: false,
          frame: 0,
        });
        this.triggerShake(9, 20);
        sound.domainShatter();
      }
      return;
    }

    if (this.raidId === 'shibuya_incident') {
      if (this.raidPhase === 2) {
        // Phase 2: Mahito — Blade-Arm Flurry, Body Repel, Idle Transfiguration minions, and Self-Embodiment of Perfection!
        this.raidBossSpecialTimer = 148;
        const aliveMinions = this.raidMinions.filter((m) => m.hp > 0).length;
        const roll = Math.random();
        if (boss.hp < boss.maxHpCurrent * 0.65 && !this.activeDomain && boss.cdDomain <= 0 && roll < 0.34) {
          this.castDomain(boss, target);
          this.raidBossSpecialTimer = 210;
        } else if (roll < 0.54 && aliveMinions < 4) {
          this.castSummon(boss, target);
        } else if (roll < 0.78) {
          this.fireSkill2(boss, target);
        } else {
          boss.facing = target.x >= boss.x ? 1 : -1;
          boss.state = 'heavy';
          boss.stateFrame = 0;
          boss.attackHasHit = false;
          this.fireSkill1(boss, target);
        }
      } else {
        // Phase 3: Kenjaku (Pseudo-Geto) — gravity slam shockwaves & cursed spirit swarms!
        this.raidBossSpecialTimer = 142;
        if (boss.hp < boss.maxHpCurrent * 0.5 && boss.formLevel < 2) {
          boss.formLevel = 2;
          this.spawnImpactRing(boss.x, boss.y - 36, '#ef4444', 78);
          this.setCallout('KENJAKU UNLEASHED', 'WOMB PROFUSION', 'crimson', 56);
          sound.koGong();
        }
        if (Math.random() < 0.52) {
          const tx = clamp(target.x, STAGE_LEFT + 32, STAGE_RIGHT - 32);
          this.projectiles.push({
            id: this.nextId++,
            owner: 1,
            fighterId: 'kenjaku',
            kind: 'gravityCrush',
            x: tx,
            y: GROUND_Y - 18,
            originX: tx,
            originY: GROUND_Y,
            vx: 0,
            vy: 0,
            w: 128,
            h: 64,
            damage: 94,
            chipDamage: 24,
            knockbackX: boss.facing * 2.5,
            knockbackY: 8.0,
            hitstun: 36,
            delayFrames: 18,
            life: 36,
            maxLife: 36,
            color: '#7e22ce',
            brightColor: '#e9d5ff',
            hasHit: false,
            frame: 0,
          });
          this.spawnImpactRing(tx, GROUND_Y - 8, '#a855f7', 58);
          sound.hit('heavy');
        } else {
          this.projectiles.push({
            id: this.nextId++,
            owner: 1,
            fighterId: 'kenjaku',
            kind: 'cursedSwarm',
            x: boss.x + boss.facing * 30,
            y: GROUND_Y - 22,
            originX: boss.x,
            originY: GROUND_Y - 22,
            vx: boss.facing * 8.6,
            vy: 0,
            w: 68,
            h: 44,
            damage: 86,
            chipDamage: 20,
            knockbackX: boss.facing * 7.5,
            knockbackY: -3.2,
            hitstun: 24,
            life: 52,
            maxLife: 52,
            color: '#3b0764',
            brightColor: '#c084fc',
            hasHit: false,
            frame: 0,
          });
          sound.special();
        }
      }
      return;
    }

    if (this.raidId === 'arising_igris') {
      // Phase 2: Blood-Red Commander Igris fast dash slashes & crimson crescent waves!
      this.raidBossSpecialTimer = 148;
      const roll = Math.random();
      if (roll < 0.55) {
        this.projectiles.push({
          id: this.nextId++,
          owner: 1,
          fighterId: 'jinwoo',
          kind: 'igrisCrimsonSlash',
          x: boss.x + boss.facing * 32,
          y: boss.y - 34,
          originX: boss.x,
          originY: boss.y - 34,
          vx: boss.facing * 10.8,
          vy: 0,
          w: 48,
          h: 54,
          damage: 86,
          chipDamage: 22,
          knockbackX: boss.facing * 7.2,
          knockbackY: -2.8,
          hitstun: 22,
          life: 42,
          maxLife: 42,
          color: '#dc2626',
          brightColor: '#fecaca',
          hasHit: false,
          frame: 0,
        });
        sound.special();
      } else {
        // Blazing dash slash behind target!
        boss.x = clamp(target.x - (target.x >= boss.x ? 1 : -1) * 34, STAGE_LEFT + 20, STAGE_RIGHT - 20);
        boss.facing = target.x >= boss.x ? 1 : -1;
        this.spawnImpactRing(boss.x, boss.y - 32, '#ef4444', 48);
        this.spawnSparks(boss.x, boss.y - 32, '#fca5a5', '#7f1d1d', 16);
        boss.state = 'heavy';
        boss.stateFrame = 0;
        boss.attackHasHit = false;
        sound.dash();
      }
      return;
    }

    if (this.raidId === 'taming_kurama') {
      if (this.raidPhase === 1) {
        // Dark Naruto fires shadow rasenshuriken!
        this.raidBossSpecialTimer = 185;
        this.projectiles.push({
          id: this.nextId++,
          owner: 1,
          fighterId: 'naruto',
          kind: 'shuriken',
          x: boss.x + boss.facing * 26,
          y: boss.y - 30,
          originX: boss.x,
          originY: boss.y - 30,
          vx: boss.facing * 9.2,
          vy: 0,
          w: 38,
          h: 34,
          damage: 64,
          chipDamage: 16,
          knockbackX: boss.facing * 5.8,
          knockbackY: -2.8,
          hitstun: 20,
          life: 48,
          maxLife: 48,
          color: '#581c87',
          brightColor: '#ef4444',
          hasHit: false,
          frame: 0,
        });
        sound.special();
      } else {
        // Kurama Phase 2: Tailed Beast Bomb & fiery claw wave!
        this.raidBossSpecialTimer = 152;
        if (Math.random() < 0.62) {
          this.projectiles.push({
            id: this.nextId++,
            owner: 1,
            fighterId: 'naruto',
            kind: 'miniBijuuBomb',
            x: boss.x + boss.facing * 36,
            y: boss.y - 34,
            originX: boss.x,
            originY: boss.y - 34,
            vx: boss.facing * 9.8,
            vy: 0,
            w: 50,
            h: 50,
            damage: 102,
            chipDamage: 28,
            knockbackX: boss.facing * 8.0,
            knockbackY: -4.0,
            hitstun: 26,
            life: 46,
            maxLife: 46,
            color: '#09090b',
            brightColor: '#c084fc',
            hasHit: false,
            frame: 0,
          });
          sound.koGong();
        } else {
          this.projectiles.push({
            id: this.nextId++,
            owner: 1,
            fighterId: 'naruto',
            kind: 'chakraClawRush',
            x: boss.x + boss.facing * 36,
            y: boss.y - 28,
            originX: boss.x,
            originY: boss.y - 28,
            vx: boss.facing * 10.2,
            vy: 0,
            w: 62,
            h: 44,
            damage: 78,
            chipDamage: 20,
            knockbackX: boss.facing * 6.5,
            knockbackY: -3.2,
            hitstun: 22,
            life: 26,
            maxLife: 26,
            color: '#f97316',
            brightColor: '#fde047',
            hasHit: false,
            frame: 0,
          });
          sound.special();
        }
      }
      return;
    }

    // Default: Taming Mahoraga
    if (this.raidPhase === 1) {
      this.raidBossSpecialTimer = 210;
      boss.awaken = Math.min(MAX_AWAKEN, boss.awaken + 25);
      this.projectiles.push({
        id: this.nextId++,
        owner: 1,
        fighterId: 'megumi',
        kind: 'shadowPool',
        x: target.x,
        y: GROUND_Y - 12,
        originX: boss.x,
        originY: GROUND_Y,
        vx: 0,
        vy: 0,
        w: 68,
        h: 40,
        damage: 58,
        chipDamage: 14,
        knockbackX: boss.facing * 4,
        knockbackY: -3.5,
        hitstun: 20,
        life: 44,
        maxLife: 44,
        color: '#0284c7',
        brightColor: '#bae6fd',
        hasHit: false,
        frame: 0,
      });
    } else {
      this.raidBossSpecialTimer = 170;
      boss.adaptBuffFrames = Math.max(boss.adaptBuffFrames, 120);
      const roll = Math.random();
      if (roll < 0.5) {
        this.projectiles.push({
          id: this.nextId++,
          owner: 1,
          fighterId: 'mahoraga',
          kind: 'dharmaSlash',
          x: boss.x + boss.facing * 32,
          y: boss.y - 34,
          originX: boss.x,
          originY: boss.y - 34,
          vx: boss.facing * 9.6,
          vy: 0,
          w: 48,
          h: 56,
          damage: 86,
          chipDamage: 22,
          knockbackX: boss.facing * 6.8,
          knockbackY: -2.8,
          hitstun: 22,
          life: 42,
          maxLife: 42,
          color: '#f8fafc',
          brightColor: '#fde047',
          hasHit: false,
          frame: 0,
        });
      } else {
        this.projectiles.push({
          id: this.nextId++,
          owner: 1,
          fighterId: 'mahoraga',
          kind: 'wheelJudgment',
          x: target.x,
          y: GROUND_Y - 40,
          originX: target.x,
          originY: GROUND_Y - 120,
          vx: 0,
          vy: 0,
          w: 62,
          h: 92,
          damage: 98,
          chipDamage: 26,
          knockbackX: boss.facing * 7.0,
          knockbackY: -4.2,
          hitstun: 24,
          life: 24,
          maxLife: 24,
          color: '#f8fafc',
          brightColor: '#fde047',
          hasHit: false,
          frame: 0,
        });
      }
      this.spawnImpactRing(boss.x, boss.y - 42, '#fde047', 46);
    }
  }

  private triggerRaidPhase2() {
    this.raidPhase = 2;
    this.raidBossSpecialTimer = 140;
    this.raidMinions = [];
    this.projectiles = [];
    this.activeSequence = null;
    this.activeDomain = null;
    const boss = this.fighters[1];
    const partySize = 1 + this.raidAllies.length;

    // Slight rally heal for living players entering Phase 2!
    const healPlayer = (f: FighterRuntime) => {
      if (f.hp > 0) {
        const rally = Math.round(f.maxHpCurrent * 0.2);
        f.hp = Math.min(f.maxHpCurrent, f.hp + rally);
        f.displayHp = Math.max(f.displayHp, f.hp);
        this.spawnDamagePopup(f.x, f.y - 52, `+${rally}`, '#4ade80', false);
      }
    };
    healPlayer(this.fighters[0]);
    for (const a of this.raidAllies) healPlayer(a.fighter);

    if (this.raidId === 'arising_igris') {
      boss.config = getFighterConfig('jinwoo');
      boss.baseConfig = boss.config;
      boss.visualVariant = 'crimson_igris';
      boss.x = 340;
      boss.y = GROUND_Y;
      boss.facing = -1;
      boss.formLevel = 1;
      boss.maxHpCurrent = 3200 + (partySize - 1) * 1300;
      boss.hp = boss.maxHpCurrent;
      boss.displayHp = boss.maxHpCurrent;
      boss.state = 'transform';
      boss.stateFrame = 0;
      boss.invulnFrames = 65;
      this.triggerCutIn(boss, 'COMMANDER IGRIS', 'RAID PHASE 2 · BLOOD-RED KNIGHT', '#ef4444', () => {
        this.screenFlashAlpha = 0.72;
        this.screenFlashColor = '#fecaca';
        this.spawnImpactRing(boss.x, boss.y - 38, '#ef4444', 86);
        this.spawnSparks(boss.x, boss.y - 38, '#fca5a5', '#7f1d1d', 32);
        this.triggerShake(9, 26);
        this.setCallout('PHASE 2 · IGRIS', 'DEFEAT THE BLOOD-RED COMMANDER', 'gold', 88);
        sound.koGong();
        this.pushHud(true);
      });
      return;
    }

    if (this.raidId === 'taming_kurama') {
      boss.config = getFighterConfig('naruto');
      boss.baseConfig = boss.config;
      boss.visualVariant = 'kurama_boss';
      boss.formLevel = 2;
      boss.maxHpCurrent = 3500 + (partySize - 1) * 1450;
      boss.hp = boss.maxHpCurrent;
      boss.displayHp = boss.maxHpCurrent;
      boss.state = 'transform';
      boss.stateFrame = 0;
      boss.invulnFrames = 65;
      this.triggerCutIn(boss, 'KURAMA UNLEASHED', 'RAID PHASE 2 · THE NINE-TAILS', '#f97316', () => {
        this.screenFlashAlpha = 0.75;
        this.screenFlashColor = '#fed7aa';
        this.spawnImpactRing(boss.x, boss.y - 38, '#f97316', 92);
        this.spawnSparks(boss.x, boss.y - 38, '#fde047', '#dc2626', 34);
        this.triggerShake(11, 28);
        this.setCallout('PHASE 2 · KURAMA', 'TAME THE NINE-TAILS', 'gold', 88);
        sound.koGong();
        this.pushHud(true);
      });
      return;
    }

    if (this.raidId === 'shibuya_incident') {
      // Phase 2: Mahito + 2 starter transfigured human minions!
      boss.config = getFighterConfig('yuji');
      boss.baseConfig = boss.config;
      boss.visualVariant = 'mahito_boss';
      boss.x = 342;
      boss.y = GROUND_Y;
      boss.facing = -1;
      boss.formLevel = 1;
      boss.maxHpCurrent = 3000 + (partySize - 1) * 1250;
      boss.hp = boss.maxHpCurrent;
      boss.displayHp = boss.maxHpCurrent;
      boss.state = 'transform';
      boss.stateFrame = 0;
      boss.invulnFrames = 65;
      boss.stunFrames = 0;
      boss.domainStunnedFrames = 0;
      boss.groundStunFrames = 0;
      boss.cdDomain = 180;
      this.raidMinions = [0, 1].map((i) => ({
        id: this.nextId++,
        kind: 'mahito_minion',
        name: 'TRANSFIGURED',
        x: 290 + i * 90,
        y: GROUND_Y,
        vx: 0,
        facing: -1,
        hp: 260,
        maxHp: 260,
        state: 'idle',
        stateFrame: i * 10,
        flashFrames: 0,
        attackCd: 42 + i * 24,
      }));
      this.triggerCutIn(boss, 'MAHITO · IDLE TRANSFIGURATION', 'PHASE 2 · BLADE-ARM DASHES & MINIONS', '#c084fc', () => {
        this.screenFlashAlpha = 0.72;
        this.screenFlashColor = '#f5d0fe';
        this.spawnImpactRing(boss.x, boss.y - 38, '#c084fc', 86);
        this.spawnSparks(boss.x, boss.y - 38, '#f5d0fe', '#4c1d95', 32);
        this.triggerShake(9, 26);
        this.setCallout('PHASE 2 · MAHITO', 'DEFEAT MAHITO TO FACE KENJAKU', 'gold', 88);
        sound.koGong();
        this.pushHud(true);
      });
      return;
    }

    if (this.raidId === 'final_valley') {
      boss.config = getFighterConfig('madara');
      boss.baseConfig = boss.config;
      boss.visualVariant = 'susanoo_kurama';
      boss.x = 344;
      boss.y = GROUND_Y;
      boss.facing = -1;
      boss.formLevel = 2;
      boss.maxHpCurrent = 3800 + (partySize - 1) * 1600;
      boss.hp = boss.maxHpCurrent;
      boss.displayHp = boss.maxHpCurrent;
      boss.state = 'transform';
      boss.stateFrame = 0;
      boss.invulnFrames = 68;
      this.triggerCutIn(boss, 'SUSANOO-CLOAKED KURAMA', 'FINAL PHASE 2 · THE FINAL VALLEY', '#a855f7', () => {
        this.screenFlashAlpha = 0.78;
        this.screenFlashColor = '#e9d5ff';
        this.spawnImpactRing(boss.x, boss.y - 38, '#7e22ce', 98);
        this.spawnSparks(boss.x, boss.y - 38, '#f5d0fe', '#4c1d95', 34);
        this.triggerShake(11, 28);
        this.setCallout('PHASE 2 · SUSANOO KURAMA', 'CLAIM THE SIX PATHS SEAL TOKEN', 'gold', 90);
        sound.koGong();
        this.pushHud(true);
      });
      return;
    }

    if (this.raidId === 'rabbit_goddess') {
      boss.config = getFighterConfig('kaguya');
      boss.baseConfig = boss.config;
      boss.visualVariant = 'kaguya_boss';
      boss.x = 344;
      boss.y = GROUND_Y;
      boss.facing = -1;
      boss.formLevel = 1;
      boss.maxHpCurrent = 3400 + (partySize - 1) * 1400;
      boss.hp = boss.maxHpCurrent;
      boss.displayHp = boss.maxHpCurrent;
      boss.state = 'transform';
      boss.stateFrame = 0;
      boss.invulnFrames = 68;
      this.dimensionMode = 'ice';
      this.dimensionTimer = 280;
      this.triggerCutIn(boss, 'KAGUYA OTSUTSUKI', 'PHASE 2 · AMENOMINAKA DIMENSIONS', '#f43f5e', () => {
        this.screenFlashAlpha = 0.76;
        this.screenFlashColor = '#fee2e2';
        this.spawnImpactRing(boss.x, boss.y - 38, '#ef4444', 94);
        this.triggerShake(10, 26);
        this.setCallout('PHASE 2 · KAGUYA', 'SURVIVE ICE & LAVA WORLDS', 'gold', 90);
        sound.koGong();
        this.pushHud(true);
      });
      return;
    }

    if (this.raidId === 'destruction_of_konoha') {
      boss.config = getFighterConfig('pain');
      boss.baseConfig = boss.config;
      boss.visualVariant = 'pain_deva';
      boss.x = 344;
      boss.y = GROUND_Y;
      boss.facing = -1;
      boss.formLevel = 1;
      boss.maxHpCurrent = 3500 + (partySize - 1) * 1450;
      boss.hp = boss.maxHpCurrent;
      boss.displayHp = boss.maxHpCurrent;
      boss.state = 'transform';
      boss.stateFrame = 0;
      boss.invulnFrames = 68;
      this.triggerCutIn(boss, 'DEVA PATH PAIN', 'PHASE 2 · ALMIGHTY PUSH', '#a855f7', () => {
        this.screenFlashAlpha = 0.78;
        this.screenFlashColor = '#e9d5ff';
        this.spawnImpactRing(boss.x, boss.y - 38, '#9333ea', 98);
        this.triggerShake(11, 28);
        this.setCallout('PHASE 2 · DEVA PATH', 'KNOW PAIN!', 'gold', 90);
        sound.koGong();
        this.pushHud(true);
      });
      return;
    }

    // Default: Taming Mahoraga
    boss.config = MAHORAGA_CONFIG;
    boss.baseConfig = MAHORAGA_CONFIG;
    boss.visualVariant = undefined;
    boss.formLevel = 1;
    boss.maxHpCurrent = 3400 + (partySize - 1) * 1400;
    boss.hp = boss.maxHpCurrent;
    boss.displayHp = boss.maxHpCurrent;
    boss.adaptBuffFrames = 180;
    boss.state = 'transform';
    boss.stateFrame = 0;
    boss.invulnFrames = 65;
    boss.stunFrames = 0;
    boss.domainStunnedFrames = 0;
    boss.groundStunFrames = 0;

    this.triggerCutIn(boss, 'MAHORAGA AWAKENS', 'RAID PHASE 2 · WITH THIS TREASURE...', '#fde047', () => {
      this.screenFlashAlpha = 0.72;
      this.screenFlashColor = '#fef9c3';
      this.spawnImpactRing(boss.x, boss.y - 38, '#fde047', 86);
      this.spawnSparks(boss.x, boss.y - 38, '#fde047', '#ffffff', 32);
      this.triggerShake(9, 26);
      this.setCallout('PHASE 2 · MAHORAGA', 'DEFEAT THE DIVINE GENERAL', 'gold', 88);
      sound.koGong();
      this.pushHud(true);
    });
  }

  private triggerRaidPhase3() {
    this.raidPhase = 3;
    this.raidBossSpecialTimer = 135;
    this.raidMinions = [];
    this.projectiles = [];
    this.activeSequence = null;
    this.activeDomain = null;
    const boss = this.fighters[1];
    const partySize = 1 + this.raidAllies.length;

    const healPlayer = (f: FighterRuntime) => {
      if (f.hp > 0) {
        const rally = Math.round(f.maxHpCurrent * 0.25);
        f.hp = Math.min(f.maxHpCurrent, f.hp + rally);
        f.displayHp = Math.max(f.displayHp, f.hp);
        this.spawnDamagePopup(f.x, f.y - 52, `+${rally}`, '#4ade80', false);
      }
    };
    healPlayer(this.fighters[0]);
    for (const a of this.raidAllies) healPlayer(a.fighter);

    if (this.raidId === 'destruction_of_konoha') {
      boss.config = getFighterConfig('pain');
      boss.baseConfig = boss.config;
      boss.visualVariant = 'nagato_six_paths';
      boss.x = 348;
      boss.y = GROUND_Y;
      boss.facing = -1;
      boss.formLevel = 2;
      boss.maxHpCurrent = 4400 + (partySize - 1) * 1750;
      boss.hp = boss.maxHpCurrent;
      boss.displayHp = boss.maxHpCurrent;
      boss.state = 'transform';
      boss.stateFrame = 0;
      boss.invulnFrames = 75;
      boss.stunFrames = 0;
      boss.domainStunnedFrames = 0;
      boss.groundStunFrames = 0;
      this.triggerCutIn(boss, 'EMACIATED NAGATO', 'FINAL PHASE 3 · FULL SIX PATHS', '#c084fc', () => {
        this.screenFlashAlpha = 0.84;
        this.screenFlashColor = '#e9d5ff';
        this.spawnImpactRing(boss.x, boss.y - 38, '#6b21a8', 112);
        this.triggerShake(13, 32);
        this.setCallout('PHASE 3 · NAGATO', 'DEFEAT HIM TO UNLOCK PAIN!', 'gold', 92);
        sound.koGong();
        this.pushHud(true);
      });
      return;
    }

    if (this.raidId === 'rabbit_goddess') {
      boss.config = getFighterConfig('kaguya');
      boss.baseConfig = boss.config;
      boss.visualVariant = 'rabbit_beast';
      boss.x = 348;
      boss.y = GROUND_Y;
      boss.facing = -1;
      boss.formLevel = 2;
      boss.maxHpCurrent = 4200 + (partySize - 1) * 1700;
      boss.hp = boss.maxHpCurrent;
      boss.displayHp = boss.maxHpCurrent;
      boss.state = 'transform';
      boss.stateFrame = 0;
      boss.invulnFrames = 75;
      boss.stunFrames = 0;
      boss.domainStunnedFrames = 0;
      boss.groundStunFrames = 0;
      this.dimensionMode = 'tsukuyomi';
      this.dimensionTimer = 320;
      this.triggerCutIn(boss, 'RABBIT TAILED BEAST', 'FINAL PHASE 3 · EXPANSIVE TRUTH-SEEKING ORB', '#dc2626', () => {
        this.screenFlashAlpha = 0.82;
        this.screenFlashColor = '#fecaca';
        this.spawnImpactRing(boss.x, boss.y - 38, '#991b1b', 108);
        this.triggerShake(13, 32);
        this.setCallout('PHASE 3 · RABBIT BEAST', 'DEFEAT HER TO UNLOCK KAGUYA!', 'gold', 92);
        sound.koGong();
        this.pushHud(true);
      });
      return;
    }

    boss.config = getFighterConfig('kenjaku');
    boss.baseConfig = boss.config;
    boss.visualVariant = undefined;
    boss.x = 344;
    boss.y = GROUND_Y;
    boss.facing = -1;
    boss.formLevel = 1;
    boss.maxHpCurrent = 3600 + (partySize - 1) * 1500;
    boss.hp = boss.maxHpCurrent;
    boss.displayHp = boss.maxHpCurrent;
    boss.state = 'transform';
    boss.stateFrame = 0;
    boss.invulnFrames = 70;
    boss.stunFrames = 0;
    boss.domainStunnedFrames = 0;
    boss.groundStunFrames = 0;

    this.triggerCutIn(boss, 'KENJAKU · PSEUDO-GETO', 'FINAL PHASE 3 · THE SHIBUYA INCIDENT', '#a855f7', () => {
      this.screenFlashAlpha = 0.78;
      this.screenFlashColor = '#e9d5ff';
      this.spawnImpactRing(boss.x, boss.y - 38, '#a855f7', 96);
      this.spawnImpactRing(boss.x, boss.y - 38, '#991b1b', 64);
      this.spawnSparks(boss.x, boss.y - 38, '#e9d5ff', '#991b1b', 36);
      this.triggerShake(11, 30);
      this.setCallout('PHASE 3 · KENJAKU', 'DEFEAT KENJAKU TO UNLOCK HIM!', 'gold', 92);
      sound.koGong();
      this.pushHud(true);
    });
  }

  private applyPhysicsOnly(f: FighterRuntime) {
    f.x += f.vx;
    f.vy += GRAVITY;
    f.y += f.vy;

    if (f.y >= GROUND_Y) {
      const wasAirborne = f.vy > 3.5;
      f.y = GROUND_Y;
      f.vy = 0;
      f.jumpsLeft = 2;
      if (wasAirborne) this.spawnDustBurst(f.x, GROUND_Y, 0, 5);
      if (f.state === 'jump' || f.state === 'airAttack') {
        f.state = 'idle';
        f.stateFrame = 0;
      }
    }
    f.x = clamp(f.x, STAGE_LEFT, STAGE_RIGHT);
  }

  private resolvePushboxes() {
    const [a, b] = this.fighters;
    const minDist = (a.config.hurtboxW + b.config.hurtboxW) * 0.56;
    if (Math.abs(a.y - b.y) >= 42) return;
    const dx = b.x - a.x;
    const dist = Math.abs(dx);
    if (dist < minDist) {
      const push = (minDist - dist) * 0.5;
      const sign = dx === 0 ? 1 : Math.sign(dx);
      a.x = clamp(a.x - sign * push, STAGE_LEFT, STAGE_RIGHT);
      b.x = clamp(b.x + sign * push, STAGE_LEFT, STAGE_RIGHT);
    }
  }

  private getActiveHitbox(f: FighterRuntime): { x: number; y: number; w: number; h: number; data: AttackData } | null {
    if (
      f.state !== 'm1_1' &&
      f.state !== 'm1_2' &&
      f.state !== 'm1_3' &&
      f.state !== 'm1_4' &&
      f.state !== 'heavy' &&
      f.state !== 'airAttack' &&
      f.state !== 'skill1' &&
      f.state !== 'skill2'
    ) {
      return null;
    }
    const data = f.config.moves[f.state];
    if (f.stateFrame < data.startup || f.stateFrame >= data.startup + data.active) return null;
    const w = data.reachX;
    const x = f.facing === 1 ? f.x + 2 : f.x - 2 - w;
    const y = f.y + data.hitY - data.hitH * 0.5;
    return { x, y, w, h: data.hitH, data };
  }

  private resolveCombatCollisions() {
    const [a, b] = this.fighters;
    const hbA = !a.attackHasHit ? this.getActiveHitbox(a) : null;
    const hbB = !b.attackHasHit ? this.getActiveHitbox(b) : null;

    if (hbA && hbB && rectsOverlap(hbA.x, hbA.y, hbA.w, hbA.h, hbB.x, hbB.y, hbB.w, hbB.h)) {
      a.attackHasHit = true;
      b.attackHasHit = true;
      const midX = (a.x + b.x) * 0.5;
      const midY = Math.min(a.y, b.y) - 30;
      a.vx = -a.facing * 4.5;
      b.vx = -b.facing * 4.5;
      this.hitstopFrames = 9;
      this.triggerShake(5, 12);
      this.screenFlashAlpha = 0.45;
      this.screenFlashColor = '#fef08a';
      this.spawnSparks(midX, midY, '#fef08a', '#ffffff', 16);
      this.spawnImpactRing(midX, midY, '#fde047', 26);
      this.setCallout('CLASH!', undefined, 'gold', 30);
      sound.clash();
      return;
    }

    if (hbA) {
      let hitMinion = false;
      if (this.mode === 'RAID' && this.raidMinions.length > 0) {
        for (const m of this.raidMinions) {
          const mw = m.isBoss ? 22 : 16;
          const mh = m.isBoss ? 60 : 50;
          if (m.hp > 0 && rectsOverlap(hbA.x, hbA.y, hbA.w, hbA.h, m.x - mw, m.y - mh, mw * 2, mh)) {
            this.damageRaidMinion(m, hbA.data.damage * this.getDamageMult(a), a.facing, a);
            a.attackHasHit = true;
            hitMinion = true;
            break;
          }
        }
      }
      if (!hitMinion && !this.isMinionsOnlyPhase()) {
        this.tryHit(a, b, hbA);
      }
    }
    if (hbB && !this.isMinionsOnlyPhase()) {
      this.tryHit(b, a, hbB);
    }
  }

  private tryHit(
    attacker: FighterRuntime,
    defender: FighterRuntime,
    hb: { x: number; y: number; w: number; h: number; data: AttackData }
  ) {
    if (defender.invulnFrames > 0 || defender.state === 'knockdown' || defender.state === 'ko') return;
    const dw = defender.config.hurtboxW;
    const dh = defender.config.hurtboxH;
    const dx = defender.x - dw / 2;
    const dy = defender.y - dh;

    if (!rectsOverlap(hb.x, hb.y, hb.w, hb.h, dx, dy, dw, dh)) return;
    attacker.attackHasHit = true;

    const hitX = (Math.max(hb.x, dx) + Math.min(hb.x + hb.w, dx + dw)) * 0.5;
    const hitY = (Math.max(hb.y, dy) + Math.min(hb.y + hb.h, dy + dh)) * 0.5;
    this.applyHitResult(attacker, defender, hb.data, defender.state === 'block', hitX, hitY);
  }

  private applyHitResult(
    attacker: FighterRuntime,
    defender: FighterRuntime,
    data: AttackData,
    blocked: boolean,
    hitX: number,
    hitY: number
  ) {
    // COUNTER STANCE CHECK (UI Counter, Hakai, Bankai Parry, Enma Parry, Gunbai, Infinity, Manji, Apex!)
    if (defender.counterFrames > 0) {
      defender.counterFrames = 0;
      defender.invulnFrames = 22;
      const cDmg = Math.max(48, defender.counterDmg);
      const cColor = defender.counterColor;
      defender.afterimages.push({ x: defender.x, y: defender.y, facing: defender.facing, state: 'dash', stateFrame: 0, color: cColor, alpha: 0.9, formLevel: defender.formLevel });
      const behindDir: 1 | -1 = attacker.facing;
      defender.x = clamp(attacker.x - behindDir * 24, STAGE_LEFT, STAGE_RIGHT);
      defender.facing = behindDir;
      defender.state = 'heavy';
      defender.stateFrame = 0;
      attacker.hp = Math.max(0, attacker.hp - cDmg);
      attacker.groundStunFrames = Math.max(attacker.groundStunFrames, 50);
      attacker.stunFrames = 50;
      attacker.state = 'hitstun';
      attacker.flashFrames = 10;
      defender.damageDealtMatch += cDmg;
      defender.comboCount++;
      defender.comboDamage += cDmg;
      defender.comboTimer = 85;
      this.hitstopFrames = 11;
      this.screenFlashAlpha = 0.6;
      this.screenFlashColor = cColor;
      this.triggerShake(12, 22);
      this.spawnImpactRing(attacker.x, attacker.y - 28, cColor, 72);
      this.spawnSparks(attacker.x, attacker.y - 28, cColor, '#ffffff', 28);
      this.spawnDamagePopup(attacker.x, attacker.y - 50, `-${cDmg}!`, cColor, true);
      this.setCallout('COUNTER!', defender.counterTitle.toUpperCase(), 'gold', 44);
      this.setStatus(attacker, 'COUNTERED!', cColor, 50);
      sound.domainShatter();
      return;
    }

    const defPerk = this.getActivePerk(defender);
    const atkPerk = this.getActivePerk(attacker);

    // GOKU ULTRA INSTINCT: Automatic Dodge with silver afterimage teleport!
    if (defPerk === 'auto_dodge' && defender.dodgeCooldown <= 0 && !blocked) {
      defender.dodgeCooldown = 92;
      defender.invulnFrames = 14;
      defender.awaken = Math.min(MAX_AWAKEN, defender.awaken + 12);
      defender.afterimages.push({
        x: defender.x,
        y: defender.y,
        facing: defender.facing,
        state: defender.state,
        stateFrame: defender.stateFrame,
        color: '#e2e8f0',
        alpha: 0.78,
        formLevel: defender.formLevel,
      });
      defender.x = clamp(defender.x - attacker.facing * 26, STAGE_LEFT + 12, STAGE_RIGHT - 12);
      this.spawnSparks(hitX, hitY, '#e2e8f0', '#ffffff', 9);
      this.spawnDamagePopup(hitX, hitY - 12, 'DODGE', '#f8fafc', false);
      this.setStatus(defender, 'DODGED!', '#f8fafc', 38);
      sound.dash();
      return;
    }

    // GOJO INFINITY: Neutralizes attacks inside the Limitless hexagonal barrier!
    if (defPerk === 'infinity_shield' && defender.infinityShieldCooldown <= 0 && !blocked) {
      defender.infinityShieldCooldown = 108;
      defender.invulnFrames = 12;
      this.spawnImpactRing(defender.x, defender.y - 29, '#38bdf8', 32);
      this.spawnSparks(hitX, hitY, '#38bdf8', '#e9d5ff', 10);
      this.spawnDamagePopup(hitX, hitY - 12, 'BLOCK', '#7dd3fc', false);
      this.setStatus(defender, 'INFINITY!', '#38bdf8', 42);
      sound.block();
      return;
    }

    // Perfect Parry check!
    if (blocked && defender.perfectParryFrames > 0) {
      attacker.state = 'hitstun';
      attacker.stateFrame = 0;
      attacker.stunFrames = 26;
      attacker.vx = -attacker.facing * 4.2;
      defender.awaken = Math.min(MAX_AWAKEN, defender.awaken + 14);
      this.hitstopFrames = 10;
      this.spawnImpactRing(hitX, hitY, '#fde047', 28);
      this.spawnSparks(hitX, hitY, '#fde047', '#ffffff', 14);
      this.spawnDamagePopup(hitX, hitY - 14, 'PARRY!', '#fde047', true);
      this.setCallout('PARRY!', undefined, 'gold', 28);
      sound.clash();
      return;
    }

    if (blocked) {
      const guardDrain = data.isHeavy ? 34 : 15;
      defender.guardHp = Math.max(0, defender.guardHp - guardDrain);
      if (defender.guardHp <= 0) {
        // DRAMATIC GUARD BREAK!
        defender.guardBrokenFrames = 56;
        defender.state = 'hitstun';
        defender.stateFrame = 0;
        defender.stunFrames = 56;
        defender.vx = attacker.facing * 4.4;
        defender.hp = Math.max(1, defender.hp - Math.max(data.chipDamage, 18));
        this.hitstopFrames = 12;
        this.screenFlashAlpha = 0.36;
        this.screenFlashColor = '#fb7185';
        this.triggerShake(6, 16);
        this.spawnImpactRing(hitX, hitY, '#fb7185', 42);
        this.spawnSparks(hitX, hitY, '#fb7185', '#fef08a', 18);
        this.spawnDamagePopup(hitX, hitY - 18, 'GUARD BREAK!', '#fb7185', true);
        this.setStatus(defender, 'GUARD BROKEN!', '#fb7185', 56);
        this.setCallout('GUARD BREAK!', undefined, 'crimson', 34);
        sound.domainShatter();
        return;
      }
      defender.hp = Math.max(1, defender.hp - data.chipDamage);
      defender.vx = attacker.facing * Math.max(2.0, data.knockbackX * 0.6);
      attacker.awaken = Math.min(MAX_AWAKEN, attacker.awaken + data.awakenGain * 0.45);
      defender.awaken = Math.min(MAX_AWAKEN, defender.awaken + data.awakenGain * 0.55);
      this.hitstopFrames = Math.max(2, Math.floor(data.hitstop * 0.6));
      this.spawnSparks(hitX, hitY, '#38bdf8', '#e0f2fe', 7);
      this.spawnImpactRing(hitX, hitY, '#7dd3fc', 12);
      if (data.chipDamage > 0) {
        this.spawnDamagePopup(hitX, hitY - 10, `-${data.chipDamage}`, '#bae6fd', false);
      }
      sound.block();
      return;
    }

    const scale = Math.max(0.45, 1 - attacker.comboCount * 0.065);
    let dmg = Math.round(data.damage * scale * this.getDamageMult(attacker));

    // Form Damage Reduction perks (disabled when inside Unlimited Void / Tsukuyomi!)
    if (!this.isBuffsNullified(defender) && defender.adaptBuffFrames > 0) dmg = Math.round(dmg * 0.58);
    else if (defPerk === 'toon_armor') dmg = Math.round(dmg * 0.74);
    else if (defPerk === 'adapt_armor') dmg = Math.round(dmg * 0.78);

    // Naruto Baryon Mode: bonus true life drain + awaken shred!
    if (atkPerk === 'baryon_drain') {
      dmg += 14;
      defender.awaken = Math.max(0, defender.awaken - 5);
    }

    defender.hp = Math.max(0, defender.hp - dmg);
    attacker.damageDealtMatch += dmg;
    attacker.comboCount++;
    attacker.comboDamage += dmg;
    attacker.comboTimer = 48;
    attacker.maxComboMatch = Math.max(attacker.maxComboMatch, attacker.comboCount);
    defender.flashFrames = 4;

    // Sukuna Heian / Yuta Rika Max: Lifesteal (blocked inside Benevolent Shrine / Unlimited Void!)
    if (atkPerk === 'lifesteal' && !this.isHealingBlocked(attacker)) {
      const healAmt = Math.max(4, Math.round(dmg * 0.18));
      attacker.hp = Math.min(attacker.maxHpCurrent, attacker.hp + healAmt);
      this.spawnDamagePopup(attacker.x, attacker.y - 46, `+${healAmt}`, '#4ade80', false);
    }

    // Ichigo Mugetsu: M1 finisher & Heavy unleash bonus dark slash wave!
    if (atkPerk === 'mugetsu_wave' && data.isHeavy && this.projectiles.length < 10) {
      this.projectiles.push({
        id: this.nextId++,
        owner: attacker.slot,
        fighterId: attacker.config.id,
        kind: 'slashWave',
        x: attacker.x + attacker.facing * 26,
        y: attacker.y - 30,
        originX: attacker.x,
        originY: attacker.y,
        vx: attacker.facing * 8,
        vy: 0,
        w: 30,
        h: 18,
        damage: 28,
        chipDamage: 6,
        knockbackX: attacker.facing * 3.5,
        knockbackY: -1.0,
        hitstun: 14,
        life: 32,
        maxLife: 32,
        color: '#e11d48',
        brightColor: '#09090b',
        hasHit: false,
        frame: 0,
      });
    }

    attacker.awaken = Math.min(MAX_AWAKEN, attacker.awaken + data.awakenGain);
    defender.awaken = Math.min(MAX_AWAKEN, defender.awaken + data.awakenGain * 0.7);

    defender.vx = attacker.facing * data.knockbackX;
    if (data.knockbackY < 0 || defender.y < GROUND_Y) defender.vy = data.knockbackY || -2.2;

    if (data.isLauncher || (attacker.comboCount >= 8 && data.isHeavy)) {
      defender.state = defender.hp <= 0 ? 'ko' : 'knockdown';
      defender.stateFrame = 0;
      defender.vy = Math.min(defender.vy, -4.4);
    } else {
      defender.state = 'hitstun';
      defender.stateFrame = 0;
      defender.stunFrames = data.hitstun;
    }

    this.hitstopFrames = data.hitstop;
    this.triggerShake(data.isHeavy ? 5.2 : 2.4, data.isHeavy ? 10 : 5);
    const isBigHit = Boolean(data.isHeavy) || dmg >= 85;
    const popColor = dmg >= 100 ? '#f87171' : isBigHit ? '#fde047' : '#ffffff';
    this.spawnDamagePopup(hitX, hitY - 12, isBigHit ? `-${dmg}!` : `-${dmg}`, popColor, isBigHit);
    this.spawnSparks(hitX, hitY, attacker.config.palette.accent, '#ffffff', isBigHit ? 16 : 9);
    if (isBigHit) {
      this.spawnImpactRing(hitX, hitY, attacker.config.palette.accentBright, 26);
      this.spawnImpactRing(hitX, hitY, '#ffffff', 14);
      for (let s = 0; s < 3; s++) {
        this.particles.push({
          x: hitX,
          y: hitY,
          vx: 0,
          vy: 0,
          size: 28 + s * 6,
          color: s === 0 ? '#ffffff' : attacker.config.palette.accentBright,
          life: 9,
          maxLife: 9,
          gravity: 0,
          kind: 'slashLine',
          angle: -0.9 + s * 0.85 + (Math.random() - 0.5) * 0.3,
        });
      }
    }
    sound.hit(data.isHeavy ? 'heavy' : 'light');
  }

  private isBeamClashEligible(p: Projectile): boolean {
    return (
      p.kind === 'beam' ||
      p.kind === 'maximumUzumaki' ||
      p.kind === 'miniUzumaki' ||
      p.kind === 'miniBijuuBomb' ||
      p.kind === 'juubiLightningBeam' ||
      p.kind === 'asuraLaserCannon' ||
      p.kind === 'expansiveTso' ||
      p.kind === 'getsuga' ||
      p.kind === 'slashWave' ||
      p.kind === 'kiVolley' ||
      p.kind === 'brolyOrbBurst' ||
      p.kind === 'vacuumFists' ||
      p.kind === 'mahitoBodyRepel' ||
      p.kind === 'cursedSwarm' ||
      p.kind === 'seriousShockCone' ||
      p.kind === 'waterDragon' ||
      p.kind === 'flameDragon' ||
      p.kind === 'cruelSun' ||
      p.kind === 'planetaryRasengan' ||
      p.kind === 'igrisCrimsonSlash' ||
      p.kind === 'susanooPurpleSlash' ||
      p.kind === 'jogoFireBlast' ||
      p.kind === 'fluxDragon'
    );
  }

  private getBeamClashLabel(p: Projectile): string {
    switch (p.kind) {
      case 'maximumUzumaki':
        return 'MAXIMUM: UZUMAKI';
      case 'miniUzumaki':
        return 'MINI UZUMAKI';
      case 'miniBijuuBomb':
        return 'TAILED BEAST BOMB';
      case 'juubiLightningBeam':
        return 'LIGHTNING BEAM';
      case 'asuraLaserCannon':
        return 'ASURA LASER CANNON';
      case 'expansiveTso':
        return 'EXPANSIVE TSO';
      case 'getsuga':
        return 'GETSUGA TENSHŌ';
      case 'vacuumFists':
        return 'EIGHTY GODS FISTS';
      case 'susanooPurpleSlash':
        return 'SUSANOO SLASH';
      case 'cruelSun':
        return 'CRUEL SUN';
      case 'planetaryRasengan':
        return 'PLANETARY RASENGAN';
      case 'seriousShockCone':
        return 'SERIOUS PUNCH';
      case 'brolyOrbBurst':
        return 'GIGANTIC METEOR';
      default:
        if (p.fighterId === 'goku') return 'KAMEHAMEHA';
        if (p.fighterId === 'gojo') return 'HOLLOW PURPLE';
        if (p.fighterId === 'aizen') return 'HOLLOW CERO';
        if (p.fighterId === 'vegeta') return 'FINAL FLASH';
        return p.kind.toUpperCase();
    }
  }

  private updateProjectiles() {
    // Detect opposing clash-eligible energy beams/projectiles colliding mid-air!
    if (!this.beamClash && this.phase === 'FIGHT' && this.projectiles.length >= 2) {
      for (let a = 0; a < this.projectiles.length; a++) {
        const pa = this.projectiles[a];
        if ((pa.delayFrames ?? 0) > 0 || !this.isBeamClashEligible(pa)) continue;
        for (let b = a + 1; b < this.projectiles.length; b++) {
          const pb = this.projectiles[b];
          if (pb.owner === pa.owner || (pb.delayFrames ?? 0) > 0 || !this.isBeamClashEligible(pb)) continue;
          const pad = 16;
          if (
            rectsOverlap(
              pa.x - pa.w / 2 - pad,
              pa.y - pa.h / 2 - pad,
              pa.w + pad * 2,
              pa.h + pad * 2,
              pb.x - pb.w / 2 - pad,
              pb.y - pb.h / 2 - pad,
              pb.w + pad * 2,
              pb.h + pad * 2
            )
          ) {
            const p1Beam = pa.owner === 0 ? pa : pb;
            const p2Beam = pa.owner === 1 ? pa : pb;
            const midX = (pa.x + pb.x) * 0.5;
            const midY = (pa.y + pb.y) * 0.5;
            this.projectiles = this.projectiles.filter((pr) => pr !== pa && pr !== pb);
            this.beamClash = {
              phase: 'CLASH',
              timer: 240, // 4 seconds
              resolveTimer: 0,
              p1BeamName: this.getBeamClashLabel(p1Beam),
              p2BeamName: this.getBeamClashLabel(p2Beam),
              p1Color: p1Beam.color,
              p1Bright: p1Beam.brightColor,
              p2Color: p2Beam.color,
              p2Bright: p2Beam.brightColor,
              meter: 50,
              p1Taps: 0,
              p2Taps: 0,
              collisionX: midX,
              collisionY: midY,
              winner: null,
              aiTapTimer: 12,
            };
            this.screenFlashAlpha = 0.68;
            this.screenFlashColor = '#fef08a';
            this.triggerShake(10, 22);
            this.spawnImpactRing(midX, midY, '#ffffff', 72);
            this.spawnSparks(midX, midY, p1Beam.brightColor, p2Beam.brightColor, 26);
            this.setCallout('CLASH!', 'MASH TO OVERPOWER!', 'gold', 48);
            sound.koGong();
            this.pushHud(true);
            return;
          }
        }
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.delayFrames && p.delayFrames > 0) {
        p.delayFrames--;
        continue;
      }
      p.frame++;
      p.life--;

      if (p.kind === 'beam') {
        p.w = Math.min(440, p.w + Math.abs(p.vx) * 2.2);
        p.x = p.originX + Math.sign(p.vx) * p.w * 0.5;
      } else if (p.kind === 'bajrangFist') {
        // Dramatic wind-up (0..13), blazing slam drop (14..24), hold in crater (25..54)
        const targetY = p.targetY ?? GROUND_Y - 36;
        if (p.frame < 14) {
          p.y = -95 + Math.sin(p.frame * 0.22) * 8;
        } else if (p.frame <= 24) {
          const u = (p.frame - 14) / 10;
          const ease = u * u * u;
          p.y = -95 + (targetY + 95) * ease;
        } else {
          p.y = targetY;
          if (!p.impactDone) {
            p.impactDone = true;
            this.triggerShake(12, 30);
            this.screenFlashAlpha = 0.72;
            this.screenFlashColor = '#fde047';
            this.spawnImpactRing(p.x, GROUND_Y - 6, '#ef4444', 112);
            this.spawnImpactRing(p.x, GROUND_Y - 6, '#fde047', 78);
            this.spawnSparks(p.x, GROUND_Y - 12, '#fde047', '#ef4444', 26);
            sound.koGong();
          }
        }
      } else if (p.kind === 'meteor') {
        const tx = p.targetX ?? p.originX;
        const ty = p.targetY ?? GROUND_Y - 18;
        if (p.frame <= 22) {
          const u = p.frame / 22;
          const ease = u * u;
          p.x = p.originX + (tx - p.originX) * ease;
          p.y = p.originY + (ty - p.originY) * ease;
          if (p.frame % 2 === 0) {
            this.particles.push({
              x: p.x + (Math.random() - 0.5) * 34,
              y: p.y + (Math.random() - 0.5) * 34,
              vx: -Math.sign(tx - p.originX) * (1 + Math.random() * 2),
              vy: -1.5 - Math.random() * 2,
              size: 3 + Math.random() * 4,
              color: Math.random() < 0.5 ? '#fb923c' : '#a855f7',
              life: 16,
              maxLife: 16,
              gravity: 0.08,
              kind: 'ember',
            });
          }
        } else {
          p.x = tx;
          p.y = ty;
          if (!p.impactDone) {
            p.impactDone = true;
            this.triggerShake(10, 24);
            this.screenFlashAlpha = 0.62;
            this.screenFlashColor = '#fb923c';
            this.spawnImpactRing(tx, GROUND_Y - 6, '#a855f7', 96);
            this.spawnImpactRing(tx, GROUND_Y - 6, '#fb923c', 68);
            this.spawnSparks(tx, GROUND_Y - 10, '#fb923c', '#fef08a', 24);
          }
        }
      } else if (p.kind === 'explosionDome') {
        const u = clamp(p.frame / 22, 0, 1);
        const ease = 1 - Math.pow(1 - u, 2.2);
        const sz = 44 + ease * 260;
        p.w = sz;
        p.h = sz * 0.82;
        if (p.frame === 2) {
          this.triggerShake(11, 28);
          this.screenFlashAlpha = 0.72;
          this.screenFlashColor = '#fde047';
        }
      } else if (p.kind === 'wheelJudgment') {
        if (p.frame === 16 && !p.impactDone) {
          p.impactDone = true;
          this.triggerShake(10, 24);
          this.screenFlashAlpha = 0.58;
          this.screenFlashColor = '#fef08a';
          this.spawnImpactRing(p.x, GROUND_Y - 6, '#fde047', 92);
          this.spawnSparks(p.x, GROUND_Y - 12, '#fde047', '#ffffff', 22);
        }
      } else if (p.kind === 'flameWall') {
        p.x += p.vx;
        p.y = GROUND_Y - 28;
        if (p.frame % 2 === 0) {
          this.particles.push({
            x: p.x + (Math.random() - 0.5) * 44,
            y: GROUND_Y - 8 - Math.random() * 44,
            vx: -Math.sign(p.vx) * (1.2 + Math.random() * 1.6),
            vy: -1.4 - Math.random() * 1.8,
            size: 2.5 + Math.random() * 3,
            color: Math.random() < 0.45 ? '#fef08a' : '#f97316',
            life: 14,
            maxLife: 14,
            gravity: -0.05,
            kind: 'ember',
          });
        }
      } else if (p.kind === 'waterDragon') {
        // Sinuous undulating Water Dragon wave!
        p.x += p.vx;
        p.y = p.originY - 30 + Math.sin(p.frame * 0.28) * 14;
        if (p.frame % 2 === 0) {
          this.spawnSparks(p.x, p.y, '#0ea5e9', '#e0f2fe', 1);
        }
      } else if (
        p.kind === 'chainSpear' ||
        p.kind === 'rubberWhip' ||
        p.kind === 'yoyoArc' ||
        p.kind === 'daggerRecall'
      ) {
        // Extends straight outward then SNAPS BACK to owner!
        const owner = this.fighters[p.owner];
        const peakFrame = p.kind === 'rubberWhip' ? 10 : 14;
        if (p.frame <= peakFrame) {
          p.x = clamp(p.x + p.vx, STAGE_LEFT + 12, STAGE_RIGHT - 12);
          p.y = owner.y - 28;
        } else {
          p.x += (owner.x - p.x) * 0.34;
          p.y += (owner.y - 28 - p.y) * 0.34;
        }
      } else if (p.kind === 'dragonTwister') {
        p.x += p.vx;
        p.y = GROUND_Y - p.h / 2;
        if (p.frame % 3 === 0) this.spawnSparks(p.x, GROUND_Y - 12, p.color, p.brightColor, 2);
      } else if (p.kind === 'playfulCloud') {
        // Heavy cursed staff bounces across the ground with gravity!
        p.x += p.vx;
        p.vy += 0.42;
        p.y += p.vy;
        if (p.y >= GROUND_Y - 16) {
          p.y = GROUND_Y - 16;
          p.vy = -Math.max(2.6, Math.abs(p.vy) * 0.68);
          this.spawnSparks(p.x, GROUND_Y - 4, '#ef4444', '#fef08a', 4);
        }
      } else if (p.kind === 'flameRing') {
        // Tracks owner and deletes incoming enemy projectiles!
        const owner = this.fighters[p.owner];
        p.x = owner.x;
        p.y = owner.y - 30;
        for (let j = this.projectiles.length - 1; j >= 0; j--) {
          if (j === i) continue;
          const other = this.projectiles[j];
          if (other.owner !== p.owner && Math.hypot(other.x - p.x, other.y - p.y) < 58) {
            this.spawnSparks(other.x, other.y, '#f97316', '#ffffff', 6);
            this.projectiles.splice(j, 1);
            if (j < i) i--;
          }
        }
      } else if (p.kind === 'flameDragon') {
        p.x += p.vx;
        p.y += p.vy + Math.sin(p.frame * 0.34) * 1.8;
        if (p.frame % 2 === 0) this.spawnSparks(p.x, p.y, p.color, p.brightColor, 2);
      } else if (p.kind === 'fluxDragon') {
        p.x += p.vx;
        p.y = p.originY - 30 + Math.sin(p.frame * 0.3) * 14;
        if (p.frame % 2 === 0) this.spawnSparks(p.x, p.y, '#0ea5e9', '#f97316', 2);
      } else if (p.kind === 'cruelSun') {
        p.x += p.vx;
        p.y = p.originY + Math.sin(p.frame * 0.14) * 5;
        if (p.frame % 4 === 0) this.spawnSparks(p.x, p.y, '#f59e0b', '#fffbeb', 2);
      } else if (p.kind === 'adaptCharge') {
        const owner = this.fighters[p.owner];
        p.x = owner.x + owner.facing * 26;
        p.y = owner.y - 34;
        // Armored ram smashes right through enemy projectiles!
        for (let j = this.projectiles.length - 1; j >= 0; j--) {
          if (j === i) continue;
          const other = this.projectiles[j];
          if (other.owner !== p.owner && Math.hypot(other.x - p.x, other.y - p.y) < 48) {
            this.spawnSparks(other.x, other.y, '#fde047', '#ffffff', 7);
            this.projectiles.splice(j, 1);
            if (j < i) i--;
          }
        }
      } else if (p.kind === 'consecFists') {
        const owner = this.fighters[p.owner];
        p.x = owner.x + owner.facing * 44;
        p.y = owner.y - 30;
        if (p.frame % 3 === 0) this.spawnSparks(p.x, p.y, '#ffffff', '#ef4444', 3);
      } else if (p.kind === 'katanaRush') {
        p.x += p.vx;
        if (p.frame % 3 === 0) this.spawnSparks(p.x, p.y, '#ec4899', '#ffffff', 2);
      } else if (p.kind === 'thunderSpear') {
        // Flies fast, sticks cleanly on target without overshooting, then DETONATES at frame 18!
        const tx = clamp(p.targetX ?? p.x, STAGE_LEFT + 16, STAGE_RIGHT - 16);
        if (p.frame < 18) {
          if (!p.impactDone) {
            const nextX = p.x + p.vx;
            const crossed = (p.vx > 0 && nextX >= tx) || (p.vx < 0 && nextX <= tx);
            if (crossed || Math.abs(p.x - tx) <= 14) {
              p.x = tx;
              p.impactDone = true;
            } else {
              p.x = clamp(nextX, STAGE_LEFT + 16, STAGE_RIGHT - 16);
            }
          }
          if (p.impactDone && p.frame % 2 === 0) {
            this.spawnSparks(p.x, p.y, '#facc15', '#ffffff', 2);
          }
        } else {
          if (p.frame === 18) {
            p.w = 88;
            p.h = 88;
            this.triggerShake(8, 18);
            this.screenFlashAlpha = 0.45;
            this.screenFlashColor = '#fde047';
            this.spawnImpactRing(p.x, p.y, '#f97316', 74);
            this.spawnSparks(p.x, p.y, '#facc15', '#ef4444', 18);
            sound.domainShatter();
          }
        }
      } else if (p.kind === 'brolyOrbBurst') {
        // Growing jagged emerald ki boulder scattering sparks!
        p.x += p.vx;
        p.y = Math.min(GROUND_Y - 22, p.y + p.vy);
        const grow = Math.min(86, 36 + p.frame * 1.15);
        p.w = grow;
        p.h = grow;
        if (p.frame % 3 === 0) this.spawnSparks(p.x, p.y, '#22c55e', '#dcfce7', 2);
      } else if (p.kind === 'seriousShockCone') {
        p.x += p.vx;
        p.w = Math.min(108, p.w + 2.2);
        p.h = Math.min(96, p.h + 1.8);
      } else if (p.kind === 'kurohitsugi') {
        if (p.frame === 16) {
          this.triggerShake(7, 16);
          this.spawnImpactRing(p.x, GROUND_Y - 40, '#a855f7', 66);
        }
      } else if (p.kind === 'kyokaShatter') {
        if (p.frame === 13) {
          this.spawnSparks(p.x, GROUND_Y - 38, '#e879f9', '#ffffff', 16);
          this.triggerShake(5, 10);
        }
      } else if (p.kind === 'sukunaDismantle') {
        if (p.frame === 2) {
          this.spawnSparks(p.x, p.y, '#ef4444', '#ffffff', 12);
          this.triggerShake(5, 10);
        }
      } else {
        p.x += p.vx;
        p.y += p.vy;
      }

      // Gojo Lapse: Blue pulls the opponent straight into the vortex!
      if (p.pullTarget) {
        const opp = this.fighters[p.owner === 0 ? 1 : 0];
        if (opp.state !== 'ko') {
          const dx = p.x - opp.x;
          if (Math.abs(dx) < 150 && Math.abs(dx) > 6) {
            opp.x = clamp(opp.x + Math.sign(dx) * 1.9, STAGE_LEFT, STAGE_RIGHT);
          }
        }
      }

      if (p.multiHit && p.frame % 10 === 0) p.hasHit = false;

      // Delay hit detection for descending/charging finishers until impact frame!
      const isDelayedReady =
        (p.kind === 'bajrangFist' && p.frame >= 22) ||
        (p.kind === 'meteor' && p.frame >= 20) ||
        (p.kind === 'wheelJudgment' && p.frame >= 16) ||
        (p.kind === 'thunderSpear' && p.frame >= 18) ||
        (p.kind === 'kurohitsugi' && p.frame >= 16) ||
        (p.kind === 'kyokaShatter' && p.frame >= 12) ||
        (p.kind !== 'bajrangFist' &&
          p.kind !== 'meteor' &&
          p.kind !== 'wheelJudgment' &&
          p.kind !== 'thunderSpear' &&
          p.kind !== 'kurohitsugi' &&
          p.kind !== 'kyokaShatter');

      const isPersistent =
        p.kind === 'beam' ||
        p.kind === 'lightning' ||
        p.kind === 'bajrangFist' ||
        p.kind === 'meteor' ||
        p.kind === 'explosionDome' ||
        p.kind === 'blackFlames' ||
        p.kind === 'shadowPool' ||
        p.kind === 'blackFlash' ||
        p.kind === 'wheelJudgment' ||
        p.kind === 'thunderSpear' ||
        p.kind === 'kurohitsugi' ||
        p.kind === 'kyokaShatter' ||
        p.kind === 'sukunaDismantle' ||
        p.kind === 'chainSpear' ||
        p.kind === 'rubberWhip' ||
        p.kind === 'chidoriBolt' ||
        p.kind === 'yoyoArc' ||
        p.kind === 'daggerRecall' ||
        p.kind === 'flameRing' ||
        p.kind === 'adaptCharge' ||
        p.kind === 'consecFists' ||
        p.kind === 'cruelSun' ||
        p.kind === 'kuramaRoar' ||
        p.kind === 'planetaryRasengan' ||
        p.kind === 'gravityCrush' ||
        p.kind === 'maximumUzumaki' ||
        p.kind === 'barrierShatter' ||
        p.kind === 'hanamiRoots' ||
        p.kind === 'centipedeTrap' ||
        p.kind === 'juubiLightningBeam' ||
        p.kind === 'iceWorldPrison' ||
        p.kind === 'lavaWorldEruption' ||
        p.kind === 'kaguyaGravityCrush' ||
        p.kind === 'godTreeRoots' ||
        p.kind === 'expansiveTso';

      // Player projectiles damage raid minions/bosses (Castle Knights, Jogo, Hanami, Mahito minions)!
      if (
        p.owner === 0 &&
        this.mode === 'RAID' &&
        this.raidMinions.length > 0 &&
        !p.hasHit &&
        isDelayedReady
      ) {
        const px = p.x - p.w / 2;
        const py = p.y - p.h / 2;
        let hitKnight = false;
        for (const m of this.raidMinions) {
          const mw = m.isBoss ? 22 : 16;
          const mh = m.isBoss ? 60 : 50;
          if (m.hp > 0 && rectsOverlap(px, py, p.w, p.h, m.x - mw, m.y - mh, mw * 2, mh)) {
            this.damageRaidMinion(m, p.multiHit ? p.damage * 0.45 : p.damage, Math.sign(p.vx) >= 0 ? 1 : -1, this.fighters[0]);
            hitKnight = true;
          }
        }
        if (hitKnight) {
          p.hasHit = true;
          if (!p.multiHit && !isPersistent) {
            this.projectiles.splice(i, 1);
            continue;
          }
        }
      }

      if (!p.hasHit && isDelayedReady) {
        const opp = this.fighters[p.owner === 0 ? 1 : 0];
        const atk = this.fighters[p.owner];
        if (opp.invulnFrames <= 0 && opp.state !== 'knockdown' && opp.state !== 'ko') {
          const px = p.x - p.w / 2;
          const py =
            p.kind === 'lightning' || p.kind === 'wheelJudgment'
              ? 0
              : p.kind === 'blackFlames' ||
                p.kind === 'shadowPool' ||
                p.kind === 'kurohitsugi' ||
                p.kind === 'kyokaShatter' ||
                p.kind === 'dragonTwister'
                ? GROUND_Y - p.h
                : p.y - p.h / 2;
          const ox = opp.x - opp.config.hurtboxW / 2;
          const oy = opp.y - opp.config.hurtboxH;
          if (rectsOverlap(px, py, p.w, p.h, ox, oy, opp.config.hurtboxW, opp.config.hurtboxH)) {
            p.hasHit = true;
            const data: AttackData = {
              damage: p.multiHit ? Math.round(p.damage * 0.36) : p.damage,
              chipDamage: p.chipDamage,
              startup: 0,
              active: 1,
              recovery: 0,
              reachX: p.w,
              hitY: -24,
              hitH: p.h,
              knockbackX: Math.abs(p.knockbackX) * (p.multiHit ? 0.55 : 1),
              knockbackY: p.knockbackY,
              hitstun: p.hitstun,
              blockstun: 12,
              hitstop:
                p.kind === 'bajrangFist' ||
                p.kind === 'meteor' ||
                p.kind === 'blackFlash' ||
                p.kind === 'seriousShockCone' ||
                p.kind === 'kurohitsugi'
                  ? 9
                  : 5,
              awakenGain: 12,
              isHeavy: p.kind !== 'crow',
              isLauncher:
                p.kind === 'lightning' ||
                p.kind === 'bajrangFist' ||
                p.kind === 'meteor' ||
                p.kind === 'explosionDome' ||
                p.kind === 'wheelJudgment' ||
                p.kind === 'shadowPool' ||
                p.kind === 'thunderSpear' ||
                p.kind === 'kurohitsugi' ||
                p.kind === 'brolyOrbBurst' ||
                p.kind === 'waterDragon' ||
                p.kind === 'dragonTwister' ||
                p.kind === 'rhittaCleave' ||
                p.kind === 'flameDragon' ||
                p.kind === 'adaptCharge' ||
                (Boolean(p.multiHit) && p.life < 16),
            };
            const wasBlocked = opp.state === 'block' && !p.guardBreak;
            if (p.guardBreak && opp.state === 'block') {
              opp.guardHp = 0;
              opp.guardBrokenFrames = Math.max(opp.guardBrokenFrames, 54);
              opp.state = 'hitstun';
              this.setStatus(opp, 'GUARD BREAK!', '#f43f5e', 44);
              this.spawnImpactRing(opp.x, opp.y - 28, '#f43f5e', 54);
            }
            const prevHp = opp.hp;
            this.applyHitResult(atk, opp, data, wasBlocked, opp.x, opp.y - 26);
            // Fire Yuji's Black Flash callout only when the strike actually connects unblocked!
            if (p.kind === 'blackFlash' && !wasBlocked && opp.hp < prevHp) {
              this.spawnDamagePopup(opp.x, opp.y - 62, 'BLACK FLASH!', '#ef4444', true);
              this.spawnImpactRing(opp.x, opp.y - 30, '#ef4444', 58);
              this.screenFlashAlpha = 0.5;
              this.screenFlashColor = '#ef4444';
            }
            // Amaterasu, Flame Dragon, Cruel Sun, Lightning Palm, Shibuya/Kenjaku status effects!
            if (p.kind === 'blackFlames' && !wasBlocked && opp.hp < prevHp) {
              opp.burnFrames = Math.max(opp.burnFrames, 150);
              opp.burnOwner = p.owner;
              this.setStatus(opp, 'AMATERASU BURN', '#ef4444', 56);
            } else if ((p.kind === 'flameWall' || p.kind === 'flameDragon' || p.kind === 'cruelSun') && !wasBlocked && opp.hp < prevHp) {
              opp.burnFrames = Math.max(opp.burnFrames, p.kind === 'flameDragon' ? 110 : 75);
              opp.burnOwner = p.owner;
            } else if (p.kind === 'lightningPalm' && !wasBlocked && opp.hp < prevHp) {
              opp.groundStunFrames = Math.max(opp.groundStunFrames, 42);
              this.setStatus(opp, 'SHOCKED!', '#38bdf8', 42);
            } else if (p.kind === 'centipedeTrap' && !wasBlocked && opp.hp < prevHp) {
              opp.groundStunFrames = Math.max(opp.groundStunFrames, 42);
              this.setStatus(opp, 'TRAPPED!', '#d8b4fe', 42);
            } else if (p.kind === 'hanamiRoots' && !wasBlocked && opp.hp < prevHp) {
              opp.groundStunFrames = Math.max(opp.groundStunFrames, 48);
              this.setStatus(opp, 'ROOTED!', '#4ade80', 48);
            } else if (p.kind === 'gravityCrush' && !wasBlocked && opp.hp < prevHp) {
              opp.groundStunFrames = Math.max(opp.groundStunFrames, 46);
              opp.y = GROUND_Y;
              opp.vy = 0;
              this.setStatus(opp, 'GRAVITY SLAM!', '#c084fc', 46);
            } else if (p.kind === 'mahitoBodyRepel' && !wasBlocked && opp.hp < prevHp) {
              opp.groundStunFrames = Math.max(opp.groundStunFrames, 28);
              this.setStatus(opp, 'SOUL SHOCK!', '#f5d0fe', 32);
            } else if (p.kind === 'ashBone' && opp.hp < prevHp) {
              opp.burnFrames = Math.max(opp.burnFrames, 120);
              opp.burnOwner = p.owner;
              this.setStatus(opp, 'ASH DECAY', '#cbd5e1', 42);
            } else if (p.kind === 'byakuganPulse' && !wasBlocked && opp.hp < prevHp) {
              opp.groundStunFrames = Math.max(opp.groundStunFrames, 36);
              this.setStatus(opp, 'CHAKRA STUN!', '#e9d5ff', 36);
            } else if (p.kind === 'iceWorldPrison' && !wasBlocked && opp.hp < prevHp) {
              opp.groundStunFrames = Math.max(opp.groundStunFrames, 120);
              this.setStatus(opp, 'FROZEN!', '#7dd3fc', 64);
            } else if (p.kind === 'lavaWorldEruption' && !wasBlocked && opp.hp < prevHp) {
              opp.burnFrames = Math.max(opp.burnFrames, 120);
              opp.burnOwner = p.owner;
              this.setStatus(opp, 'SCORCHED!', '#fb923c', 48);
            } else if (p.kind === 'kaguyaGravityCrush' && !wasBlocked && opp.hp < prevHp) {
              opp.groundStunFrames = Math.max(opp.groundStunFrames, 44);
              opp.y = GROUND_Y;
              opp.vy = 0;
              this.setStatus(opp, 'PINNED!', '#f43f5e', 44);
            } else if (p.kind === 'godTreeRoots' && !wasBlocked && opp.hp < prevHp) {
              const drain = 120;
              atk.hp = Math.min(atk.maxHpCurrent, atk.hp + drain);
              this.spawnDamagePopup(atk.x, atk.y - 54, `+${drain}`, '#4ade80', false);
              this.setStatus(opp, 'DRAINED!', '#c084fc', 42);
            } else if (p.kind === 'expansiveTso' && opp.hp < prevHp) {
              this.triggerShake(12, 26);
              this.spawnImpactRing(opp.x, opp.y - 32, '#ef4444', 110);
            } else if (p.kind === 'chakraRodCombo' && !wasBlocked && opp.hp < prevHp) {
              opp.cdSkill1 = Math.max(opp.cdSkill1, 120);
              opp.cdSkill2 = Math.max(opp.cdSkill2, 120);
              this.setStatus(opp, 'CD SLOWED!', '#c084fc', 48);
            } else if (p.kind === 'humanSoulRip' && opp.hp < prevHp) {
              opp.cdSkill1 = Math.max(opp.cdSkill1, 240);
              opp.groundStunFrames = Math.max(opp.groundStunFrames, 42);
              this.setStatus(opp, 'SOUL SEALED 4S!', '#67e8f9', 54);
            } else if (p.kind === 'universalPull' && opp.hp < prevHp) {
              opp.groundStunFrames = Math.max(opp.groundStunFrames, 44);
              this.setStatus(opp, 'IMPALED!', '#c084fc', 42);
            } else if (p.kind === 'chibakuTensei' && opp.hp < prevHp) {
              opp.x += (p.x - opp.x) * 0.45;
              opp.groundStunFrames = Math.max(opp.groundStunFrames, 54);
              this.setStatus(opp, 'CHIBAKU SLAM!', '#e9d5ff', 50);
            }
            if (!p.multiHit && !isPersistent) {
              this.projectiles.splice(i, 1);
              continue;
            }
          }
        }
      }

      if (this.mode === 'RAID' && p.owner === 1 && !p.hasHit && isDelayedReady && this.raidAllies.length > 0) {
        const atk = this.fighters[1];
        const px = p.x - p.w / 2;
        const py =
          p.kind === 'lightning' || p.kind === 'wheelJudgment'
            ? 0
            : p.kind === 'blackFlames' ||
              p.kind === 'shadowPool' ||
              p.kind === 'kurohitsugi' ||
              p.kind === 'kyokaShatter' ||
              p.kind === 'dragonTwister'
              ? GROUND_Y - p.h
              : p.y - p.h / 2;
        let hitAnyAlly = false;
        for (const ally of this.raidAllies) {
          const af = ally.fighter;
          if (af.hp <= 0 || af.invulnFrames > 0 || af.state === 'knockdown' || af.state === 'ko') continue;
          const ax = af.x - af.config.hurtboxW / 2;
          const ay = af.y - af.config.hurtboxH;
          if (rectsOverlap(px, py, p.w, p.h, ax, ay, af.config.hurtboxW, af.config.hurtboxH)) {
            hitAnyAlly = true;
            const dmg = Math.max(4, Math.round((p.multiHit ? p.damage * 0.36 : p.damage) * (af.state === 'block' ? 0.25 : 1)));
            af.hp = Math.max(0, af.hp - dmg);
            af.invulnFrames = Math.max(af.invulnFrames, 18);
            af.flashFrames = 8;
            af.vx = Math.sign(p.vx || (af.x >= atk.x ? 1 : -1)) * Math.min(6, Math.abs(p.knockbackX) * 0.6);
            this.spawnDamagePopup(af.x, af.y - 44, `-${dmg}`, '#f87171', false);
            this.spawnSparks(af.x, af.y - 26, '#f87171', '#fef08a', 6);
            if (af.hp <= 0) {
              af.state = 'ko';
              af.hp = 0;
            }
          }
        }
        if (hitAnyAlly) {
          p.hasHit = true;
          if (!p.multiHit && !isPersistent) {
            this.projectiles.splice(i, 1);
            continue;
          }
        }
      }

      if (p.life <= 0 || (!isPersistent && (p.x < -70 || p.x > LOGICAL_WIDTH + 70))) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private handleKO() {
    if (this.mode === 'TRAINING') {
      this.phase = 'ROUND_END';
      this.phaseTimer = 65;
      this.slowMoFrames = 20;
      this.hitstopFrames = 10;
      this.screenFlashAlpha = 0.65;
      this.screenFlashColor = '#ffe4e6';
      this.triggerShake(6, 16);
      sound.koGong();
      this.setCallout('K.O.!', 'TRAINING RESET', 'gold', 56);
      this.pushHud(true);
      return;
    }

    this.phase = 'ROUND_END';
    this.phaseTimer = 135;
    this.slowMoFrames = 44;
    this.hitstopFrames = 14;
    this.screenFlashAlpha = 0.82;
    this.screenFlashColor = '#ffe4e6';
    this.triggerShake(8, 22);
    sound.koGong();

    const p1Dead = this.fighters[0].hp <= 0;
    const p2Dead = this.fighters[1].hp <= 0;

    if (p1Dead && p2Dead) {
      this.fighters[0].state = 'ko';
      this.fighters[1].state = 'ko';
      this.setCallout('DOUBLE K.O.', undefined, 'gold', 110);
    } else if (p2Dead) {
      this.fighters[0].wins++;
      this.fighters[0].state = 'victory';
      this.fighters[1].state = 'ko';
      this.fighters[1].vy = -4.6;
      this.fighters[1].vx = this.fighters[0].facing * 5.2;
      const perfect = this.fighters[0].hp >= this.fighters[0].maxHpCurrent;
      this.setCallout(perfect ? 'PERFECT!' : 'K.O.!', `${this.fighters[0].config.name} WINS`, 'gold', 110);
    } else {
      this.fighters[1].wins++;
      this.fighters[1].state = 'victory';
      this.fighters[0].state = 'ko';
      this.fighters[0].vy = -4.6;
      this.fighters[0].vx = this.fighters[1].facing * 5.2;
      const perfect = this.fighters[1].hp >= this.fighters[1].maxHpCurrent;
      this.setCallout(perfect ? 'PERFECT!' : 'K.O.!', `${this.fighters[1].config.name} WINS`, 'crimson', 110);
    }
    this.pushHud(true);
  }

  private resolveTimeOver() {
    this.phase = 'ROUND_END';
    this.phaseTimer = 120;
    sound.koGong();
    const r0 = this.fighters[0].hp / this.fighters[0].maxHpCurrent;
    const r1 = this.fighters[1].hp / this.fighters[1].maxHpCurrent;
    if (Math.abs(r0 - r1) < 0.005) this.setCallout('TIME OVER', 'DRAW', 'neutral', 100);
    else if (r0 > r1) {
      this.fighters[0].wins++;
      this.fighters[0].state = 'victory';
      this.setCallout('TIME OVER', `${this.fighters[0].config.name} WINS`, 'gold', 100);
    } else {
      this.fighters[1].wins++;
      this.fighters[1].state = 'victory';
      this.setCallout('TIME OVER', `${this.fighters[1].config.name} WINS`, 'gold', 100);
    }
    this.pushHud(true);
  }

  private advanceAfterRound() {
    if (this.matchEndEmitted) return;

    if (this.mode === 'TRAINING') {
      this.beginRound();
      this.phase = 'FIGHT';
      this.phaseTimer = 0;
      this.pushHud(true);
      return;
    }

    if (this.mode === 'RAID') {
      const winner: 0 | 1 = this.fighters[1].hp <= 0 ? 0 : 1;
      const raidCleared = winner === 0;
      const raidCfg = RAIDS[this.raidId];
      const hostFighterId = this.fighters[0].config.id;
      const hostCfg = getFighterConfig(hostFighterId);
      const seriesOk = !raidCfg.requiredSeries || hostCfg.series === raidCfg.requiredSeries;
      const unlockedReward =
        raidCleared && raidCfg.requiredFighter && raidCfg.rewardId && hostFighterId === raidCfg.requiredFighter
          ? raidCfg.rewardId
          : null;
      const unlockedFighterId = raidCleared && seriesOk ? (raidCfg.unlockFighterId ?? null) : null;
      const unlockedTitleId = raidCleared && seriesOk ? (raidCfg.unlockTitleId ?? null) : null;
      this.matchWinner = winner;
      this.matchEndEmitted = true;
      this.paused = true;
      const coinsEarned = raidCleared ? FIXED_PAYOUTS.raid.win : FIXED_PAYOUTS.raid.loss;
      const bossFailName = (raidCfg.phase3Title ?? raidCfg.phase2Title).toUpperCase();
      this.onMatchEnd(winner, {
        winnerName: raidCleared ? 'RAID CLEARED' : `${bossFailName} PREVAILED`,
        p1MaxCombo: this.fighters[0].maxComboMatch,
        p2MaxCombo: this.fighters[1].maxComboMatch,
        p1Damage: this.fighters[0].damageDealtMatch,
        p2Damage: this.fighters[1].damageDealtMatch,
        roundsPlayed: this.raidPhase,
        perfectWin: raidCleared && this.fighters[0].hp >= this.fighters[0].maxHpCurrent,
        coinsEarned,
        isRaid: true,
        raidId: this.raidId,
        raidCleared,
        usedSukuna: hostFighterId === 'sukuna',
        usedFighterId: hostFighterId,
        unlockedReward,
        unlockedFighterId,
        unlockedTitleId,
        rewardTokenId: raidCleared && seriesOk ? (raidCfg.rewardTokenId ?? null) : null,
        rewardTokenQty: raidCleared && seriesOk ? (raidCfg.rewardTokenQty ?? 0) : 0,
      });
      this.pushHud(true);
      return;
    }

    if (this.fighters[0].wins >= WINS_NEEDED || this.fighters[1].wins >= WINS_NEEDED) {
      const winner: 0 | 1 | 'draw' =
        this.fighters[0].wins > this.fighters[1].wins ? 0 : this.fighters[1].wins > this.fighters[0].wins ? 1 : 'draw';
      this.matchWinner = winner;
      this.matchEndEmitted = true;
      this.paused = true;
      const winnerF = winner === 'draw' ? this.fighters[0] : this.fighters[winner];
      const perfectWin = winner !== 'draw' && winnerF.hp >= winnerF.maxHpCurrent;
      let coinsEarned = 0;
      if (this.netRole !== 'local') {
        coinsEarned =
          winner === 'draw'
            ? FIXED_PAYOUTS.online.draw
            : winner === 0
              ? FIXED_PAYOUTS.online.win
              : FIXED_PAYOUTS.online.loss;
      } else if (this.mode === '1P') {
        const diff = this.ai.getDifficulty();
        coinsEarned = winner === 0 ? FIXED_PAYOUTS.bot[diff].win : FIXED_PAYOUTS.bot[diff].loss;
      } else {
        coinsEarned = 0;
      }
      this.onMatchEnd(winner, {
        winnerName: winner === 'draw' ? 'DRAW' : winnerF.config.name,
        p1MaxCombo: this.fighters[0].maxComboMatch,
        p2MaxCombo: this.fighters[1].maxComboMatch,
        p1Damage: this.fighters[0].damageDealtMatch,
        p2Damage: this.fighters[1].damageDealtMatch,
        roundsPlayed: this.roundNumber,
        perfectWin,
        coinsEarned,
      });
      this.pushHud(true);
      return;
    }
    this.roundNumber++;
    this.beginRound();
  }

  private updateRibbon(f: FighterRuntime) {
    f.ribbon[0].x = f.x - f.facing * 4;
    f.ribbon[0].y = f.state === 'knockdown' || f.state === 'ko' ? f.y - 8 : f.y - 38;
    const windX = -f.facing * (1.2 + Math.abs(f.vx) * 0.4) + Math.sin(this.globalFrame * 0.14 + f.slot * 2) * 0.9;
    const windY = Math.cos(this.globalFrame * 0.18 + f.slot) * 0.65 + 0.2;
    for (let i = 1; i < f.ribbon.length; i++) {
      const prev = f.ribbon[i - 1];
      const curr = f.ribbon[i];
      curr.x += windX * 0.45;
      curr.y += windY * 0.45;
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist > 5) {
        curr.x = prev.x + (dx / dist) * 5;
        curr.y = prev.y + (dy / dist) * 5;
      }
    }
  }

  private seedAmbientParticles() {
    for (let i = 0; i < 24; i++) {
      this.spawnAmbientParticle(Math.random() * LOGICAL_WIDTH, Math.random() * GROUND_Y);
    }
  }

  private spawnAmbientParticle(x: number, y: number) {
    if (this.stage.particleType === 'sakura') {
      this.particles.push({
        x, y, vx: -0.45 - Math.random() * 0.45, vy: 0.35 + Math.random() * 0.4,
        size: 2, color: Math.random() > 0.35 ? '#ffb7c5' : '#ffe4ec',
        life: 320, maxLife: 320, gravity: 0, kind: 'petal',
      });
    } else if (this.stage.particleType === 'rain') {
      this.particles.push({
        x, y, vx: -2.2, vy: 7.5, size: 1, color: 'rgba(195,225,255,0.55)',
        life: 80, maxLife: 80, gravity: 0, kind: 'rain',
      });
    } else {
      this.particles.push({
        x, y, vx: 0.3 + Math.random() * 0.5, vy: -0.7 - Math.random() * 0.8,
        size: 2, color: '#fbbf24', life: 220, maxLife: 220, gravity: 0, kind: 'ember',
      });
    }
  }

  private spawnSparks(x: number, y: number, color: string, bright: string, count: number) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 4.4;
      this.particles.push({
        x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 0.6,
        size: 2 + (i % 2), color: i % 2 === 0 ? bright : color,
        life: 12 + Math.floor(Math.random() * 10), maxLife: 22, gravity: 0.14, kind: 'spark',
      });
    }
    for (let i = 0; i < 4; i++) {
      this.particles.push({
        x, y, vx: 0, vy: 0, size: 14, color: i % 2 === 0 ? '#ffffff' : color,
        life: 6, maxLife: 6, gravity: 0, kind: 'slashLine', angle: i * (Math.PI / 4),
      });
    }
  }

  private spawnDustBurst(x: number, y: number, dirX: number, count: number) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 14, y: y - 2,
        vx: dirX * (0.8 + Math.random() * 2) + (Math.random() - 0.5) * 1.4,
        vy: -0.6 - Math.random() * 1.2, size: 3 + (i % 2), color: '#e5dccb',
        life: 16, maxLife: 16, gravity: -0.02, kind: 'dust',
      });
    }
  }

  private spawnImpactRing(x: number, y: number, color: string, maxRadius: number) {
    this.particles.push({ x, y, vx: 0, vy: 0, size: maxRadius, color, life: 14, maxLife: 14, gravity: 0, kind: 'ring' });
  }

  private spawnDamagePopup(x: number, y: number, text: string, color: string, big = false) {
    if (this.damagePopups.length > 22) this.damagePopups.shift();
    this.damagePopups.push({
      x: clamp(x + (Math.random() - 0.5) * 14, 24, LOGICAL_WIDTH - 24),
      y: clamp(y, 34, GROUND_Y - 12),
      vx: (Math.random() - 0.5) * 0.55,
      vy: big ? -1.45 : -1.05,
      text,
      color,
      life: big ? 44 : 32,
      maxLife: big ? 44 : 32,
      big,
    });
  }

  private updateParticles() {
    if (this.stage.particleType === 'sakura' && Math.random() < 0.12) {
      this.spawnAmbientParticle(Math.random() * (LOGICAL_WIDTH + 60), -6);
    } else if (this.stage.particleType === 'rain') {
      this.spawnAmbientParticle(Math.random() * (LOGICAL_WIDTH + 60), -10);
    } else if (this.stage.particleType === 'embers' && Math.random() < 0.16) {
      this.spawnAmbientParticle(Math.random() * LOGICAL_WIDTH, GROUND_Y + 8);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life--;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.damagePopups.length - 1; i >= 0; i--) {
      const dp = this.damagePopups[i];
      dp.life--;
      dp.x += dp.vx;
      dp.y += dp.vy;
      dp.vy *= 0.93;
      if (dp.life <= 0) this.damagePopups.splice(i, 1);
    }
  }

  private render() {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    const shakeX = this.shakeTimer > 0 ? Math.round((Math.random() - 0.5) * 2 * this.shakeIntensity) : 0;
    const shakeY = this.shakeTimer > 0 ? Math.round((Math.random() - 0.5) * 2 * this.shakeIntensity) : 0;

    ctx.save();
    ctx.translate(shakeX, shakeY);

    // 1. Domain Expansion takes over the ENTIRE arena when active!
    if (this.activeDomain) {
      drawDomainBackground(
        ctx,
        this.activeDomain,
        this.globalFrame,
        this.domainImages.get(this.activeDomain.kind)
      );
    } else {
      const img = this.stageImages.get(this.stage.id);
      if (img && img.complete && img.naturalWidth > 0) {
        const panOffset = Math.round(((this.camX - LOGICAL_WIDTH / 2) / 100) * -14);
        ctx.drawImage(img, panOffset - 16, 0, LOGICAL_WIDTH + 32, LOGICAL_HEIGHT);
      } else {
        ctx.fillStyle = '#180d22';
        ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      }
      ctx.fillStyle = this.stage.ambientTint;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }

    // Amenominaka dimension overlays (Ice World / Lava World / Infinite Tsukuyomi)!
    if (this.dimensionMode !== 'none') {
      ctx.save();
      if (this.dimensionMode === 'ice') {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
        ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
        ctx.fillStyle = 'rgba(224, 242, 254, 0.55)';
        ctx.fillRect(0, GROUND_Y - 2, LOGICAL_WIDTH, LOGICAL_HEIGHT - GROUND_Y + 4);
      } else if (this.dimensionMode === 'lava') {
        ctx.fillStyle = 'rgba(220, 38, 38, 0.26)';
        ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
        ctx.fillStyle = 'rgba(249, 115, 22, 0.5)';
        ctx.fillRect(0, GROUND_Y - 2, LOGICAL_WIDTH, LOGICAL_HEIGHT - GROUND_Y + 4);
      } else if (this.dimensionMode === 'tsukuyomi') {
        ctx.fillStyle = 'rgba(127, 29, 29, 0.36)';
        ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.42)';
        ctx.beginPath();
        ctx.arc(LOGICAL_WIDTH / 2, 62, 34, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (this.phase === 'CUTIN') {
      ctx.fillStyle = 'rgba(8, 4, 14, 0.72)';
      ctx.fillRect(-16, -16, LOGICAL_WIDTH + 32, LOGICAL_HEIGHT + 32);
    }

    // 2. Render Summoned Companions right behind fighters! (Mahoraga, Rika, Susanoo, Kurama, Vegeta, Zoro)
    for (const s of this.summons) {
      drawSummon(ctx, s);
    }

    // 2b. Render Real Animated Pixel-Art Fighter Clones! (charging, punching, grabbing & throwing!)
    for (const c of this.clones) {
      drawCloneActor(ctx, c, this.stage.shadowColor);
    }

    // 3. Render Fighters + Raid Allies + Domain Lockdown / Tether Overlays
    const [f0, f1] = this.fighters;
    const renderAllies = this.netRole === 'guest' ? this.raidAllySnapViews : this.raidAllies;
    for (const ally of renderAllies) {
      if (ally.fighter.hp <= 0 && ally.fighter.state !== 'ko') continue;
      drawFighter(ctx, ally.fighter, this.stage.shadowColor);
      // Floating ally name + mini HP bar
      const ax = Math.round(ally.fighter.x);
      const ay = Math.round(ally.fighter.y - ally.fighter.config.hurtboxH - 12);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
      ctx.fillRect(ax - 18, ay - 2, 36, 4);
      const pct = Math.max(0, Math.min(1, ally.fighter.hp / Math.max(1, ally.fighter.maxHpCurrent)));
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(ax - 17, ay - 1, Math.round(34 * pct), 2);
      ctx.font = 'bold 6px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText(ally.name.slice(0, 8), ax, ay - 4);
    }
    // Render Castle Knights / Jogo / Hanami / Mahito Transfigured Minions
    for (const m of this.raidMinions) {
      if (
        m.kind === 'jogo' ||
        m.kind === 'hanami' ||
        m.kind === 'mahito_minion' ||
        m.kind === 'white_zetsu' ||
        m.kind === 'asura_path' ||
        m.kind === 'animal_path' ||
        m.kind === 'konoha_rhino' ||
        m.kind === 'konoha_hound'
      ) {
        drawShibuyaEntity(ctx, m, this.stage.shadowColor);
      } else {
        drawCastleKnight(ctx, m, this.stage.shadowColor);
      }
    }

    // Active Beam Clash glowing tug-of-war energy beams & center collision sphere!
    if (this.beamClash) {
      const bc = this.beamClash;
      const fx0 = f0.x + f0.facing * 18;
      const fy0 = f0.y - 32;
      const fx1 = f1.x + f1.facing * 18;
      const fy1 = f1.y - 32;
      const cx = bc.collisionX;
      const cy = bc.collisionY;
      const pulse = 1 + Math.sin(this.globalFrame * 0.65) * 0.16;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (bc.phase === 'CLASH') {
        // P1 beam
        ctx.strokeStyle = bc.p1Color;
        ctx.lineWidth = 22 * pulse;
        ctx.beginPath();
        ctx.moveTo(fx0, fy0);
        ctx.lineTo(cx, cy);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 8 * pulse;
        ctx.stroke();

        // P2 beam
        ctx.strokeStyle = bc.p2Color;
        ctx.lineWidth = 22 * pulse;
        ctx.beginPath();
        ctx.moveTo(fx1, fy1);
        ctx.lineTo(cx, cy);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 8 * pulse;
        ctx.stroke();

        // Center collision sphere
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx, cy, 19 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = bc.meter >= 50 ? bc.p1Bright : bc.p2Bright;
        ctx.lineWidth = 5;
        ctx.stroke();
      } else {
        // Combined mega-beam blasting loser!
        const winF = this.fighters[bc.winner ?? 0];
        const loseF = this.fighters[(bc.winner ?? 0) === 0 ? 1 : 0];
        const winColor = (bc.winner ?? 0) === 0 ? bc.p1Color : bc.p2Color;
        const winBright = (bc.winner ?? 0) === 0 ? bc.p1Bright : bc.p2Bright;
        ctx.strokeStyle = winColor;
        ctx.lineWidth = 42 * pulse;
        ctx.beginPath();
        ctx.moveTo(winF.x, winF.y - 32);
        ctx.lineTo(loseF.x, loseF.y - 32);
        ctx.stroke();
        ctx.strokeStyle = winBright;
        ctx.lineWidth = 24 * pulse;
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 10 * pulse;
        ctx.stroke();
      }
      ctx.restore();
    }
    if (!this.isMinionsOnlyPhase()) {
      drawFighter(ctx, f1, this.stage.shadowColor);
    }
    drawFighter(ctx, f0, this.stage.shadowColor);

    // Floating equippable Title badges (e.g. "SPECIAL GRADE") directly above fighters' heads!
    const drawTitleBadge = (fr: FighterRuntime) => {
      if (!fr.title || fr.hp <= 0 || fr.state === 'ko') return;
      const tCfg = TITLES[fr.title];
      if (!tCfg) return;
      const tx = Math.round(fr.x);
      const ty = Math.round(fr.y - fr.config.hurtboxH - (fr.formLevel >= 2 ? 22 : 17));
      ctx.save();
      ctx.font = 'bold 5px monospace';
      const label = tCfg.label;
      const w = Math.max(46, Math.round(ctx.measureText(label).width) + 8);
      ctx.fillStyle = tCfg.bg;
      ctx.fillRect(tx - Math.floor(w / 2), ty - 7, w, 9);
      ctx.strokeStyle = tCfg.border;
      ctx.lineWidth = 1;
      ctx.strokeRect(tx - Math.floor(w / 2) + 0.5, ty - 6.5, w - 1, 8);
      ctx.fillStyle = tCfg.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, tx, ty - 2);
      ctx.restore();
    };
    drawTitleBadge(f0);
    if (!this.isMinionsOnlyPhase()) drawTitleBadge(f1);
    for (const ally of this.raidAllies) drawTitleBadge(ally.fighter);

    if (this.activeDomain) {
      const dom = this.activeDomain;
      const locked = this.fighters[dom.owner === 0 ? 1 : 0];
      if (dom.kind === 'void' && locked.state !== 'ko') {
        // Spinning cosmic paralysis rings & thought-shards around the locked target!
        ctx.save();
        ctx.translate(Math.round(locked.x), Math.round(locked.y - 30));
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = 0.78;
        ctx.beginPath();
        ctx.ellipse(0, 0, 26, 9, Math.sin(this.globalFrame * 0.05) * 0.25, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#c084fc';
        ctx.beginPath();
        ctx.ellipse(0, -10, 20, 7, -Math.sin(this.globalFrame * 0.07) * 0.3, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 4; i++) {
          const ang = this.globalFrame * 0.08 + (i * Math.PI) / 2;
          const sx = Math.cos(ang) * 28;
          const sy = Math.sin(ang) * 14 - 4;
          ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#38bdf8';
          ctx.fillRect(Math.round(sx) - 2, Math.round(sy) - 2, 4, 4);
        }
        ctx.restore();
      } else if ((dom.kind === 'shadow_garden' || dom.kind === 'monarch_domain') && locked.state !== 'ko') {
        // Liquid shadow tendrils gripping the enemy's feet
        ctx.save();
        ctx.fillStyle = dom.kind === 'monarch_domain' ? '#1e1b4b' : '#020617';
        ctx.beginPath();
        ctx.ellipse(Math.round(locked.x), GROUND_Y, 32, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = dom.kind === 'monarch_domain' ? '#a855f7' : '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = 0.65;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 3b. Active Cinematic Sequence Effects (speedlines, chain/yank tethers, ground craters)
    if (this.activeSequence) {
      const seq = this.activeSequence;
      if (seq.phase === 'pull' && (seq.archetype === 'chain_yank' || seq.archetype === 'pull_punch')) {
        const atk = this.fighters[seq.attacker];
        const tgt = this.fighters[seq.target];
        ctx.save();
        ctx.strokeStyle = seq.color;
        ctx.lineWidth = seq.archetype === 'chain_yank' ? 3 : 5;
        ctx.beginPath();
        ctx.moveTo(Math.round(atk.x + seq.facing * 8), Math.round(atk.y - 28));
        ctx.lineTo(Math.round(tgt.x), Math.round(tgt.y - 28));
        ctx.stroke();
        ctx.strokeStyle = seq.bright;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.restore();
      } else if (
        seq.archetype === 'weapon_throw_recall' &&
        seq.tetherTargetX !== undefined &&
        seq.tetherTargetY !== undefined
      ) {
        const atk = this.fighters[seq.attacker];
        ctx.save();
        ctx.strokeStyle = seq.color;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(Math.round(atk.x), Math.round(atk.y - 26));
        ctx.lineTo(Math.round(seq.tetherTargetX), Math.round(seq.tetherTargetY));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.translate(Math.round(seq.tetherTargetX), Math.round(seq.tetherTargetY));
        ctx.rotate(this.globalFrame * 0.45);
        ctx.strokeStyle = seq.bright;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 1.6);
        ctx.stroke();
        ctx.restore();
      } else if (seq.archetype === 'gravity_crush') {
        const tgt = this.fighters[seq.target];
        ctx.save();
        ctx.translate(Math.round(tgt.x), Math.round(tgt.y - 26));
        ctx.fillStyle = `${seq.color}66`;
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = seq.bright;
        ctx.lineWidth = 2;
        ctx.stroke();
        for (let i = 0; i < 4; i++) {
          const ang = this.globalFrame * 0.14 + (i * Math.PI) / 2;
          ctx.fillStyle = i % 2 === 0 ? '#1c1917' : seq.bright;
          ctx.fillRect(Math.round(Math.cos(ang) * 32) - 3, Math.round(Math.sin(ang) * 18) - 3, 6, 6);
        }
        ctx.restore();
      } else if (seq.archetype === 'time_stop_slashes') {
        ctx.save();
        ctx.fillStyle = 'rgba(4, 2, 10, 0.55)';
        ctx.fillRect(-16, -16, LOGICAL_WIDTH + 32, LOGICAL_HEIGHT + 32);
        ctx.restore();
      } else if (
        seq.archetype === 'rush_beatdown' &&
        (seq.phase === 'flurry1' || seq.phase === 'flurry2' || seq.phase === 'slam')
      ) {
        ctx.save();
        const tint =
          seq.comboStyle === 'black_flash_barrage'
            ? 'rgba(20, 2, 8, 0.44)'
            : seq.comboStyle === 'limitless_beatdown'
            ? 'rgba(6, 12, 32, 0.42)'
            : seq.comboStyle === 'serious_combo'
            ? 'rgba(24, 18, 4, 0.36)'
            : seq.comboStyle === 'broly_lariat'
            ? 'rgba(4, 22, 10, 0.38)'
            : seq.comboStyle === 'kyoka_execution'
            ? 'rgba(18, 4, 28, 0.42)'
            : 'rgba(6, 2, 14, 0.34)';
        ctx.fillStyle = tint;
        ctx.fillRect(-16, -16, LOGICAL_WIDTH + 32, LOGICAL_HEIGHT + 32);
        // Horizontal or radial anime speedlines framing the combo!
        ctx.strokeStyle = seq.bright;
        ctx.globalAlpha = 0.28;
        if (seq.comboStyle === 'serious_combo' || seq.comboStyle === 'broly_lariat' || seq.comboStyle === 'limitless_beatdown') {
          const tgt = this.fighters[seq.target];
          for (let i = 0; i < 12; i++) {
            const ang = (i * Math.PI * 2) / 12 + this.globalFrame * 0.08;
            ctx.lineWidth = i % 2 === 0 ? 2 : 1;
            ctx.beginPath();
            ctx.moveTo(tgt.x + Math.cos(ang) * 48, tgt.y - 26 + Math.sin(ang) * 48);
            ctx.lineTo(tgt.x + Math.cos(ang) * 260, tgt.y - 26 + Math.sin(ang) * 260);
            ctx.stroke();
          }
        } else {
          for (let i = 0; i < 10; i++) {
            const ly = ((i * 29 + this.globalFrame * 7) % LOGICAL_HEIGHT);
            ctx.lineWidth = i % 3 === 0 ? 2 : 1;
            ctx.beginPath();
            ctx.moveTo(0, ly);
            ctx.lineTo(LOGICAL_WIDTH, ly);
            ctx.stroke();
          }
        }
        ctx.restore();
      } else if (seq.archetype === 'cross_slash') {
        // Giant twin crossing anime blade arcs framing the strike!
        const tgt = this.fighters[seq.target];
        const cx = Math.round(tgt.x);
        const cy = Math.round(tgt.y - 28);
        const flash = Math.max(0.25, 1 - seq.phaseFrame / 22);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = flash;
        for (const angle of [-0.62, 0.62]) {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(angle);
          ctx.strokeStyle = seq.color;
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(-64, 0);
          ctx.lineTo(64, 0);
          ctx.stroke();
          ctx.strokeStyle = seq.bright;
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      } else if (seq.archetype === 'whirlwind_pull') {
        // Swirling cyclone compression rings pulling the opponent inward
        const atk = this.fighters[seq.attacker];
        const cx = Math.round(atk.x + seq.facing * 26);
        const cy = Math.round(atk.y - 28);
        ctx.save();
        ctx.translate(cx, cy);
        for (let r = 0; r < 3; r++) {
          const rad = 18 + r * 14 + Math.sin(this.globalFrame * 0.35 + r) * 5;
          ctx.strokeStyle = r % 2 === 0 ? seq.color : seq.bright;
          ctx.lineWidth = 2.5 - r * 0.5;
          ctx.beginPath();
          ctx.arc(0, 0, rad, this.globalFrame * 0.32 + r * 2.1, this.globalFrame * 0.32 + r * 2.1 + 3.8);
          ctx.stroke();
        }
        ctx.restore();
      } else if (seq.archetype === 'gatling_barrage') {
        // Rapid phantom afterimage punch/slash bursts exploding around the defender
        const atk = this.fighters[seq.attacker];
        const tgt = this.fighters[seq.target];
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 4; i++) {
          const offY = Math.sin(this.globalFrame * 1.1 + i * 1.8) * 18;
          const offX = ((this.globalFrame * 9 + i * 17) % 34) - 10;
          const sx = Math.round(atk.x + seq.facing * (18 + offX));
          const sy = Math.round(tgt.y - 28 + offY);
          ctx.strokeStyle = i % 2 === 0 ? seq.color : seq.bright;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(sx - seq.facing * 22, sy);
          ctx.lineTo(sx + seq.facing * 12, sy);
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(sx + seq.facing * 8, sy - 3, 6, 6);
        }
        ctx.restore();
      } else if (seq.archetype === 'floor_shatter') {
        // Jagged tectonic fissure lines radiating across the arena floor
        const atk = this.fighters[seq.attacker];
        const gx = Math.round(atk.x);
        ctx.save();
        ctx.strokeStyle = seq.color;
        ctx.lineWidth = 3.5;
        for (let side = -1; side <= 1; side += 2) {
          ctx.beginPath();
          ctx.moveTo(gx, GROUND_Y);
          for (let s = 1; s <= 4; s++) {
            const fx = gx + side * (s * 24 + (this.globalFrame % 6));
            const fy = GROUND_Y - (s % 2 === 0 ? 10 : 2);
            ctx.lineTo(fx, fy);
          }
          ctx.stroke();
        }
        ctx.strokeStyle = seq.bright;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(gx - 72, GROUND_Y - 1);
        ctx.lineTo(gx + 72, GROUND_Y - 1);
        ctx.stroke();
        ctx.restore();
      } else if (seq.archetype === 'dash_grab_drag') {
        // Ground friction dust and blazing drag streaks behind the captured opponent
        const tgt = this.fighters[seq.target];
        ctx.save();
        ctx.strokeStyle = seq.color;
        ctx.lineWidth = 3;
        for (let i = 0; i < 4; i++) {
          const ly = Math.round(GROUND_Y - 6 - i * 10);
          ctx.beginPath();
          ctx.moveTo(tgt.x - seq.facing * 10, ly);
          ctx.lineTo(tgt.x - seq.facing * (48 + i * 10), ly + (i % 2 === 0 ? -2 : 2));
          ctx.stroke();
        }
        ctx.fillStyle = seq.bright;
        ctx.fillRect(Math.round(tgt.x - seq.facing * 12), GROUND_Y - 8, 8, 6);
        ctx.restore();
      } else if (seq.archetype === 'bounce_pinball') {
        // High-energy ricochet starburst rings expanding at each wall/floor rebound
        const tgt = this.fighters[seq.target];
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = seq.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(Math.round(tgt.x), Math.round(tgt.y - 26), 22 + (this.globalFrame % 10) * 2.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = seq.bright;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(Math.round(tgt.x), Math.round(tgt.y - 26), 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (seq.archetype === 'teleport_chain_strikes') {
        // Crisp geometric blink-vector triangulation rays snapping to the target
        const atk = this.fighters[seq.attacker];
        const tgt = this.fighters[seq.target];
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = seq.bright;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(Math.round(atk.x), Math.round(atk.y - 28));
        ctx.lineTo(Math.round(tgt.x), Math.round(tgt.y - 28));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = seq.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(Math.round(tgt.x - 28), Math.round(tgt.y - 54));
        ctx.lineTo(Math.round(tgt.x + 28), Math.round(tgt.y - 2));
        ctx.stroke();
        ctx.restore();
      }
    }

    // 3b2. Screen-wide Time-Stop & Multi-Angle Blink Slash Lines!
    if (this.timeSlashLines.length > 0) {
      ctx.save();
      for (const s of this.timeSlashLines) {
        const a = Math.max(0, s.life / s.maxLife);
        ctx.globalAlpha = a;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.stroke();
        ctx.strokeStyle = s.bright;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3c. Counter Stance Rings, Amaterasu Black Flames, & Dizzy Stars!
    for (const fg of this.fighters) {
      if (fg.counterFrames > 0 && fg.state !== 'ko') {
        ctx.save();
        ctx.translate(Math.round(fg.x), Math.round(fg.y - 28));
        ctx.strokeStyle = fg.counterColor;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(0, 0, 26 + Math.sin(this.globalFrame * 0.28) * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (fg.burnFrames > 0 && fg.state !== 'ko') {
        ctx.save();
        for (let i = 0; i < 4; i++) {
          const fx = fg.x + Math.sin(this.globalFrame * 0.25 + i * 2) * 10;
          const fy = fg.y - 8 - ((this.globalFrame + i * 11) % 34);
          ctx.fillStyle = i % 2 === 0 ? '#09090b' : '#f97316';
          ctx.fillRect(Math.round(fx) - 2, Math.round(fy) - 3, 5, 6);
        }
        ctx.restore();
      }
      if (fg.groundStunFrames > 0 && fg.state !== 'ko') {
        ctx.save();
        ctx.translate(Math.round(fg.x), Math.round(fg.y - 54));
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1;
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.ellipse(0, 0, 14, 4, 0, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 3; i++) {
          const ang = this.globalFrame * 0.16 + (i * Math.PI * 2) / 3;
          const sx = Math.cos(ang) * 14;
          const sy = Math.sin(ang) * 4;
          ctx.fillStyle = i === 0 ? '#ffffff' : '#fde047';
          ctx.fillRect(Math.round(sx) - 2, Math.round(sy) - 2, 4, 4);
        }
        ctx.restore();
      }
    }

    // 4. Render Projectiles
    this.renderProjectiles(ctx);

    // 5. Render Particles
    this.renderParticles(ctx);

    // 6. Render Floating Damage & Combat Popups
    this.renderDamagePopups(ctx);

    // Subtle cinematic edge vignette so glowing fighters & abilities pop
    const vig = ctx.createRadialGradient(
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.48,
      LOGICAL_HEIGHT * 0.34,
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.5,
      LOGICAL_WIDTH * 0.62
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(4,2,10,0.38)');
    ctx.fillStyle = vig;
    ctx.fillRect(-16, -16, LOGICAL_WIDTH + 32, LOGICAL_HEIGHT + 32);

    if (this.screenFlashAlpha > 0) {
      ctx.fillStyle = this.screenFlashColor;
      ctx.globalAlpha = this.screenFlashAlpha;
      ctx.fillRect(-16, -16, LOGICAL_WIDTH + 32, LOGICAL_HEIGHT + 32);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private renderProjectiles(ctx: CanvasRenderingContext2D) {
    for (const p of this.projectiles) {
      if (p.delayFrames && p.delayFrames > 0) {
        if (p.kind === 'jogoMeteor' || p.kind === 'hanamiRoots' || p.kind === 'gravityCrush') {
          ctx.save();
          const pulse = 0.45 + 0.35 * Math.sin(p.delayFrames * 0.6);
          ctx.globalAlpha = pulse;
          ctx.strokeStyle = p.brightColor;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.ellipse(Math.round(p.x), GROUND_Y - 3, Math.round(p.w * 0.46), 7, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        continue;
      }
      ctx.save();
      const rx = Math.round(p.x);
      const ry = Math.round(p.y);
      const dir = p.vx >= 0 ? 1 : -1;
      const t = p.frame;
      const fadeAlpha = p.life < 8 ? clamp(p.life / 8, 0, 1) : 1;
      ctx.globalAlpha = fadeAlpha;

      if (p.kind === 'beam') {
        const left = p.x - p.w / 2;
        const right = p.x + p.w / 2;
        const startX = dir > 0 ? left : right;
        const headX = dir > 0 ? right : left;
        const hPulse = p.h + Math.sin(t * 0.85) * 6;
        const outerH = hPulse * 1.52;

        // Soft outer energy bloom aura
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const beamGrad = ctx.createLinearGradient(0, p.y - outerH * 0.5, 0, p.y + outerH * 0.5);
        beamGrad.addColorStop(0, 'rgba(0,0,0,0)');
        beamGrad.addColorStop(0.25, p.color);
        beamGrad.addColorStop(0.5, p.brightColor);
        beamGrad.addColorStop(0.75, p.color);
        beamGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.56 * fadeAlpha;
        ctx.fillStyle = beamGrad;
        ctx.fillRect(left, p.y - outerH * 0.5, p.w, outerH);

        // Pulsing outer beam sheath
        ctx.globalAlpha = 0.88;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.roundRect(left, p.y - hPulse * 0.52, p.w, hPulse * 1.04, hPulse * 0.45);
        ctx.fill();

        // Helical swirling energy coils along the beam shaft
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        const segs = Math.max(8, Math.floor(p.w / 10));
        for (let i = 0; i <= segs; i++) {
          const u = i / segs;
          const bx = left + p.w * u;
          const by = p.y + Math.sin(u * Math.PI * 5 - t * 0.65 * dir) * (hPulse * 0.42);
          if (i === 0) ctx.moveTo(bx, by);
          else ctx.lineTo(bx, by);
        }
        ctx.stroke();

        // Crisp white-hot beam core
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(left, p.y - hPulse * 0.24, p.w, hPulse * 0.48, hPulse * 0.24);
        ctx.fill();

        // Trailing shockwave rings
        ctx.strokeStyle = p.brightColor;
        ctx.lineWidth = 2;
        for (let r = 0; r < 3; r++) {
          const u = ((t * 0.08 + r * 0.34) % 1);
          const ringX = startX + (headX - startX) * u;
          ctx.globalAlpha = (1 - u) * 0.8;
          ctx.beginPath();
          ctx.ellipse(ringX, p.y, 4, hPulse * (0.58 + u * 0.22), 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Blazing muzzle flare sphere at origin
        const mR = hPulse * 0.88 + Math.sin(t * 1.2) * 3;
        const mGrad = ctx.createRadialGradient(startX, p.y, 1, startX, p.y, mR);
        mGrad.addColorStop(0, '#ffffff');
        mGrad.addColorStop(0.45, p.brightColor);
        mGrad.addColorStop(0.8, p.color);
        mGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = mGrad;
        ctx.beginPath();
        ctx.arc(startX, p.y, mR, 0, Math.PI * 2);
        ctx.fill();

        // Front impact flare cone
        const hR = hPulse * 0.95;
        const hGrad = ctx.createRadialGradient(headX, p.y, 1, headX, p.y, hR);
        hGrad.addColorStop(0, '#ffffff');
        hGrad.addColorStop(0.5, p.brightColor);
        hGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = hGrad;
        ctx.beginPath();
        ctx.arc(headX, p.y, hR, 0, Math.PI * 2);
        ctx.fill();

        // Yuta Pure Love Beam: pulsing pink-white Rika heart aura flare at muzzle
        if (p.fighterId === 'yuta') {
          ctx.strokeStyle = '#fbcfe8';
          ctx.lineWidth = 2;
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.arc(startX + dir * 8, p.y, hPulse * 0.72 + Math.sin(t * 0.8) * 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      } else if (p.kind === 'orb') {
        const r = p.w * 0.52 + Math.sin(t * 0.45) * 2.6;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // Outer radial aura bloom (tighter radius prevents white washout)
        const bloom = ctx.createRadialGradient(rx, ry, r * 0.15, rx, ry, r * 1.38);
        bloom.addColorStop(0, '#ffffff');
        bloom.addColorStop(0.32, p.brightColor);
        bloom.addColorStop(0.68, p.color);
        bloom.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.76 * fadeAlpha;
        ctx.fillStyle = bloom;
        ctx.beginPath();
        ctx.arc(rx, ry, r * 1.38, 0, Math.PI * 2);
        ctx.fill();

        // Tilted gravitational orbit rings
        ctx.strokeStyle = p.brightColor;
        ctx.lineWidth = 1.6;
        for (let k = 0; k < 2; k++) {
          ctx.save();
          ctx.translate(rx, ry);
          ctx.rotate(t * (k === 0 ? 0.14 : -0.11) + k * 1.1);
          ctx.globalAlpha = 0.78;
          ctx.beginPath();
          ctx.ellipse(0, 0, r * 1.45, r * 0.48, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Swirling curved energy filaments around core
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(t * 0.34 * dir);
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          ctx.strokeStyle = i % 2 === 0 ? '#ffffff' : p.brightColor;
          ctx.lineWidth = 1.8;
          ctx.globalAlpha = 0.9;
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.85, 0, 1.35);
          ctx.stroke();
        }
        ctx.restore();

        // Luminous singularity core
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(rx, ry, r * 0.48, 0, Math.PI * 2);
        ctx.fill();

        // Crackling lightning spikes
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.1;
        for (let b = 0; b < 3; b++) {
          const ang = (t * 0.6 + b * 2.1) % (Math.PI * 2);
          const x1 = rx + Math.cos(ang) * r * 0.55;
          const y1 = ry + Math.sin(ang) * r * 0.55;
          const xm = rx + Math.cos(ang + 0.18) * r * 1.08;
          const ym = ry + Math.sin(ang - 0.18) * r * 1.08;
          const x2 = rx + Math.cos(ang) * r * 1.55;
          const y2 = ry + Math.sin(ang) * r * 1.55;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(xm, ym);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.restore();
      } else if (p.kind === 'shuriken') {
        const outerR = Math.max(p.w, p.h) * 0.68;
        ctx.save();
        ctx.translate(rx, ry);
        ctx.globalCompositeOperation = 'lighter';

        // Translucent outer cyclone vortex disc
        const discGrad = ctx.createRadialGradient(0, 0, outerR * 0.18, 0, 0, outerR * 1.25);
        discGrad.addColorStop(0, '#ffffff');
        discGrad.addColorStop(0.42, p.brightColor);
        discGrad.addColorStop(0.75, p.color);
        discGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = discGrad;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.arc(0, 0, outerR * 1.25, 0, Math.PI * 2);
        ctx.fill();

        // Spinning 4 curved aerodynamic wind blades
        ctx.rotate(t * 0.58 * dir);
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          ctx.fillStyle = i % 2 === 0 ? p.color : p.brightColor;
          ctx.globalAlpha = 0.94;
          ctx.beginPath();
          ctx.moveTo(4, -2);
          ctx.quadraticCurveTo(outerR * 0.68, -outerR * 0.55, outerR * 1.08, -2);
          ctx.quadraticCurveTo(outerR * 0.56, -4, 4, 3);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(6, -1);
          ctx.quadraticCurveTo(outerR * 0.65, -outerR * 0.42, outerR, -1);
          ctx.stroke();
        }

        // Outer spinning wind ring streaks
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.arc(0, 0, outerR * 0.88, 0.2, 1.8);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, outerR * 0.88, Math.PI + 0.2, Math.PI + 1.8);
        ctx.stroke();

        // High-density swirling Rasengan core
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, outerR * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'fist') {
        const dx = p.x - p.originX;
        const dy = p.y - p.originY;
        const dist = Math.hypot(dx, dy) || 1;
        const ang = Math.atan2(dy, dx);
        const isYuji = p.fighterId === 'yuji';
        const isRedRoc = p.fighterId === 'luffy' && p.w >= 32;

        if (isYuji) {
          // Yuji Divergent Fist: two-phase blue cursed energy -> crimson delayed burst (NO rubber arm!)
          ctx.save();
          ctx.translate(rx, ry);
          ctx.rotate(ang);
          ctx.globalCompositeOperation = 'lighter';
          // Trailing twin cursed energy shock cones
          for (let k = 0; k < 2; k++) {
            const ox = -k * 12;
            ctx.strokeStyle = k === 0 ? '#ef4444' : '#38bdf8';
            ctx.lineWidth = 2.4 - k * 0.6;
            ctx.globalAlpha = 0.85 - k * 0.25;
            ctx.beginPath();
            ctx.moveTo(ox - 10, -14 - k * 3);
            ctx.quadraticCurveTo(ox + 10, 0, ox - 10, 14 + k * 3);
            ctx.stroke();
          }
          const yGlow = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
          yGlow.addColorStop(0, '#ffffff');
          yGlow.addColorStop(0.35, '#38bdf8');
          yGlow.addColorStop(0.75, '#ef4444');
          yGlow.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = yGlow;
          ctx.beginPath();
          ctx.arc(0, 0, 26, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          // Luffy stretched rubber/Haki arm
          ctx.save();
          ctx.translate(p.originX, p.originY);
          ctx.rotate(ang);
          ctx.fillStyle = '#140a0a';
          ctx.beginPath();
          ctx.moveTo(0, isRedRoc ? -7 : -4.5);
          ctx.lineTo(dist, isRedRoc ? -10 : -6.5);
          ctx.lineTo(dist, isRedRoc ? 10 : 6.5);
          ctx.lineTo(0, isRedRoc ? 7 : 4.5);
          ctx.closePath();
          ctx.fill();
          const armGrad = ctx.createLinearGradient(0, 0, dist, 0);
          armGrad.addColorStop(0, '#f2c49e');
          armGrad.addColorStop(0.45, isRedRoc ? '#7f1d1d' : '#d9986c');
          armGrad.addColorStop(0.78, p.color);
          armGrad.addColorStop(1, isRedRoc ? '#18181b' : p.color);
          ctx.fillStyle = armGrad;
          ctx.beginPath();
          ctx.moveTo(0, isRedRoc ? -5 : -2.8);
          ctx.lineTo(dist, isRedRoc ? -7.5 : -4.6);
          ctx.lineTo(dist, isRedRoc ? 7.5 : 4.6);
          ctx.lineTo(0, isRedRoc ? 5 : 2.8);
          ctx.closePath();
          ctx.fill();

          // Sonic air-cone shock rings along arm
          ctx.strokeStyle = isRedRoc ? '#fef08a' : 'rgba(255,255,255,0.75)';
          ctx.lineWidth = isRedRoc ? 2 : 1.4;
          for (let r = 0; r < (isRedRoc ? 3 : 2); r++) {
            const rxPos = dist * (0.34 + r * 0.25 + ((t * 0.05) % 0.14));
            ctx.beginPath();
            ctx.moveTo(rxPos - 6, -10 - r * 3);
            ctx.quadraticCurveTo(rxPos + 5, 0, rxPos - 6, 10 + r * 3);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Fiery / Haki glow behind sculpted knuckle fist
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(ang);
        ctx.globalCompositeOperation = 'lighter';
        const fGlow = ctx.createRadialGradient(0, 0, 2, 0, 0, p.w * (isRedRoc ? 1.25 : 0.95));
        fGlow.addColorStop(0, '#ffffff');
        fGlow.addColorStop(0.35, p.brightColor);
        fGlow.addColorStop(0.7, p.color);
        fGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fGlow;
        ctx.beginPath();
        ctx.arc(0, 0, p.w * (isRedRoc ? 1.25 : 0.95), 0, Math.PI * 2);
        ctx.fill();
        if (isRedRoc) {
          // Magma fire corona tongues around Red Roc fist
          for (let f = 0; f < 5; f++) {
            const fang = (f / 5) * Math.PI * 2 + t * 0.3;
            ctx.strokeStyle = f % 2 === 0 ? '#f97316' : '#fef08a';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(0, 0, p.w * 0.72, fang, fang + 0.7);
            ctx.stroke();
          }
        }
        ctx.restore();

        // Sculpted cel-shaded knuckle fist
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(ang);
        const fw = p.w * 0.56;
        const fh = p.h * 0.56;
        ctx.fillStyle = '#120808';
        ctx.beginPath();
        ctx.roundRect(-fw - 1.5, -fh - 1.5, fw * 2 + 3, fh * 2 + 3, 5);
        ctx.fill();
        ctx.fillStyle = isRedRoc ? '#1c0f13' : p.color;
        ctx.beginPath();
        ctx.roundRect(-fw, -fh, fw * 2, fh * 2, 4);
        ctx.fill();
        // Knuckle sheen highlight
        ctx.fillStyle = p.brightColor;
        ctx.beginPath();
        ctx.roundRect(-fw * 0.35, -fh * 0.72, fw * 1.1, fh * 0.72, 2);
        ctx.fill();
        // Knuckle ridges
        ctx.strokeStyle = 'rgba(15,8,8,0.65)';
        ctx.lineWidth = 1.4;
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.moveTo(fw * 0.3, k * fh * 0.45);
          ctx.lineTo(fw * 0.92, k * fh * 0.45);
          ctx.stroke();
        }
        ctx.restore();
      } else if (p.kind === 'getsuga') {
        const rad = p.h * 0.58;
        ctx.save();
        ctx.translate(rx, ry);
        ctx.scale(dir, 1);

        // Outer shadow glow bloom
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const gGlow = ctx.createRadialGradient(2, 0, rad * 0.25, 2, 0, rad * 1.18);
        gGlow.addColorStop(0, p.color);
        gGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = gGlow;
        ctx.beginPath();
        ctx.arc(0, 0, rad * 1.18, -1.35, 1.35);
        ctx.fill();
        ctx.restore();

        // Dark crimson/ink outer crescent rim
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(-8, 0, rad * 1.06, -1.28, 1.28);
        ctx.arc(-22, 0, rad * 0.98, 1.18, -1.18, true);
        ctx.closePath();
        ctx.fill();

        // Vibrant middle energy arc
        ctx.fillStyle = p.brightColor === '#09090b' ? '#18050d' : p.brightColor;
        ctx.beginPath();
        ctx.arc(-6, 0, rad * 0.94, -1.12, 1.12);
        ctx.arc(-16, 0, rad * 0.88, 1.05, -1.05, true);
        ctx.closePath();
        ctx.fill();

        // Razor white-hot leading edge
        ctx.strokeStyle = p.brightColor === '#09090b' ? '#fda4af' : '#ffffff';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(-6, 0, rad * 0.98, -1.14, 1.14);
        ctx.stroke();

        // Trailing energy streak shreds
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.6;
        for (let s = -2; s <= 2; s++) {
          const sy = s * rad * 0.34;
          const tail = 14 + Math.sin(t * 0.9 + s * 1.7) * 6;
          ctx.globalAlpha = 0.7;
          ctx.beginPath();
          ctx.moveTo(-14, sy);
          ctx.lineTo(-14 - tail, sy * 1.08);
          ctx.stroke();
        }
        // Zoro: swirling emerald-violet King of Hell wind ribbons
        if (p.fighterId === 'zoro') {
          ctx.strokeStyle = '#a855f7';
          ctx.lineWidth = 2;
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.arc(-8, 0, rad * 1.12, -1.0 + Math.sin(t * 0.4) * 0.25, 1.0);
          ctx.stroke();
        }
        // Mahoraga: golden positive-energy 4-point star glint
        if (p.fighterId === 'mahoraga') {
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#fef08a';
          const sx = rad * 0.56;
          ctx.beginPath();
          ctx.moveTo(sx, -12);
          ctx.lineTo(sx + 3, -3);
          ctx.lineTo(sx + 12, 0);
          ctx.lineTo(sx + 3, 3);
          ctx.lineTo(sx, 12);
          ctx.lineTo(sx - 3, 3);
          ctx.lineTo(sx - 12, 0);
          ctx.lineTo(sx - 3, -3);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      } else if (p.kind === 'lightning') {
        // Multi-layered sky-to-ground branching anime lightning pillar
        const jitterSeed = Math.floor(t * 0.65);
        const pseudo = (n: number) => {
          const v = Math.sin(jitterSeed * 12.9898 + n * 78.233) * 43758.5453;
          return v - Math.floor(v);
        };
        const pts: Array<{ x: number; y: number }> = [];
        const steps = 10;
        for (let i = 0; i <= steps; i++) {
          const frac = i / steps;
          const jag = i === 0 || i === steps ? 0 : (pseudo(i + 1) - 0.5) * p.w * 0.9;
          pts.push({ x: rx + jag, y: frac * GROUND_Y });
        }

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // Wide electric column halo
        const colGrad = ctx.createLinearGradient(rx - p.w, 0, rx + p.w, 0);
        colGrad.addColorStop(0, 'rgba(0,0,0,0)');
        colGrad.addColorStop(0.5, p.color);
        colGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.42 * fadeAlpha;
        ctx.fillStyle = colGrad;
        ctx.fillRect(rx - p.w, 0, p.w * 2, GROUND_Y);

        // Main outer jagged bolt
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(4, p.w * 0.42);
        ctx.lineJoin = 'miter';
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
        ctx.stroke();

        // Secondary branching arcs
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = p.brightColor;
        for (let b = 2; b < steps - 1; b += 2) {
          const bp = pts[b];
          const side = b % 4 === 0 ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(bp.x, bp.y);
          ctx.lineTo(bp.x + side * (12 + Math.abs(pseudo(b + 11)) * 14), bp.y + 16);
          ctx.lineTo(bp.x + side * (22 + Math.abs(pseudo(b + 19)) * 18), bp.y + 34);
          ctx.stroke();
        }

        // White-hot inner bolt core
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(2, p.w * 0.16);
        ctx.globalAlpha = 1;
        ctx.beginPath();
        pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
        ctx.stroke();

        // Glowing ground impact crater & burst
        const gGrad = ctx.createRadialGradient(rx, GROUND_Y, 2, rx, GROUND_Y, p.w * 1.45);
        gGrad.addColorStop(0, '#ffffff');
        gGrad.addColorStop(0.45, p.brightColor);
        gGrad.addColorStop(0.75, p.color);
        gGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gGrad;
        ctx.beginPath();
        ctx.ellipse(rx, GROUND_Y, p.w * 1.45, p.w * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();

        // Sasuke Kirin: roaring thunder-dragon head descending through the bolt!
        if (p.fighterId === 'sasuke') {
          const dyHead = Math.min(GROUND_Y - 38, 22 + t * 14);
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = '#e0f2fe';
          ctx.beginPath();
          ctx.moveTo(rx - 22, dyHead - 22);
          ctx.lineTo(rx - 30, dyHead - 40);
          ctx.lineTo(rx - 8, dyHead - 24);
          ctx.lineTo(rx + 8, dyHead - 24);
          ctx.lineTo(rx + 30, dyHead - 40);
          ctx.lineTo(rx + 22, dyHead - 22);
          ctx.lineTo(rx + 24, dyHead + 2);
          ctx.lineTo(rx + 10, dyHead + 26);
          ctx.lineTo(rx, dyHead + 34);
          ctx.lineTo(rx - 10, dyHead + 26);
          ctx.lineTo(rx - 24, dyHead + 2);
          ctx.closePath();
          ctx.fill();
          // Glowing cyan dragon eyes
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(rx - 14, dyHead - 4, 8, 5);
          ctx.fillRect(rx + 6, dyHead - 4, 8, 5);
        }
        // Megumi Nue: swooping winged lightning shikigami bird silhouette!
        if (p.fighterId === 'megumi') {
          const flap = Math.sin(t * 0.9) * 8;
          ctx.globalAlpha = 0.9;
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.moveTo(rx, 46);
          ctx.lineTo(rx - 42, 24 + flap);
          ctx.lineTo(rx - 18, 42);
          ctx.lineTo(rx, 58);
          ctx.lineTo(rx + 18, 42);
          ctx.lineTo(rx + 42, 24 + flap);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(rx - 5, 42, 3, 2);
          ctx.fillRect(rx + 2, 42, 3, 2);
        }
        ctx.restore();
      } else if (p.kind === 'arrow') {
        const hw = p.w * 0.52;
        const hh = p.h * 0.56;
        // Toji Chain of a Thousand Miles: interlocked metallic chain links back to Toji!
        if (p.fighterId === 'toji') {
          const sx = p.originX;
          const sy = p.originY - 26;
          const links = 10;
          ctx.save();
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 2;
          for (let l = 0; l < links; l++) {
            const u = l / links;
            const lx = sx + (rx - sx) * u;
            const ly = sy + (ry - sy) * u;
            ctx.beginPath();
            ctx.ellipse(lx, ly, 4, 2, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.save();
        ctx.translate(rx, ry);
        ctx.scale(dir, 1);
        ctx.globalCompositeOperation = 'lighter';

        // Sleek glowing outer energy trail
        const trail = ctx.createLinearGradient(-hw * 1.6, 0, hw, 0);
        trail.addColorStop(0, 'rgba(0,0,0,0)');
        trail.addColorStop(0.55, p.color);
        trail.addColorStop(1, p.brightColor);
        ctx.fillStyle = trail;
        ctx.beginPath();
        ctx.moveTo(-hw * 1.6, -hh * 0.35);
        ctx.lineTo(hw * 0.7, -hh * 0.55);
        ctx.lineTo(hw * 1.15, 0);
        ctx.lineTo(hw * 0.7, hh * 0.55);
        ctx.lineTo(-hw * 1.6, hh * 0.35);
        ctx.closePath();
        ctx.fill();

        // Razor diamond arrowhead
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(hw * 1.25, 0);
        ctx.lineTo(hw * 0.25, -hh * 0.78);
        ctx.lineTo(hw * 0.48, 0);
        ctx.lineTo(hw * 0.25, hh * 0.78);
        ctx.closePath();
        ctx.fill();

        // Glowing shaft core
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-hw * 1.1, 0);
        ctx.lineTo(hw * 1.15, 0);
        ctx.stroke();

        // Sonic cone ring around shaft
        ctx.strokeStyle = p.brightColor;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(hw * 0.12, 0, 3, hh * 0.85, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'slashWave') {
        const hw = p.w * 0.56;
        const hh = p.h * 0.65;
        ctx.save();
        ctx.translate(rx, ry);
        ctx.scale(dir, 1);

        // Dark outer shadow crescent
        ctx.fillStyle = '#09040a';
        ctx.beginPath();
        ctx.moveTo(-hw * 0.6, -hh);
        ctx.quadraticCurveTo(hw * 1.15, 0, -hw * 0.6, hh);
        ctx.quadraticCurveTo(hw * 0.12, 0, -hw * 0.6, -hh);
        ctx.closePath();
        ctx.fill();

        // Main razor energy wave
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(-hw * 0.45, -hh * 0.9);
        ctx.quadraticCurveTo(hw * 1.05, 0, -hw * 0.45, hh * 0.9);
        ctx.quadraticCurveTo(hw * 0.28, 0, -hw * 0.45, -hh * 0.9);
        ctx.closePath();
        ctx.fill();

        // White-hot leading razor spine
        ctx.strokeStyle = p.brightColor === '#09090b' ? '#fda4af' : '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-hw * 0.35, -hh * 0.85);
        ctx.quadraticCurveTo(hw * 0.98, 0, -hw * 0.35, hh * 0.85);
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'crow') {
        const flap = Math.sin(t * 0.55 + p.id) * 7;
        ctx.save();
        ctx.translate(rx, ry);
        ctx.scale(dir, 1);
        // Subtle dark violet chakra silhouette
        ctx.fillStyle = 'rgba(220, 38, 38, 0.28)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 12, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        // Fanned tail feathers
        ctx.fillStyle = '#09060d';
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(-15, -4);
        ctx.lineTo(-12, 1);
        ctx.lineTo(-15, 5);
        ctx.closePath();
        ctx.fill();
        // Flapping upper & rear wings
        ctx.beginPath();
        ctx.moveTo(-2, -1);
        ctx.quadraticCurveTo(-8, -11 + flap, -13, -6 + flap);
        ctx.quadraticCurveTo(-5, -2 + flap * 0.35, 3, -1);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, 1);
        ctx.quadraticCurveTo(2, -10 - flap * 0.8, -6, -9 - flap * 0.8);
        ctx.quadraticCurveTo(0, -1, 4, 2);
        ctx.closePath();
        ctx.fill();
        // Sleek body & pointed beak
        ctx.beginPath();
        ctx.ellipse(1, 0, 7, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(7, -1);
        ctx.lineTo(13, 0.5);
        ctx.lineTo(7, 2);
        ctx.closePath();
        ctx.fill();
        // Glowing crimson Sharingan eye glint
        ctx.fillStyle = p.brightColor || '#ef4444';
        ctx.beginPath();
        ctx.arc(5.5, -0.6, 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'bajrangFist') {
        // LUFFY BAJRANG GUN: Island-sized Armament Haki giant fist descending out of Gear 5 clouds!
        const dropFrac = clamp((ry + 95) / (GROUND_Y - 36 + 95), 0.12, 1);

        // Dark ominous ground shadow expanding as the colossal fist descends
        ctx.save();
        ctx.fillStyle = `rgba(10, 5, 14, ${0.28 + dropFrac * 0.45})`;
        ctx.beginPath();
        ctx.ellipse(rx, GROUND_Y + 2, 24 + dropFrac * 44, 6 + dropFrac * 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Swirling white-gold Gear 5 storm clouds framing the upper sky
        ctx.save();
        ctx.fillStyle = 'rgba(255, 250, 245, 0.82)';
        for (let c = -3; c <= 3; c++) {
          const cx = rx + c * 26 + Math.sin(t * 0.14 + c) * 4;
          const cy = 10 + Math.abs(c) * 4;
          ctx.beginPath();
          ctx.arc(cx, cy, 20 - Math.abs(c) * 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Colossal Armament Haki forearm descending from the storm clouds
        ctx.save();
        const armW = 68;
        ctx.fillStyle = '#09090b';
        ctx.fillRect(rx - armW / 2 - 3, -20, armW + 6, Math.max(0, ry - 12));
        const bArmGrad = ctx.createLinearGradient(rx - armW / 2, 0, rx + armW / 2, 0);
        bArmGrad.addColorStop(0, '#09090b');
        bArmGrad.addColorStop(0.28, '#27272a');
        bArmGrad.addColorStop(0.55, '#52525b');
        bArmGrad.addColorStop(0.85, '#18181b');
        bArmGrad.addColorStop(1, '#7f1d1d');
        ctx.fillStyle = bArmGrad;
        ctx.fillRect(rx - armW / 2, -20, armW, Math.max(0, ry - 12));
        // Red-gold Conqueror's Haki steam bands around forearm
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.78;
        for (let band = 0; band < 3; band++) {
          const by = ry - 26 - band * 28;
          if (by > -10) {
            ctx.beginPath();
            ctx.moveTo(rx - armW * 0.56, by);
            ctx.quadraticCurveTo(rx, by + 8, rx + armW * 0.56, by);
            ctx.stroke();
          }
        }
        ctx.restore();

        // Red-gold Conqueror's Haki shock aura around the colossal fist
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const fistGlow = ctx.createRadialGradient(rx, ry + 8, 12, rx, ry + 8, 78);
        fistGlow.addColorStop(0, 'rgba(254, 240, 138, 0.75)');
        fistGlow.addColorStop(0.45, 'rgba(239, 68, 68, 0.55)');
        fistGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fistGlow;
        ctx.beginPath();
        ctx.arc(rx, ry + 8, 78, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // MASSIVE SCULPTED BLACK-HAKI GIANT FIST (4 giant curled fingers + thumb + crimson rim!)
        ctx.save();
        ctx.translate(rx, ry);
        // Outer crimson-black rim
        ctx.fillStyle = '#09090b';
        ctx.beginPath();
        ctx.roundRect(-52, -26, 104, 72, 18);
        ctx.fill();
        // Main obsidian fist body
        const fistBodyGrad = ctx.createLinearGradient(-46, -24, 46, 42);
        fistBodyGrad.addColorStop(0, '#3f3f46');
        fistBodyGrad.addColorStop(0.35, '#18181b');
        fistBodyGrad.addColorStop(0.75, '#09090b');
        fistBodyGrad.addColorStop(1, '#7f1d1d');
        ctx.fillStyle = fistBodyGrad;
        ctx.beginPath();
        ctx.roundRect(-48, -22, 96, 64, 15);
        ctx.fill();
        // Glowing red Haki highlight lines across fist knuckles
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.roundRect(-47, -21, 94, 62, 15);
        ctx.stroke();

        // 4 massive curled knuckle fingers facing down
        for (let fIdx = 0; fIdx < 4; fIdx++) {
          const fx = -38 + fIdx * 20;
          ctx.fillStyle = '#27272a';
          ctx.beginPath();
          ctx.roundRect(fx, 8, 17, 30, 6);
          ctx.fill();
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          // Bright metallic knuckle sheen highlight
          ctx.fillStyle = '#fef08a';
          ctx.globalAlpha = 0.72;
          ctx.fillRect(fx + 3, 24, 11, 5);
          ctx.globalAlpha = 1;
        }
        // Tucked thumb
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.roundRect(-50, -2, 22, 34, 8);
        ctx.fill();
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // Crackling red-gold Conqueror's Haki lightning arcs off the giant fist
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.4;
        for (let z = 0; z < 4; z++) {
          const za = (t * 0.4 + z * 1.57) % (Math.PI * 2);
          const x1 = Math.cos(za) * 44;
          const y1 = Math.sin(za) * 28 + 10;
          const xm = Math.cos(za + 0.25) * 62;
          const ym = Math.sin(za - 0.15) * 40 + 10;
          const x2 = Math.cos(za) * 76;
          const y2 = Math.sin(za) * 48 + 10;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(xm, ym);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.restore();

        // Impact ground shockwave & rock debris lines once slammed down
        if (p.impactDone) {
          ctx.save();
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 3;
          ctx.globalAlpha = Math.max(0, p.life / 30);
          ctx.beginPath();
          ctx.ellipse(rx, GROUND_Y, 68 + (24 - p.life) * 2.2, 12, 0, 0, Math.PI * 2);
          ctx.stroke();
          // Ground cracks
          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 2.4;
          for (let cr = -3; cr <= 3; cr++) {
            ctx.beginPath();
            ctx.moveTo(rx + cr * 12, GROUND_Y);
            ctx.lineTo(rx + cr * 22, GROUND_Y + 8 + (cr % 2) * 5);
            ctx.stroke();
          }
          ctx.restore();
        }
      } else if (p.kind === 'meteor') {
        // MADARA TENGAI SHINSEI: Massive blazing craggy meteorite streaking down from the sky!
        const dxM = (p.targetX ?? rx) - p.originX;
        const dyM = (p.targetY ?? ry) - p.originY;
        const mAng = Math.atan2(dyM, dxM);

        // Ground target warning shadow & purple Rinnegan ring
        ctx.save();
        const tx = p.targetX ?? rx;
        const prog = clamp(p.frame / 22, 0, 1);
        ctx.fillStyle = `rgba(20, 6, 32, ${0.22 + prog * 0.45})`;
        ctx.beginPath();
        ctx.ellipse(tx, GROUND_Y + 2, 18 + prog * 36, 5 + prog * 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.ellipse(tx, GROUND_Y + 1, 22 + prog * 38, 6 + prog * 9, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Blazing atmospheric re-entry fireball tail behind meteor
        if (!p.impactDone) {
          ctx.save();
          ctx.translate(rx, ry);
          ctx.rotate(mAng);
          ctx.globalCompositeOperation = 'lighter';
          const tailGrad = ctx.createLinearGradient(-150, 0, 30, 0);
          tailGrad.addColorStop(0, 'rgba(0,0,0,0)');
          tailGrad.addColorStop(0.35, 'rgba(147, 51, 234, 0.55)');
          tailGrad.addColorStop(0.75, 'rgba(249, 115, 22, 0.9)');
          tailGrad.addColorStop(1, '#fef08a');
          ctx.fillStyle = tailGrad;
          ctx.beginPath();
          ctx.moveTo(-148, -14);
          ctx.lineTo(14, -40);
          ctx.lineTo(42, 0);
          ctx.lineTo(14, 40);
          ctx.lineTo(-148, 14);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // Fiery halo around meteor body
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const mGlow = ctx.createRadialGradient(rx, ry, 10, rx, ry, 58);
        mGlow.addColorStop(0, '#fef08a');
        mGlow.addColorStop(0.45, '#f97316');
        mGlow.addColorStop(0.8, 'rgba(147, 51, 234, 0.65)');
        mGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = mGlow;
        ctx.beginPath();
        ctx.arc(rx, ry, 58, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Spinning faceted craggy asteroid rock
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(p.impactDone ? 0.3 : t * 0.08);
        ctx.fillStyle = '#1f1629';
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        const verts = 10;
        const rBase = 34;
        for (let v = 0; v < verts; v++) {
          const va = (v / verts) * Math.PI * 2;
          const vr = rBase + ((v % 3 === 0 ? 5 : v % 2 === 0 ? -4 : 2));
          const vx = Math.cos(va) * vr;
          const vy = Math.sin(va) * vr;
          if (v === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Crater pits
        ctx.fillStyle = '#0f0a17';
        ctx.beginPath(); ctx.arc(-12, -10, 7, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(14, -4, 6, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(-4, 15, 8, 0, Math.PI * 2); ctx.fill();

        // Glowing molten magma & Rinnegan-violet fissures
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-22, 4); ctx.lineTo(-4, -2); ctx.lineTo(12, 10); ctx.lineTo(24, 4);
        ctx.moveTo(-4, -2); ctx.lineTo(2, -24);
        ctx.stroke();
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-18, -14); ctx.lineTo(-2, 4); ctx.lineTo(-10, 22);
        ctx.stroke();
        ctx.restore();

        // Orbiting shattered rock debris chunks
        ctx.save();
        ctx.fillStyle = '#2e213b';
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 1;
        for (let r = 0; r < 4; r++) {
          const ra = t * 0.25 + r * 1.57;
          const rDist = 42 + (p.impactDone ? (26 - p.life) * 1.8 : 0);
          ctx.beginPath();
          ctx.arc(rx + Math.cos(ra) * rDist, ry + Math.sin(ra) * rDist * 0.65, 5 - (r % 2), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();

        // Volcanic blast ring after touchdown
        if (p.impactDone) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = '#fb923c';
          ctx.lineWidth = 4;
          ctx.globalAlpha = Math.max(0, p.life / 26);
          ctx.beginPath();
          ctx.ellipse(tx, GROUND_Y, 44 + (28 - p.life) * 2.5, 16, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else if (p.kind === 'explosionDome') {
        // VEGETA FINAL ATONEMENT: Self-centered expanding golden-violet Hakai dome!
        const radX = p.w * 0.52;
        const radY = p.h * 0.62;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const dGrad = ctx.createRadialGradient(rx, ry, radX * 0.1, rx, ry, radX * 1.05);
        dGrad.addColorStop(0, '#ffffff');
        dGrad.addColorStop(0.32, '#fef08a');
        dGrad.addColorStop(0.68, 'rgba(168, 85, 247, 0.72)');
        dGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.85 * fadeAlpha;
        ctx.fillStyle = dGrad;
        ctx.beginPath();
        ctx.ellipse(rx, GROUND_Y, radX, radY, 0, Math.PI, Math.PI * 2);
        ctx.closePath();
        ctx.fill();
        // Concentric shock rings
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(rx, GROUND_Y, radX, radY, 0, Math.PI, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(rx, GROUND_Y, radX * 0.76, radY * 0.76, 0, Math.PI, Math.PI * 2);
        ctx.stroke();
        // Arcing Hakai lightning tendrils
        for (let a = 0; a < 6; a++) {
          const ang = Math.PI + ((a + 0.5) / 6) * Math.PI + Math.sin(t * 0.4 + a) * 0.1;
          ctx.beginPath();
          ctx.moveTo(rx + Math.cos(ang) * radX * 0.25, GROUND_Y + Math.sin(ang) * radY * 0.25);
          ctx.lineTo(rx + Math.cos(ang + 0.1) * radX * 0.65, GROUND_Y + Math.sin(ang - 0.1) * radY * 0.65);
          ctx.lineTo(rx + Math.cos(ang) * radX * 1.02, GROUND_Y + Math.sin(ang) * radY * 1.02);
          ctx.stroke();
        }
        ctx.restore();
      } else if (p.kind === 'blackFlames') {
        // ITACHI AMATERASU: Rising inextinguishable pitch-black flames with crimson glow!
        ctx.save();
        for (let fl = -3; fl <= 3; fl++) {
          const fx = rx + fl * 7;
          const fh = 50 + Math.sin(t * 0.7 + fl * 1.9) * 18 + (3 - Math.abs(fl)) * 12;
          // Crimson outer flare glow
          ctx.fillStyle = '#dc2626';
          ctx.beginPath();
          ctx.moveTo(fx - 9, GROUND_Y + 2);
          ctx.quadraticCurveTo(fx - 4, GROUND_Y - fh * 0.6, fx + Math.sin(t * 0.5 + fl) * 6, GROUND_Y - fh - 6);
          ctx.quadraticCurveTo(fx + 5, GROUND_Y - fh * 0.6, fx + 9, GROUND_Y + 2);
          ctx.closePath();
          ctx.fill();
          // Pitch-black inextinguishable core
          ctx.fillStyle = '#09090b';
          ctx.beginPath();
          ctx.moveTo(fx - 6, GROUND_Y + 2);
          ctx.quadraticCurveTo(fx - 2, GROUND_Y - fh * 0.55, fx + Math.sin(t * 0.5 + fl) * 4, GROUND_Y - fh);
          ctx.quadraticCurveTo(fx + 3, GROUND_Y - fh * 0.55, fx + 6, GROUND_Y + 2);
          ctx.closePath();
          ctx.fill();
        }
        // Dark base scorch ring
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(rx, GROUND_Y + 1, 28, 6, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'shadowPool') {
        // MEGUMI SHADOW BARRAGE: Dark liquid pool erupting with spiky shadow blades & claws!
        ctx.save();
        // Spreading liquid shadow puddle
        ctx.fillStyle = '#020617';
        ctx.beginPath();
        ctx.ellipse(rx, GROUND_Y + 2, 36 + Math.sin(t * 0.3) * 3, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // Erupting jagged shadow spikes & claws
        const spikeProg = Math.min(1, p.frame / 7);
        for (let s = -2; s <= 2; s++) {
          const sx = rx + s * 11;
          const sh = (46 + (2 - Math.abs(s)) * 18) * spikeProg + Math.sin(t * 0.8 + s) * 6;
          ctx.fillStyle = '#020617';
          ctx.beginPath();
          ctx.moveTo(sx - 7, GROUND_Y + 2);
          ctx.lineTo(sx + s * 2, GROUND_Y - sh);
          ctx.lineTo(sx + 7, GROUND_Y + 2);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
        // Twin glowing cyan shikigami wolf eyes inside the shadows
        ctx.fillStyle = '#7dd3fc';
        ctx.fillRect(rx - 9, GROUND_Y - 26, 5, 3);
        ctx.fillRect(rx + 4, GROUND_Y - 26, 5, 3);
        ctx.restore();
      } else if (p.kind === 'blackFlash') {
        // YUJI BLACK FLASH: Spatial-distortion fractured glass punch shockpoint (NO sky bolt!)
        ctx.save();
        ctx.translate(rx, ry);
        const burst = Math.min(1, p.frame / 6);
        const rOuter = 20 + burst * 40;
        // Pure pitch-black core ring
        ctx.fillStyle = 'rgba(9, 9, 11, 0.9)';
        ctx.beginPath();
        ctx.arc(0, 0, rOuter * 0.42, 0, Math.PI * 2);
        ctx.fill();
        // Jagged radial crimson + black spatial lightning forks!
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2 + (t % 3) * 0.12;
          const x1 = Math.cos(ang) * 8;
          const y1 = Math.sin(ang) * 8;
          const xm = Math.cos(ang + 0.18) * rOuter * 0.68;
          const ym = Math.sin(ang - 0.18) * rOuter * 0.68;
          const x2 = Math.cos(ang) * rOuter * 1.18;
          const y2 = Math.sin(ang) * rOuter * 1.18;
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 4;
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(xm, ym); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(xm, ym); ctx.lineTo(x2, y2); ctx.stroke();
        }
        // Bright impact star core
        ctx.strokeStyle = '#fef2f2';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, rOuter * 0.48, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'wheelJudgment') {
        // MAHORAGA DIVINE JUDGMENT: Giant rotating golden 8-spoke Dharma Wheel + judgment sword beam!
        const wheelY = 58;
        ctx.save();
        ctx.translate(rx, wheelY);
        ctx.rotate(t * 0.16);
        // Golden outer halo
        ctx.globalCompositeOperation = 'lighter';
        const wGlow = ctx.createRadialGradient(0, 0, 8, 0, 0, 48);
        wGlow.addColorStop(0, '#fef08a');
        wGlow.addColorStop(0.55, '#f59e0b');
        wGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = wGlow;
        ctx.beginPath(); ctx.arc(0, 0, 48, 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        // 8 wheel spokes + knob tips
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 4.5;
        ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        for (let s = 0; s < 8; s++) {
          const sa = (s / 8) * Math.PI * 2;
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(sa) * 35, Math.sin(sa) * 35);
          ctx.stroke();
          ctx.fillStyle = '#fef9c3';
          ctx.beginPath();
          ctx.arc(Math.cos(sa) * 35, Math.sin(sa) * 35, 3.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Divine golden sword pillar slamming down after charge beat
        if (p.frame >= 14) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const jGrad = ctx.createLinearGradient(rx - 40, 0, rx + 40, 0);
          jGrad.addColorStop(0, 'rgba(0,0,0,0)');
          jGrad.addColorStop(0.35, '#f59e0b');
          jGrad.addColorStop(0.5, '#ffffff');
          jGrad.addColorStop(0.65, '#f59e0b');
          jGrad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = jGrad;
          ctx.fillRect(rx - 40, wheelY, 80, GROUND_Y - wheelY);
          // Radiant ground cross
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(rx, GROUND_Y, 54, 10, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else if (p.kind === 'flameWall') {
        // MADARA MAJESTIC DESTROYER FLAME: Massive rolling wall of roaring fire!
        ctx.save();
        ctx.translate(rx, GROUND_Y);
        ctx.scale(dir, 1);
        ctx.globalCompositeOperation = 'lighter';
        for (let layer = 0; layer < 3; layer++) {
          const wScale = 1 - layer * 0.22;
          const hScale = 1 - layer * 0.16;
          ctx.fillStyle = layer === 0 ? '#dc2626' : layer === 1 ? '#f97316' : '#fef08a';
          ctx.globalAlpha = layer === 0 ? 0.72 : 0.92;
          ctx.beginPath();
          ctx.moveTo(-36 * wScale, 2);
          for (let i = 0; i <= 5; i++) {
            const x = -30 * wScale + i * 12 * wScale;
            const wave = Math.sin(t * 0.7 + i * 1.4 + layer) * 9;
            const h = (38 + i * 5) * hScale + wave;
            ctx.lineTo(x, -h);
          }
          ctx.quadraticCurveTo(38 * wScale, -18 * hScale, 32 * wScale, 2);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      } else {
        const owner = this.fighters[p.owner];
        drawCustomProjectile(ctx, p, rx, ry, dir, t, owner.x, owner.y);
      }
      ctx.restore();
    }
  }

  private renderParticles(ctx: CanvasRenderingContext2D) {
    for (const p of this.particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.save();
      if (p.kind === 'rain') {
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + 3.5, p.y - 11);
        ctx.stroke();
      } else if (p.kind === 'ring') {
        const progress = 1 - alpha;
        const r = Math.max(2, p.size * progress);
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = alpha * 0.92;
        ctx.lineWidth = Math.max(1, 4 * alpha);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.stroke();
        // Secondary crisp inner echo ring
        if (r > 6) {
          ctx.strokeStyle = '#ffffff';
          ctx.globalAlpha = alpha * 0.55;
          ctx.lineWidth = Math.max(0.8, 1.6 * alpha);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r * 0.82, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (p.kind === 'slashLine') {
        const ang = p.angle ?? 0;
        const len = p.size * (0.45 + 0.55 * alpha);
        const thick = Math.max(0.8, 2.8 * alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate(ang);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = p.color;
        ctx.globalAlpha = alpha;
        // Tapered diamond cross-slash flare
        ctx.beginPath();
        ctx.moveTo(-len, 0);
        ctx.lineTo(0, -thick);
        ctx.lineTo(len, 0);
        ctx.lineTo(0, thick);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'dust') {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = alpha * 0.42;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.2 - alpha * 0.3), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'petal') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.life * 0.08);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = alpha * 0.9;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size * 1.1, p.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Radiant glowing spark / ember with core
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = p.color;
        ctx.globalAlpha = alpha * 0.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 1.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = alpha * 0.95;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.8, p.size * 0.55), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private renderDamagePopups(ctx: CanvasRenderingContext2D) {
    if (this.damagePopups.length === 0) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const dp of this.damagePopups) {
      const progress = 1 - dp.life / dp.maxLife;
      const alpha = progress > 0.65 ? clamp((1 - progress) / 0.35, 0, 1) : 1;
      const popScale = progress < 0.14 ? 1.42 - (progress / 0.14) * 0.42 : 1;
      ctx.save();
      ctx.translate(Math.round(dp.x), Math.round(dp.y));
      ctx.scale(popScale, popScale);
      ctx.globalAlpha = alpha;
      ctx.font = dp.big ? '900 12px "Impact", "Arial Black", sans-serif' : '900 9px "Impact", "Arial Black", sans-serif';
      ctx.lineWidth = dp.big ? 3.2 : 2.5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#09040e';
      ctx.strokeText(dp.text, 0, 0);
      ctx.fillStyle = dp.color;
      ctx.fillText(dp.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  private getFormName(f: FighterRuntime): string {
    if (f.isKlmActive) return 'KURAMA LINK MODE';
    if (f.isPlayingMahoraga) return 'Divine General';
    return f.formLevel === 2 ? f.config.form2.name : f.formLevel === 1 ? f.config.form1.name : 'Base';
  }

  private getFormBuffLabel(f: FighterRuntime): string {
    if (f.adaptBuffFrames > 0) return 'Armor -42%';
    if (f.isKlmActive) return '+35% SPD · +45% DMG';
    if (f.isPlayingMahoraga) return 'G Swap Megumi';
    if (f.formLevel === 2) return f.config.form2.buffTag ?? '';
    if (f.formLevel === 1) return f.config.form1.buffTag ?? '';
    return '';
  }

  private buildAbilities(f: FighterRuntime): AbilityHudState[] {
    const cdMult = this.getCooldownMult(f);
    // Pain (Deva Path) custom 3-form abilities (Base / Six Paths Formation / Nagato Awakening)!
    if (f.config.id === 'pain') {
      if (f.formLevel >= 2) {
        return [
          { key: '1', name: 'Planetary Devastation', shortLabel: 'Chibaku Tensei', roleLabel: 'GRAVITY', cd: f.cdSkill1, maxCd: Math.round(260 * cdMult), ready: f.cdSkill1 <= 0, accent: '#6b21a8', awakened: true },
          { key: '2', name: 'King of Hell: Revival', shortLabel: 'King of Hell', roleLabel: 'HEAL', cd: f.cdSkill2, maxCd: Math.round(340 * cdMult), ready: f.cdSkill2 <= 0, accent: '#22c55e', awakened: true },
          { key: '3', name: 'Asura Laser Cannon', shortLabel: 'Asura Beam', roleLabel: 'BEAM', cd: f.cdSummon, maxCd: Math.round(220 * cdMult), ready: f.cdSummon <= 0, accent: '#d8b4fe', awakened: true },
          { key: '4', name: 'Six Paths Cataclysm', shortLabel: 'Six Paths', roleLabel: 'ULT', cd: f.cdDomain, maxCd: Math.round(450 * cdMult), ready: f.cdDomain <= 0, accent: '#9333ea', awakened: true },
        ];
      }
      if (f.formLevel === 1) {
        return [
          { key: '1', name: 'Asura Missile Barrage', shortLabel: 'Missiles', roleLabel: 'VOLLEY', cd: f.cdSkill1, maxCd: Math.round(185 * cdMult), ready: f.cdSkill1 <= 0, accent: '#f97316', awakened: true },
          { key: '2', name: 'Preta Path Absorption', shortLabel: 'Preta Shield', roleLabel: 'ABSORB', cd: f.cdSkill2, maxCd: Math.round(235 * cdMult), ready: f.cdSkill2 <= 0, accent: '#a855f7', awakened: true },
          { key: '3', name: 'Human Path Soul Rip', shortLabel: 'Soul Rip', roleLabel: 'SEAL', cd: f.cdSummon, maxCd: Math.round(245 * cdMult), ready: f.cdSummon <= 0, accent: '#c084fc', awakened: true },
          { key: '4', name: 'Super Almighty Push', shortLabel: 'Super Push', roleLabel: 'ULT', cd: f.cdDomain, maxCd: Math.round(340 * cdMult), ready: f.cdDomain <= 0, accent: '#e9d5ff', awakened: true },
        ];
      }
    }
    // Kaguya Otsutsuki custom 3-form abilities (Base / Amenominaka / Rabbit Goddess)!
    if (f.config.id === 'kaguya') {
      if (f.formLevel >= 2) {
        return [
          { key: '1', name: 'God Tree Root Apocalypse', shortLabel: 'God Tree', roleLabel: 'DRAIN', cd: f.cdSkill1, maxCd: Math.round(240 * cdMult), ready: f.cdSkill1 <= 0, accent: '#a855f7', awakened: true },
          { key: '2', name: 'Dimensional Bone Storm', shortLabel: 'Bone Storm', roleLabel: 'CROSS', cd: f.cdSkill2, maxCd: Math.round(215 * cdMult), ready: f.cdSkill2 <= 0, accent: '#e2e8f0', awakened: true },
          { key: '3', name: 'Infinite Tsukuyomi', shortLabel: 'Tsukuyomi', roleLabel: 'STUN', cd: f.cdSummon, maxCd: Math.round(440 * cdMult), ready: f.cdSummon <= 0, accent: '#ef4444', awakened: true },
          { key: '4', name: 'Expansive Truth-Seeking Orb', shortLabel: 'Expansive TSO', roleLabel: 'ULT', cd: f.cdDomain, maxCd: Math.round(450 * cdMult), ready: f.cdDomain <= 0, accent: '#f43f5e', awakened: true },
        ];
      }
      if (f.formLevel === 1) {
        return [
          { key: '1', name: 'Eighty Gods Vacuum Attack', shortLabel: 'Vacuum Fists', roleLabel: 'BARRAGE', cd: f.cdSkill1, maxCd: Math.round(210 * cdMult), ready: f.cdSkill1 <= 0, accent: '#c084fc', awakened: true },
          { key: '2', name: 'Ice World: Freezing Prison', shortLabel: 'Ice World', roleLabel: 'FREEZE', cd: f.cdSkill2, maxCd: Math.round(230 * cdMult), ready: f.cdSkill2 <= 0, accent: '#38bdf8', awakened: true },
          { key: '3', name: 'Lava World: Magma Eruption', shortLabel: 'Lava World', roleLabel: 'BURN', cd: f.cdSummon, maxCd: Math.round(250 * cdMult), ready: f.cdSummon <= 0, accent: '#f97316', awakened: true },
          { key: '4', name: 'Gravity Dimension Crush', shortLabel: 'Gravity Pin', roleLabel: 'ULT', cd: f.cdDomain, maxCd: Math.round(330 * cdMult), ready: f.cdDomain <= 0, accent: '#f43f5e', awakened: true },
        ];
      }
      return [
        { key: '1', name: 'All-Killing Ash Bones', shortLabel: 'Ash Bones', roleLabel: 'PIERCE', cd: f.cdSkill1, maxCd: Math.round(170 * cdMult), ready: f.cdSkill1 <= 0, accent: '#cbd5e1', awakened: false },
        { key: '2', name: 'Byakugan Chakra Pulse', shortLabel: 'Byakugan', roleLabel: 'STUN', cd: f.cdSkill2, maxCd: Math.round(185 * cdMult), ready: f.cdSkill2 <= 0, accent: '#e9d5ff', awakened: false },
        { key: '3', name: 'Hair Needle Barrage', shortLabel: 'Hair Needles', roleLabel: 'CONE', cd: f.cdSummon, maxCd: Math.round(190 * cdMult), ready: f.cdSummon <= 0, accent: '#f8fafc', awakened: false },
        { key: '4', name: 'Yomotsu Hirasaka Portal', shortLabel: 'Portal Ambush', roleLabel: 'TP', cd: f.cdDomain, maxCd: Math.round(230 * cdMult), ready: f.cdDomain <= 0, accent: '#a855f7', awakened: false },
      ];
    }

    // Kenjaku custom 3-form abilities (Base / Anti-Gravity System / Womb Profusion)!
    if (f.config.id === 'kenjaku') {
      if (f.formLevel >= 2) {
        return [
          {
            key: '1',
            name: 'Maximum: Uzumaki',
            shortLabel: 'Uzumaki',
            roleLabel: 'BEAM',
            cd: f.cdSkill1,
            maxCd: Math.round(295 * cdMult),
            ready: f.cdSkill1 <= 0,
            accent: '#ef4444',
            awakened: true,
          },
          {
            key: '2',
            name: 'Mini Uzumaki Counter',
            shortLabel: 'Mini Uzumaki',
            roleLabel: 'BLAST',
            cd: f.cdSkill2,
            maxCd: Math.round(180 * cdMult),
            ready: f.cdSkill2 <= 0,
            accent: '#f87171',
            awakened: true,
          },
          {
            key: '3',
            name: 'Womb Profusion',
            shortLabel: 'Womb Domain',
            roleLabel: 'DOMAIN',
            cd: f.cdSummon,
            maxCd: Math.round(460 * cdMult),
            ready: f.cdSummon <= 0,
            accent: '#991b1b',
            awakened: true,
          },
          {
            key: '4',
            name: "Tengen's Barrier Shatter",
            shortLabel: 'Barrier Shatter',
            roleLabel: 'ULT',
            cd: f.cdDomain,
            maxCd: Math.round(420 * cdMult),
            ready: f.cdDomain <= 0,
            accent: '#fca5a5',
            awakened: true,
          },
        ];
      }
      if (f.formLevel === 1) {
        return [
          {
            key: '1',
            name: 'Gravity Crush',
            shortLabel: 'Gravity Crush',
            roleLabel: 'SLAM',
            cd: f.cdSkill1,
            maxCd: Math.round(215 * cdMult),
            ready: f.cdSkill1 <= 0,
            accent: '#a855f7',
            awakened: true,
          },
          {
            key: '2',
            name: 'Special Grade: Ganesha',
            shortLabel: 'Ganesha',
            roleLabel: 'PUSH',
            cd: f.cdSkill2,
            maxCd: Math.round(235 * cdMult),
            ready: f.cdSkill2 <= 0,
            accent: '#c084fc',
            awakened: true,
          },
          {
            key: '3',
            name: 'Cursed Spirit Barrage',
            shortLabel: 'Spirit Barrage',
            roleLabel: 'RAPID',
            cd: f.cdSummon,
            maxCd: Math.round(205 * cdMult),
            ready: f.cdSummon <= 0,
            accent: '#7e22ce',
            awakened: true,
          },
          {
            key: '4',
            name: 'Reverse Cursed Technique',
            shortLabel: 'RCT Heal',
            roleLabel: 'HEAL',
            cd: f.cdDomain,
            maxCd: Math.round(340 * cdMult),
            ready: f.cdDomain <= 0,
            accent: '#22d3ee',
            awakened: true,
          },
        ];
      }
      return [
        {
          key: '1',
          name: 'Cursed Spirit Swarm',
          shortLabel: 'Spirit Swarm',
          roleLabel: 'WAVE',
          cd: f.cdSkill1,
          maxCd: Math.round(185 * cdMult),
          ready: f.cdSkill1 <= 0,
          accent: '#a855f7',
        },
        {
          key: '2',
          name: 'Playful Cloud Strike',
          shortLabel: 'Playful Cloud',
          roleLabel: '3-HIT',
          cd: f.cdSkill2,
          maxCd: Math.round(175 * cdMult),
          ready: f.cdSkill2 <= 0,
          accent: '#dc2626',
        },
        {
          key: '3',
          name: 'Centipede Trap',
          shortLabel: 'Centipede',
          roleLabel: 'TRAP',
          cd: f.cdSummon,
          maxCd: Math.round(240 * cdMult),
          ready: f.cdSummon <= 0,
          accent: '#7e22ce',
        },
        {
          key: '4',
          name: 'Cursed Energy Reinforcement',
          shortLabel: 'Palm Dash',
          roleLabel: 'BREAK',
          cd: f.cdDomain,
          maxCd: Math.round(240 * cdMult),
          ready: f.cdDomain <= 0,
          accent: '#c084fc',
        },
      ];
    }

    // Kurama Link Mode (LV 15 Naruto Form) replaces the 4 standard abilities!
    if (f.isKlmActive && f.config.id === 'naruto') {
      return [
        {
          key: '1',
          name: 'Chakra Claw Rush',
          shortLabel: 'Claw Rush',
          roleLabel: 'KLM 1',
          cd: f.cdSkill1,
          maxCd: Math.round(135 * cdMult),
          ready: f.cdSkill1 <= 0,
          accent: '#facc15',
          awakened: true,
        },
        {
          key: '2',
          name: 'Mini Tailed Beast Bomb',
          shortLabel: 'Bijuu Bomb',
          roleLabel: 'KLM 2',
          cd: f.cdSkill2,
          maxCd: Math.round(190 * cdMult),
          ready: f.cdSkill2 <= 0,
          accent: '#c084fc',
          awakened: true,
        },
        {
          key: '3',
          name: 'Planetary Rasengan',
          shortLabel: 'Planetary',
          roleLabel: 'KLM 3',
          cd: f.cdSummon,
          maxCd: Math.round(250 * cdMult),
          ready: f.cdSummon <= 0,
          accent: '#38bdf8',
          awakened: true,
        },
        {
          key: '4',
          name: 'Kurama Avatar Roar',
          shortLabel: 'Avatar Roar',
          roleLabel: 'KLM ULT',
          cd: f.cdDomain,
          maxCd: Math.round(420 * cdMult),
          ready: f.cdDomain <= 0,
          accent: '#f97316',
          awakened: true,
        },
      ];
    }

    if (f.visualVariant === 'mahito_boss') {
      return [
        {
          key: '1',
          name: 'Soul Multiplicity: Blade-Arm Flurry',
          shortLabel: 'Blade Dash',
          roleLabel: 'SKILL 1',
          cd: f.cdSkill1,
          maxCd: 125,
          ready: f.cdSkill1 <= 0,
          accent: '#e879f9',
          awakened: true,
        },
        {
          key: '2',
          name: 'Body Repel',
          shortLabel: 'Body Repel',
          roleLabel: 'SKILL 2',
          cd: f.cdSkill2,
          maxCd: 155,
          ready: f.cdSkill2 <= 0,
          accent: '#c084fc',
          awakened: true,
        },
        {
          key: '3',
          name: 'Idle Transfiguration',
          shortLabel: 'Transfigure',
          roleLabel: 'SUMMON',
          cd: f.cdSummon,
          maxCd: 280,
          ready: f.cdSummon <= 0,
          accent: '#a855f7',
          active: this.raidMinions.some((m) => m.hp > 0),
          awakened: true,
        },
        {
          key: '4',
          name: 'Self-Embodiment of Perfection',
          shortLabel: 'Self-Embod.',
          roleLabel: 'DOMAIN',
          cd: f.cdDomain,
          maxCd: 520,
          ready: f.cdDomain <= 0,
          accent: '#c084fc',
          active: this.activeDomain?.owner === f.slot,
          awakened: true,
        },
      ];
    }

    const c = f.config;
    const awk = this.usesAwakenedKit(f);
    const kit = getAwakenedKit(c.id, f.formLevel);
    const s1 = awk ? kit.skill1 : null;
    const s2 = awk ? kit.skill2 : null;
    const s3 = awk && c.id !== 'mahoraga' ? kit.skill3 : null;
    return [
      {
        key: '1',
        name: s1 ? s1.name : c.skill1.name,
        shortLabel: s1 ? s1.shortLabel : c.skill1.shortLabel,
        roleLabel: s1 ? s1.roleLabel : 'SKILL 1',
        cd: f.cdSkill1,
        maxCd: Math.round((s1 ? s1.cooldownFrames : c.skill1.cooldownFrames) * cdMult),
        ready: f.cdSkill1 <= 0,
        accent: s1 ? (f.formLevel === 2 ? c.form2.auraColor : s1.accent) : c.skill1.accent,
        awakened: Boolean(s1),
      },
      {
        key: '2',
        name: s2 ? s2.name : c.skill2.name,
        shortLabel: s2 ? s2.shortLabel : c.skill2.shortLabel,
        roleLabel: s2 ? s2.roleLabel : 'SKILL 2',
        cd: f.cdSkill2,
        maxCd: Math.round((s2 ? s2.cooldownFrames : c.skill2.cooldownFrames) * cdMult),
        ready: f.cdSkill2 <= 0,
        accent: s2 ? (f.formLevel === 2 ? c.form2.auraColor : s2.accent) : c.skill2.accent,
        awakened: Boolean(s2),
      },
      {
        key: '3',
        name: s3 ? s3.name : c.summon.name,
        shortLabel: s3 ? s3.shortLabel : c.summon.shortLabel,
        roleLabel: s3 ? s3.roleLabel : (c.summon.roleLabel ?? 'SUMMON'),
        cd: f.cdSummon,
        maxCd: Math.round((s3 ? s3.cooldownFrames : c.summon.cooldownFrames) * cdMult),
        ready: f.cdSummon <= 0,
        accent: s3 ? (f.formLevel === 2 ? c.form2.auraColor : s3.accent) : c.summon.color,
        active:
          c.summon.behavior === 'adapt' || c.id === 'mahoraga'
            ? f.adaptBuffFrames > 0
            : this.summons.some((s) => s.owner === f.slot),
        awakened: Boolean(s3),
      },
      {
        key: '4',
        name: this.getEffectiveDomain(f).name,
        shortLabel: this.getEffectiveDomain(f).shortLabel,
        roleLabel:
          this.getEffectiveDomain(f).roleLabel ??
          (this.getEffectiveDomain(f).isDomain ? 'DOMAIN' : 'ULTIMATE'),
        cd: f.cdDomain,
        maxCd: Math.round(this.getEffectiveDomain(f).cooldownFrames * cdMult),
        ready: f.cdDomain <= 0,
        accent: this.getEffectiveDomain(f).accent,
        active: this.activeDomain?.owner === f.slot,
        awakened: f.formLevel > 0,
      },
    ];
  }

  private buildDomainClashHud(): DomainClashHud | null {
    const dc = this.domainClash;
    if (!dc) return null;
    const f0 = this.fighters[0];
    const f1 = this.fighters[1];
    const d0 = this.getEffectiveDomain(f0);
    const d1 = this.getEffectiveDomain(f1);
    const t = dc.elapsedSec;
    const introBeat = dc.lastBeat;
    const montageSide: 0 | 1 = Math.floor(t * 4.5) % 2 === 0 ? 0 : 1;
    let countdownLabel = 'SPAM!';
    if (dc.phase === 'INTRO') {
      if (introBeat === 'BLACKOUT') countdownLabel = '領域展開';
      else if (introBeat === 'P1_EYES' || introBeat === 'P1_POSE') countdownLabel = d0.name.toUpperCase();
      else if (introBeat === 'P2_EYES' || introBeat === 'P2_POSE') countdownLabel = d1.name.toUpperCase();
      else if (introBeat === 'MONTAGE') countdownLabel = 'RYŌIKI TENKAI';
      else if (introBeat === 'DROP') countdownLabel = 'GET READY!';
      else {
        if (t < 19.9) countdownLabel = '3';
        else if (t < 20.6) countdownLabel = '2';
        else if (t < 21.3) countdownLabel = '1';
        else countdownLabel = 'SPAM!';
      }
    } else if (dc.phase === 'RESOLVE') {
      countdownLabel = dc.winner === 0 ? `${f0.config.name} WINS!` : `${f1.config.name} WINS!`;
    }
    return {
      phase: dc.phase,
      introBeat,
      montageSide,
      introElapsedSec: t,
      frame: dc.frame,
      p1Id: f0.config.id,
      p1Name: f0.config.name,
      p1Domain: d0.name,
      p1DomainKind: d0.kind,
      p1Accent: d0.accent,
      p1Bright: d0.bright,
      p1Clicks: dc.p1Clicks,
      p2Id: f1.config.id,
      p2Name: f1.config.name,
      p2Domain: d1.name,
      p2DomainKind: d1.kind,
      p2Accent: d1.accent,
      p2Bright: d1.bright,
      p2Clicks: dc.p2Clicks,
      meter: Math.round(dc.meter),
      countdownLabel,
      remainingSec: Math.max(0, Math.ceil(dc.mashFramesLeft / 6) / 10),
      winner: dc.winner,
    };
  }

  private pushHud(force: boolean) {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 50) return;
    this.lastHudPush = now;
    this.onHudUpdate(this.buildHudSnapshot());
  }

  private buildHudSnapshot(): HudSnapshot {
    const f0 = this.fighters[0];
    const f1 = this.fighters[1];
    const hasExtraForm0 = this.hasKlmFormAvailable(f0);
    const nextReady =
      (f0.formLevel === 0 && f0.awaken >= 50) ||
      (f0.formLevel === 1 && f0.awaken >= 100) ||
      (f0.formLevel === 2 && hasExtraForm0 && f0.awaken >= 100);
    const bypassLvl = this.mode === 'TRAINING';
    const req1 = getForm1UnlockLevel(f0.config.id);
    const req2 = getForm2UnlockLevel(f0.config.id);
    const formLockedLevel =
      !bypassLvl && f0.formLevel === 0 && f0.level < req1
        ? req1
        : !bypassLvl && f0.formLevel === 1 && f0.level < req2
          ? req2
          : null;
    const nextName =
      f0.formLevel === 0
        ? f0.config.form1.shortLabel
        : f0.formLevel === 1
          ? f0.config.form2.shortLabel
          : f0.formLevel === 2 && hasExtraForm0
            ? 'KLM'
            : 'MAX';
    const extraCfg = f0.extraAbility ? EXTRA_ABILITIES[f0.extraAbility] : null;
    const extraHud: AbilityHudState | null = extraCfg
      ? {
          key: '5',
          name: extraCfg.name,
          shortLabel: extraCfg.shortLabel,
          roleLabel: extraCfg.kind === 'form' ? 'FORM' : 'EXTRA',
          cd: f0.cdExtra,
          maxCd: Math.max(1, Math.round(extraCfg.cooldownFrames * this.getCooldownMult(f0))),
          ready: extraCfg.kind === 'form' ? false : f0.cdExtra <= 0,
          accent: extraCfg.brightColor,
          active:
            extraCfg.kind === 'form'
              ? Boolean(f0.isKlmActive)
              : this.summons.some((s) => s.owner === f0.slot && s.isExtraSummon),
          awakened: true,
        }
      : null;

    const buildBadges = (f: FighterRuntime) => {
      const list: Array<{ label: string; color: string; bg: string }> = [];
      if (this.activeDomain && this.activeDomain.owner !== f.slot) {
        if (this.activeDomain.kind === 'void') {
          list.push({ label: 'VOID LOCKED', color: '#e0f2fe', bg: 'rgba(2,132,199,0.85)' });
          list.push({ label: 'BUFFS OFF', color: '#f5d0fe', bg: 'rgba(126,34,206,0.85)' });
        } else if (this.activeDomain.kind === 'tsukuyomi') {
          list.push({ label: 'GENJUTSU', color: '#fecaca', bg: 'rgba(153,27,27,0.85)' });
          list.push({ label: 'BUFFS OFF', color: '#f5d0fe', bg: 'rgba(126,34,206,0.85)' });
        } else if (this.activeDomain.kind === 'shadow_garden') {
          list.push({ label: 'SHADOW SLOW', color: '#bae6fd', bg: 'rgba(15,23,42,0.9)' });
        } else if (this.activeDomain.kind === 'monarch_domain') {
          list.push({ label: 'SHADOW DRAIN', color: '#e9d5ff', bg: 'rgba(46,16,101,0.92)' });
        } else if (this.activeDomain.kind === 'benevolent_shrine') {
          list.push({ label: 'ANTI-HEAL', color: '#fde68a', bg: 'rgba(120,53,15,0.88)' });
        } else if (this.activeDomain.kind === 'womb_profusion') {
          list.push({ label: 'GRAVITY CRUSH', color: '#fecdd3', bg: 'rgba(136,19,55,0.92)' });
        } else if (this.activeDomain.kind === 'self_embodiment') {
          list.push({ label: 'SOUL LOCKED', color: '#f5d0fe', bg: 'rgba(88,28,135,0.92)' });
        }
      }
      if (f.counterFrames > 0) {
        list.push({ label: 'COUNTER', color: '#e0f2fe', bg: 'rgba(14,116,144,0.9)' });
      }
      if (f.burnFrames > 0) {
        list.push({ label: 'BURNING', color: '#ffedd5', bg: 'rgba(154,52,18,0.92)' });
      }
      if (f.groundStunFrames > 0) {
        list.push({ label: 'STUNNED', color: '#fef08a', bg: 'rgba(133,77,14,0.92)' });
      }
      if (f.guardBrokenFrames > 0) {
        list.push({ label: 'GUARD BROKEN', color: '#ffe4e6', bg: 'rgba(190,18,60,0.9)' });
      }
      if (f.adaptBuffFrames > 0 && !this.isBuffsNullified(f)) {
        list.push({ label: 'ADAPT ARMOR', color: '#fef08a', bg: 'rgba(113,63,18,0.88)' });
      }
      return list;
    };

    return {
      p1: {
        id: f0.config.id,
        name: f0.config.name,
        series: f0.config.series,
        formLevel: f0.formLevel,
        formName: this.getFormName(f0),
        formBuffLabel: this.getFormBuffLabel(f0),
        hp: f0.hp,
        displayHp: f0.displayHp,
        maxHp: f0.maxHpCurrent,
        awaken: Math.floor(f0.awaken),
        wins: f0.wins,
        combo: f0.comboCount,
        comboDamage: f0.comboDamage,
        guardPct: Math.round(f0.guardHp),
        level: f0.level,
        title: f0.title ?? null,
        formLockedLevel,
        statusBadges: buildBadges(f0),
        accent: f0.isKlmActive ? '#facc15' : f0.config.palette.accent,
        nextFormReady: nextReady && formLockedLevel === null,
        nextFormName: nextName,
        isMahoragaSwapReady: false,
        isPlayingMahoraga: false,
        isKlmActive: Boolean(f0.isKlmActive),
        hasExtraForm: hasExtraForm0,
        abilities: this.buildAbilities(f0),
        extra: extraHud,
      },
      p2: {
        id: f1.config.id,
        name: f1.config.name,
        series: f1.config.series,
        formLevel: f1.formLevel,
        formName: this.getFormName(f1),
        formBuffLabel: this.getFormBuffLabel(f1),
        hp: f1.hp,
        displayHp: f1.displayHp,
        maxHp: f1.maxHpCurrent,
        awaken: Math.floor(f1.awaken),
        wins: f1.wins,
        combo: f1.comboCount,
        comboDamage: f1.comboDamage,
        guardPct: Math.round(f1.guardHp),
        level: f1.level,
        title: f1.title ?? null,
        visualVariant: f1.visualVariant,
        statusBadges: buildBadges(f1),
        accent: f1.config.palette.accent,
      },
      timer: Math.ceil(this.roundTimerFrames / 60),
      roundNumber: this.roundNumber,
      phase: this.phase,
      activeDomain: this.activeDomain
        ? {
            name: this.activeDomain.name,
            effectLabel: this.activeDomain.effectLabel,
            accent: this.activeDomain.accent,
            remainingSec: Math.ceil(this.activeDomain.timer / 60),
            ownerName: this.fighters[this.activeDomain.owner].config.name,
          }
        : null,
      activeSummons: this.summons.map((s) => ({
        name: s.name,
        owner: s.owner,
        color: s.color,
        pct: Math.round((s.life / s.maxLife) * 100),
      })),
      callout: this.callout,
      cutIn: this.cutIn,
      domainClash: this.buildDomainClashHud(),
      beamClash: this.beamClash
        ? {
            phase: this.beamClash.phase,
            p1Id: this.fighters[0].config.id,
            p1Name: this.fighters[0].config.name,
            p1BeamName: this.beamClash.p1BeamName,
            p1Color: this.beamClash.p1Color,
            p1Bright: this.beamClash.p1Bright,
            p1Taps: this.beamClash.p1Taps,
            p2Id: this.fighters[1].config.id,
            p2Name: this.fighters[1].config.name,
            p2BeamName: this.beamClash.p2BeamName,
            p2Color: this.beamClash.p2Color,
            p2Bright: this.beamClash.p2Bright,
            p2Taps: this.beamClash.p2Taps,
            meter: this.beamClash.meter,
            remainingSec: Math.max(0, Number((this.beamClash.timer / 60).toFixed(1))),
            collisionX: this.beamClash.collisionX,
            collisionY: this.beamClash.collisionY,
            winner: this.beamClash.winner,
          }
        : null,
      matchWinner: this.matchWinner,
      isTraining: this.mode === 'TRAINING',
      dummyBehavior: this.mode === 'TRAINING' ? this.trainingConfig.dummyBehavior : undefined,
      raid:
        this.mode === 'RAID'
          ? {
              raidId: this.raidId,
              phase: this.raidPhase,
              bossName: this.getRaidBossDisplayName(),
              partySize: 1 + this.raidAllies.length,
              allies: this.raidAllies.map((a) => ({
                slot: a.slot,
                name: a.name,
                fighterId: a.fighter.config.id,
                hp: Math.max(0, Math.round(a.fighter.hp)),
                maxHp: Math.round(a.fighter.maxHpCurrent),
                ko: a.fighter.hp <= 0,
              })),
            }
          : null,
      matchStats: null,
    };
  }

  private getRaidBossDisplayName(): string {
    if (this.raidId === 'destruction_of_konoha') {
      if (this.raidPhase === 1) {
        const asura = this.raidMinions.find((m) => m.kind === 'asura_path');
        const animal = this.raidMinions.find((m) => m.kind === 'animal_path');
        const aHp = asura ? Math.max(0, Math.round(asura.hp)) : 0;
        const nHp = animal ? Math.max(0, Math.round(animal.hp)) : 0;
        return `P1: ASURA ${aHp} · ANIMAL ${nHp}`;
      }
      if (this.raidPhase === 2) return 'P2: DEVA PATH PAIN';
      return 'P3: EMACIATED NAGATO';
    }
    if (this.raidId === 'final_valley') {
      return this.raidPhase === 1 ? 'P1: TEN-TAILS MADARA' : 'P2: SUSANOO-CLOAKED KURAMA';
    }
    if (this.raidId === 'rabbit_goddess') {
      if (this.raidPhase === 1) {
        const wz = this.raidMinions.filter((m) => m.hp > 0).length;
        return `P1: BLACK ZETSU · ${wz} WHITE ZETSU`;
      }
      if (this.raidPhase === 2) return 'P2: KAGUYA OTSUTSUKI (DIMENSIONS)';
      return 'P3: RABBIT TAILED BEAST';
    }
    if (this.raidId === 'shibuya_incident') {
      if (this.raidPhase === 1) {
        const jogo = this.raidMinions.find((m) => m.kind === 'jogo');
        const hanami = this.raidMinions.find((m) => m.kind === 'hanami');
        const jHp = jogo ? Math.max(0, Math.round(jogo.hp)) : 0;
        const hHp = hanami ? Math.max(0, Math.round(hanami.hp)) : 0;
        return `P1: JOGO ${jHp} · HANAMI ${hHp}`;
      }
      if (this.raidPhase === 2) {
        return 'P2: MAHITO (IDLE TRANSFIGURATION)';
      }
      return 'P3: KENJAKU (PSEUDO-GETO)';
    }
    if (this.raidId === 'arising_igris') {
      if (this.raidPhase === 1) {
        const alive = this.raidMinions.filter((m) => m.hp > 0).length;
        return `CASTLE KNIGHTS (${alive} LEFT)`;
      }
      return 'COMMANDER IGRIS (BLOOD-RED)';
    }
    if (this.raidId === 'taming_kurama') {
      return this.raidPhase === 1 ? 'DARK NARUTO (SHADOW)' : 'KURAMA (NINE-TAILS)';
    }
    return this.raidPhase === 1 ? 'MEGUMI (RAID BOSS)' : 'MAHORAGA (DIVINE GENERAL)';
  }

  private buildGuestHudSnapshot(hostHud: HudSnapshot): HudSnapshot {
    const isRaid = Boolean(hostHud.raid);
    let me: FighterRuntime;
    let opp: FighterRuntime;
    if (isRaid && this.guestViewSlot > 0) {
      const allyView = this.raidAllySnapViews.find((a) => a.slot === this.guestViewSlot);
      me = allyView ? allyView.fighter : this.fighters[0];
      opp = this.fighters[1];
    } else {
      me = this.guestViewSlot === 1 ? this.fighters[1] : this.fighters[0];
      opp = this.guestViewSlot === 1 ? this.fighters[0] : this.fighters[1];
    }

    const hasExtraFormMe = this.hasKlmFormAvailable(me);
    const nextReady =
      (me.formLevel === 0 && me.awaken >= 50) ||
      (me.formLevel === 1 && me.awaken >= 100) ||
      (me.formLevel === 2 && hasExtraFormMe && me.awaken >= 100);
    const req1Me = getForm1UnlockLevel(me.config.id);
    const req2Me = getForm2UnlockLevel(me.config.id);
    const formLockedLevel =
      me.formLevel === 0 && me.level < req1Me
        ? req1Me
        : me.formLevel === 1 && me.level < req2Me
          ? req2Me
          : null;
    const nextName =
      me.formLevel === 0
        ? me.config.form1.shortLabel
        : me.formLevel === 1
          ? me.config.form2.shortLabel
          : me.formLevel === 2 && hasExtraFormMe
            ? 'KLM'
            : 'MAX';
    const extraCfg = me.extraAbility ? EXTRA_ABILITIES[me.extraAbility] : null;
    const extraHud: AbilityHudState | null = extraCfg
      ? {
          key: '5',
          name: extraCfg.name,
          shortLabel: extraCfg.shortLabel,
          roleLabel: extraCfg.kind === 'form' ? 'FORM' : 'EXTRA',
          cd: me.cdExtra,
          maxCd: Math.max(1, Math.round(extraCfg.cooldownFrames * this.getCooldownMult(me))),
          ready: extraCfg.kind === 'form' ? false : me.cdExtra <= 0,
          accent: extraCfg.brightColor,
          active:
            extraCfg.kind === 'form'
              ? Boolean(me.isKlmActive)
              : this.summons.some((s) => s.owner === me.slot && s.isExtraSummon),
          awakened: true,
        }
      : null;

    const buildBadges = (f: FighterRuntime) => {
      const list: Array<{ label: string; color: string; bg: string }> = [];
      if (f.counterFrames > 0) list.push({ label: 'COUNTER', color: '#e0f2fe', bg: 'rgba(14,116,144,0.9)' });
      if (f.burnFrames > 0) list.push({ label: 'BURNING', color: '#ffedd5', bg: 'rgba(154,52,18,0.92)' });
      if (f.groundStunFrames > 0) list.push({ label: 'STUNNED', color: '#fef08a', bg: 'rgba(133,77,14,0.92)' });
      if (f.guardBrokenFrames > 0) list.push({ label: 'GUARD BROKEN', color: '#ffe4e6', bg: 'rgba(190,18,60,0.9)' });
      if (f.adaptBuffFrames > 0) list.push({ label: 'ADAPT ARMOR', color: '#fef08a', bg: 'rgba(113,63,18,0.88)' });
      return list;
    };

    return {
      ...hostHud,
      p1: {
        id: me.config.id,
        name: me.config.name,
        series: me.config.series,
        formLevel: me.formLevel,
        formName: me.isKlmActive ? 'KURAMA LINK MODE' : this.getFormName(me),
        formBuffLabel: me.isKlmActive ? '+35% SPD · +45% DMG' : this.getFormBuffLabel(me),
        hp: me.hp,
        displayHp: me.displayHp,
        maxHp: me.maxHpCurrent,
        awaken: Math.floor(me.awaken),
        wins: me.wins,
        combo: me.comboCount,
        comboDamage: me.comboDamage,
        guardPct: Math.round(me.guardHp),
        level: me.level,
        title: me.title ?? null,
        formLockedLevel,
        statusBadges: buildBadges(me),
        accent: me.isKlmActive ? '#facc15' : me.config.palette.accent,
        nextFormReady: nextReady && formLockedLevel === null,
        nextFormName: nextName,
        isMahoragaSwapReady: false,
        isPlayingMahoraga: Boolean(me.isPlayingMahoraga),
        isKlmActive: Boolean(me.isKlmActive),
        hasExtraForm: hasExtraFormMe,
        abilities: this.buildAbilities(me),
        extra: extraHud,
      },
      p2: {
        id: opp.config.id,
        name: opp.config.name,
        series: opp.config.series,
        formLevel: opp.formLevel,
        formName: this.getFormName(opp),
        formBuffLabel: this.getFormBuffLabel(opp),
        hp: opp.hp,
        displayHp: opp.displayHp,
        maxHp: opp.maxHpCurrent,
        awaken: Math.floor(opp.awaken),
        wins: opp.wins,
        combo: opp.comboCount,
        comboDamage: opp.comboDamage,
        guardPct: Math.round(opp.guardHp),
        level: opp.level,
        title: opp.title ?? null,
        visualVariant: opp.visualVariant,
        statusBadges: buildBadges(opp),
        accent: opp.config.palette.accent,
      },
    };
  }
}
