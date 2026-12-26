import {
  ActiveSequence,
  CalloutBanner,
  CloneActor,
  CutInBanner,
  DomainRuntime,
  ExtraAbilityId,
  FighterId,
  FighterState,
  HudSnapshot,
  InputState,
  Particle,
  Projectile,
  RaidId,
  RaidMinion,
  RoundPhase,
  StageId,
  SummonRuntime,
  TitleId,
} from '../game/types';

export interface OnlinePlayerSlot {
  uid: string;
  displayName: string;
  friendCode: string;
  fighterId: FighterId;
  level?: number;
  extraAbility?: ExtraAbilityId | null;
  equippedTitle?: TitleId | null;
  ready: boolean;
  connected: boolean;
}

export interface OnlineRoomState {
  roomCode: string;
  kind?: 'duel' | 'raid';
  raidId?: RaidId;
  maxPlayers?: 2 | 3;
  isPublic: boolean;
  stageId: StageId;
  status: 'waiting' | 'in_match' | 'finished';
  players: Array<OnlinePlayerSlot | null>;
  matchId: string | null;
}

export interface NetFighterSnapshot {
  id: FighterId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  displayHp: number;
  maxHpCurrent: number;
  awaken: number;
  formLevel: 0 | 1 | 2 | 3;
  state: FighterState;
  stateFrame: number;
  flashFrames: number;
  guardHp: number;
  guardBrokenFrames: number;
  groundStunFrames: number;
  domainStunnedFrames: number;
  domainSlowFrames: number;
  domainSilencedFrames: number;
  counterFrames: number;
  counterColor: string;
  burnFrames: number;
  adaptBuffFrames: number;
  statusText: string | null;
  statusColor: string;
  statusTimer: number;
  wins: number;
  comboCount: number;
  comboDamage: number;
  cdSkill1?: number;
  cdSkill2?: number;
  cdSummon?: number;
  cdDomain?: number;
  cdExtra?: number;
  level?: number;
  title?: TitleId | null;
  extraAbility?: ExtraAbilityId | null;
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
  isPlayingMahoraga?: boolean;
  name?: string;
}

export interface NetMatchSnapshot {
  matchId: string;
  frame: number;
  phase: RoundPhase;
  roundNumber: number;
  roundTimerFrames: number;
  camX: number;
  shakeIntensity: number;
  shakeTimer: number;
  screenFlashAlpha: number;
  screenFlashColor: string;
  fighters: [NetFighterSnapshot, NetFighterSnapshot];
  raidAllies?: NetFighterSnapshot[];
  raidMinions?: RaidMinion[];
  projectiles: Projectile[];
  summons: SummonRuntime[];
  clones?: CloneActor[];
  activeDomain: DomainRuntime | null;
  activeSequence: ActiveSequence | null;
  callout: CalloutBanner | null;
  cutIn: CutInBanner | null;
  timeSlashLines: Array<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    color: string;
    bright: string;
    life: number;
    maxLife: number;
  }>;
  hud: HudSnapshot;
  recentParticles: Particle[];
}

export type AbilitySlotKey = 'skill1' | 'skill2' | 'summon' | 'domain' | 'transform' | 'extra';

export type ClientWsMessage =
  | {
      type: 'auth';
      uid: string;
      displayName: string;
      friendCode: string;
      fighterId: FighterId;
      level?: number;
      extraAbility?: ExtraAbilityId | null;
      equippedTitle?: TitleId | null;
    }
  | {
      type: 'lobby:create';
      isPublic: boolean;
      stageId: StageId;
      fighterId: FighterId;
      level?: number;
      extraAbility?: ExtraAbilityId | null;
      equippedTitle?: TitleId | null;
    }
  | {
      type: 'lobby:createRaid';
      raidId: RaidId;
      stageId: StageId;
      fighterId: FighterId;
      level?: number;
      extraAbility?: ExtraAbilityId | null;
      equippedTitle?: TitleId | null;
      tokenSpent?: boolean;
    }
  | {
      type: 'lobby:join';
      roomCode: string;
      fighterId: FighterId;
      level?: number;
      extraAbility?: ExtraAbilityId | null;
      equippedTitle?: TitleId | null;
    }
  | {
      type: 'lobby:quickmatch';
      stageId: StageId;
      fighterId: FighterId;
      level?: number;
      extraAbility?: ExtraAbilityId | null;
      equippedTitle?: TitleId | null;
    }
  | { type: 'lobby:leave' }
  | {
      type: 'lobby:select';
      fighterId: FighterId;
      level?: number;
      extraAbility?: ExtraAbilityId | null;
      equippedTitle?: TitleId | null;
    }
  | { type: 'lobby:stage'; stageId: StageId }
  | { type: 'lobby:ready'; ready: boolean }
  | { type: 'raid:start' }
  | { type: 'lobby:rematch' }
  | { type: 'match:input'; input: InputState }
  | { type: 'match:ability'; slot: AbilitySlotKey }
  | { type: 'match:clashTap' }
  | { type: 'match:snapshot'; snapshot: NetMatchSnapshot }
  | {
      type: 'match:end';
      winnerSlot: 0 | 1 | 'draw';
      stats: NonNullable<HudSnapshot['matchStats']>;
    }
  | { type: 'ping' };

export type ServerWsMessage =
  | { type: 'lobby:state'; room: OnlineRoomState; yourSlot: 0 | 1 | 2 }
  | { type: 'lobby:left' }
  | { type: 'lobby:error'; message: string }
  | { type: 'match:start'; room: OnlineRoomState; yourSlot: 0 | 1 | 2; matchId: string }
  | { type: 'match:input'; fromSlot: 0 | 1 | 2; input: InputState }
  | { type: 'match:ability'; fromSlot: 0 | 1 | 2; slot: AbilitySlotKey }
  | { type: 'match:clashTap'; fromSlot: 0 | 1 | 2 }
  | { type: 'match:snapshot'; snapshot: NetMatchSnapshot }
  | {
      type: 'match:end';
      winnerSlot: 0 | 1 | 'draw';
      stats: NonNullable<HudSnapshot['matchStats']>;
      matchId: string;
    }
  | { type: 'match:opponentLeft'; message: string }
  | { type: 'pong' };
