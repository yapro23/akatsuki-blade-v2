import {
  ActiveSequence,
  CalloutBanner,
  CloneActor,
  CutInBanner,
  DomainRuntime,
  FighterId,
  FighterState,
  HudSnapshot,
  InputState,
  Particle,
  Projectile,
  RoundPhase,
  StageId,
  SummonRuntime,
} from '../game/types';

export interface OnlinePlayerSlot {
  uid: string;
  displayName: string;
  friendCode: string;
  fighterId: FighterId;
  ready: boolean;
  connected: boolean;
}

export interface OnlineRoomState {
  roomCode: string;
  isPublic: boolean;
  stageId: StageId;
  status: 'waiting' | 'in_match' | 'finished';
  players: [OnlinePlayerSlot | null, OnlinePlayerSlot | null];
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
  formLevel: 0 | 1 | 2;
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
  isPlayingMahoraga?: boolean;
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

export type ClientWsMessage =
  | { type: 'auth'; uid: string; displayName: string; friendCode: string; fighterId: FighterId }
  | { type: 'lobby:create'; isPublic: boolean; stageId: StageId; fighterId: FighterId }
  | { type: 'lobby:join'; roomCode: string; fighterId: FighterId }
  | { type: 'lobby:quickmatch'; stageId: StageId; fighterId: FighterId }
  | { type: 'lobby:leave' }
  | { type: 'lobby:select'; fighterId: FighterId }
  | { type: 'lobby:stage'; stageId: StageId }
  | { type: 'lobby:ready'; ready: boolean }
  | { type: 'lobby:rematch' }
  | { type: 'match:input'; input: InputState }
  | { type: 'match:ability'; slot: 'skill1' | 'skill2' | 'summon' | 'domain' | 'transform' }
  | { type: 'match:clashTap' }
  | { type: 'match:snapshot'; snapshot: NetMatchSnapshot }
  | {
      type: 'match:end';
      winnerSlot: 0 | 1 | 'draw';
      stats: NonNullable<HudSnapshot['matchStats']>;
    }
  | { type: 'ping' };

export type ServerWsMessage =
  | { type: 'lobby:state'; room: OnlineRoomState; yourSlot: 0 | 1 }
  | { type: 'lobby:left' }
  | { type: 'lobby:error'; message: string }
  | { type: 'match:start'; room: OnlineRoomState; yourSlot: 0 | 1; matchId: string }
  | { type: 'match:input'; fromSlot: 0 | 1; input: InputState }
  | { type: 'match:ability'; fromSlot: 0 | 1; slot: 'skill1' | 'skill2' | 'summon' | 'domain' | 'transform' }
  | { type: 'match:clashTap'; fromSlot: 0 | 1 }
  | { type: 'match:snapshot'; snapshot: NetMatchSnapshot }
  | {
      type: 'match:end';
      winnerSlot: 0 | 1 | 'draw';
      stats: NonNullable<HudSnapshot['matchStats']>;
      matchId: string;
    }
  | { type: 'match:opponentLeft'; message: string }
  | { type: 'pong' };
