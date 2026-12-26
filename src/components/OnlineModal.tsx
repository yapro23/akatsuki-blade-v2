import { useState } from 'react';
import {
  Check,
  Copy,
  Flame,
  History,
  Lock,
  LogOut,
  Plus,
  Send,
  Swords,
  Trash2,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { FIGHTERS, getFighterConfig } from '../game/fighters';
import {
  FighterId,
  getRaidForFighter,
  RaidId,
  RAIDS,
  StageId,
  STAGES,
  TITLES,
  TokenId,
  TOKENS,
} from '../game/types';
import { OnlineRoomState } from '../online/netTypes';
import {
  FriendRequestDoc,
  FriendshipDoc,
  MatchInviteDoc,
  MatchRecordDoc,
  PlayerProfile,
} from '../online/socialService';
import { PixelCanvasPortrait } from './PixelCanvasPortrait';

interface OnlineHubModalProps {
  authReady: boolean;
  signingIn: boolean;
  profile: PlayerProfile | null;
  wsStatus: 'disconnected' | 'connecting' | 'connected';
  room: OnlineRoomState | null;
  yourSlot: 0 | 1 | 2 | null;
  lobbyError: string | null;
  friends: FriendshipDoc[];
  friendRequests: FriendRequestDoc[];
  matchInvites: MatchInviteDoc[];
  matchHistory: MatchRecordDoc[];
  selectedFighter: FighterId;
  selectedStage: StageId;
  unlockedFighters: FighterId[];
  fighterLevels: Partial<Record<FighterId, number>>;
  tokens?: Partial<Record<TokenId, number>>;
  onFetchProfile?: (uid: string) => Promise<PlayerProfile | null>;
  initialTab?: HubTab;
  onSignIn: () => void;
  onSignOut: () => void;
  onUpdateName: (name: string) => Promise<void>;
  onSendFriendRequest: (code: string) => Promise<{ ok: boolean; message: string }>;
  onAcceptRequest: (req: FriendRequestDoc) => Promise<void>;
  onDeclineRequest: (reqId: string) => Promise<void>;
  onCancelRequest: (reqId: string) => Promise<void>;
  onRemoveFriend: (f: FriendshipDoc) => Promise<void>;
  onQuickMatch: () => void;
  onCreateRoom: (isPublic: boolean) => void;
  onCreateRaid: (raidId: RaidId) => void;
  onStartRaid: () => void;
  onStartSoloRaid: (raidId: RaidId) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onSelectFighter: (id: FighterId) => void;
  onSelectStage: (id: StageId) => void;
  onToggleReady: (ready: boolean) => void;
  onInviteFriend: (friendUid: string, friendName: string) => Promise<void>;
  onAcceptInvite: (inv: MatchInviteDoc) => Promise<void>;
  onDeclineInvite: (invId: string) => Promise<void>;
  onClose: () => void;
}

type HubTab = 'arena' | 'raids' | 'friends' | 'history';

export function OnlineHubModal({
  authReady,
  signingIn,
  profile,
  wsStatus,
  room,
  yourSlot,
  lobbyError,
  friends,
  friendRequests,
  matchInvites,
  matchHistory,
  selectedFighter,
  selectedStage,
  unlockedFighters,
  fighterLevels,
  tokens = {},
  onFetchProfile,
  initialTab = 'arena',
  onSignIn,
  onSignOut,
  onUpdateName,
  onSendFriendRequest,
  onAcceptRequest,
  onDeclineRequest,
  onCancelRequest,
  onRemoveFriend,
  onQuickMatch,
  onCreateRoom,
  onCreateRaid,
  onStartRaid,
  onStartSoloRaid,
  onJoinRoom,
  onLeaveRoom,
  onSelectFighter,
  onSelectStage,
  onToggleReady,
  onInviteFriend,
  onAcceptInvite,
  onDeclineInvite,
  onClose,
}: OnlineHubModalProps) {
  const [tab, setTab] = useState<HubTab>(initialTab);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [friendMsg, setFriendMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [sentFriendUids, setSentFriendUids] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(profile?.displayName ?? '');
  const [invitedUid, setInvitedUid] = useState<string | null>(null);
  const [viewedProfile, setViewedProfile] = useState<PlayerProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  const sealTokens = tokens.six_paths_seal ?? 0;

  const openFriendProfile = async (uid: string) => {
    if (!onFetchProfile) return;
    setLoadingProfile(true);
    try {
      const p = await onFetchProfile(uid);
      if (p) setViewedProfile(p);
    } finally {
      setLoadingProfile(false);
    }
  };

  const incomingRequests = profile ? friendRequests.filter((r) => r.toUid === profile.uid) : [];
  const outgoingRequests = profile ? friendRequests.filter((r) => r.fromUid === profile.uid) : [];
  const incomingInvites = profile ? matchInvites.filter((inv) => inv.toUid === profile.uid) : [];
  const isFriendUid = (uid: string) =>
    friends.some((fr) => fr.uidA === uid || fr.uidB === uid);
  const hasPendingUid = (uid: string) =>
    Boolean(sentFriendUids[uid]) ||
    friendRequests.some((r) => r.toUid === uid || r.fromUid === uid);
  const handleQuickAddPlayer = async (uid: string, code: string) => {
    const res = await onSendFriendRequest(code);
    setFriendMsg({ ok: res.ok, text: res.message });
    if (res.ok) setSentFriendUids((prev) => ({ ...prev, [uid]: true }));
  };

  const copyText = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    });
  };

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await onSendFriendRequest(friendCodeInput);
    setFriendMsg({ ok: res.ok, text: res.message });
    if (res.ok) setFriendCodeInput('');
  };

  const handleSaveName = async () => {
    if (nameDraft.trim().length < 2) return;
    await onUpdateName(nameDraft.trim());
    setEditingName(false);
  };

  const myReady = room && yourSlot !== null ? Boolean(room.players[yourSlot]?.ready) : false;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Online 1v1 Arena and Friends"
    >
      <div
        className="relative flex flex-col w-full max-w-5xl max-h-[92vh] bg-[#140d1a] border-2 border-amber-300/50 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 bg-[#0f0915] border-b border-white/10 px-4 py-3 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Swords className="w-5 h-5 text-rose-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-extrabold tracking-wide text-white leading-none truncate">
                Online 1v1 &amp; Friends
              </h2>
              <div className="flex items-center gap-2 text-[11px] text-stone-400 mt-0.5">
                {wsStatus === 'connected' ? (
                  <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                    <Wifi className="w-3 h-3" /> Live Server Connected
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-stone-400">
                    <WifiOff className="w-3 h-3" /> {wsStatus === 'connecting' ? 'Connecting…' : 'Offline'}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {profile && (
              <button
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-stone-300 hover:text-white border border-white/15 hover:border-rose-400/60 transition-colors cursor-pointer"
                title="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 text-stone-300 hover:text-white border border-white/15 hover:border-amber-300/60 transition-colors cursor-pointer"
              aria-label="Close online hub"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Not Signed In Gate */}
        {!profile ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-5">
            <div className="w-16 h-16 border-2 border-amber-300/60 bg-[#1e122b] flex items-center justify-center">
              <Users className="w-8 h-8 text-amber-300" />
            </div>
            <div className="max-w-md">
              <h3 className="font-display text-3xl font-extrabold text-white">
                Battle Real Players Online
              </h3>
              <p className="mt-2 text-sm text-stone-300 leading-relaxed">
                Sign in with Google to get your unique 6-character Friend Code, add friends, send live 1v1 invites, queue Quick Match, and save your win/loss record.
              </p>
            </div>
            <button
              onClick={onSignIn}
              disabled={!authReady || signingIn}
              className="inline-flex items-center gap-2.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-display text-2xl font-extrabold tracking-wide px-8 py-3 border-2 border-amber-200/80 shadow-[0_5px_0_#520a18] transition-all cursor-pointer"
            >
              <Swords className="w-5 h-5" />
              <span>{signingIn ? 'Signing in…' : 'Sign In with Google'}</span>
            </button>
          </div>
        ) : (
          <>
            {/* Profile Bar + Navigation Tabs */}
            <div className="shrink-0 bg-[#170f22] border-b border-white/10 px-4 py-2.5 sm:px-6 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                <div className="w-10 h-10 border border-amber-300/60 bg-black overflow-hidden shrink-0">
                  <PixelCanvasPortrait
                    fighterId={profile.favoriteFighter || 'goku'}
                    facing={1}
                    size={40}
                    className="w-full h-full"
                  />
                </div>
                <div className="min-w-0">
                  {editingName ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        value={nameDraft}
                        onChange={(e) => setNameDraft(e.target.value)}
                        maxLength={24}
                        className="px-2 py-0.5 text-sm bg-black border border-amber-300/60 text-white w-36 focus:outline-none"
                      />
                      <button
                        onClick={() => void handleSaveName()}
                        className="px-2 py-0.5 text-xs font-bold bg-emerald-600 text-white cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        onClick={() => setEditingName(false)}
                        className="px-2 py-0.5 text-xs text-stone-300 border border-white/20 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="font-display text-xl font-extrabold text-white leading-none truncate">
                        {profile.displayName}
                      </span>
                      {profile.equippedTitle && TITLES[profile.equippedTitle] && (
                        <span
                          className="rounded px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider border leading-none shrink-0"
                          style={{
                            color: TITLES[profile.equippedTitle].color,
                            backgroundColor: TITLES[profile.equippedTitle].bg,
                            borderColor: TITLES[profile.equippedTitle].border,
                          }}
                        >
                          {TITLES[profile.equippedTitle].label}
                        </span>
                      )}
                      <button
                        onClick={() => {
                          setNameDraft(profile.displayName);
                          setEditingName(true);
                        }}
                        className="text-[10px] text-amber-300 hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-xs text-stone-300 mt-0.5">
                    <span className="font-mono-num text-emerald-300 font-bold">{profile.wins}W</span>
                    <span>/</span>
                    <span className="font-mono-num text-rose-300 font-bold">{profile.losses}L</span>
                    <span aria-hidden="true">·</span>
                    <button
                      onClick={() => copyText('friendCode', profile.friendCode)}
                      className="inline-flex items-center gap-1 font-mono-num text-amber-200 hover:text-white cursor-pointer"
                      title="Copy your friend code"
                    >
                      <span>Code: {profile.friendCode}</span>
                      {copiedKey === 'friendCode' ? (
                        <Check className="w-3 h-3 text-emerald-300" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="inline-flex border border-white/15 bg-black/40 p-0.5">
                <button
                  onClick={() => setTab('arena')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold tracking-wide cursor-pointer ${
                    tab === 'arena' ? 'bg-rose-600 text-white' : 'text-stone-300 hover:text-white'
                  }`}
                >
                  <Swords className="w-3.5 h-3.5" />
                  <span>1v1 Arena</span>
                  {incomingInvites.length > 0 && (
                    <span className="px-1 bg-amber-400 text-black text-[9px] font-bold">
                      {incomingInvites.length}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setTab('raids')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold tracking-wide cursor-pointer ${
                    tab === 'raids' ? 'bg-amber-500 text-[#120914]' : 'text-amber-200 hover:text-white'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5" />
                  <span>Raids</span>
                </button>
                <button
                  onClick={() => setTab('friends')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold tracking-wide cursor-pointer ${
                    tab === 'friends' ? 'bg-rose-600 text-white' : 'text-stone-300 hover:text-white'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Friends ({friends.length})</span>
                  {incomingRequests.length > 0 && (
                    <span className="px-1 bg-amber-400 text-black text-[9px] font-bold">
                      {incomingRequests.length}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setTab('history')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold tracking-wide cursor-pointer ${
                    tab === 'history' ? 'bg-rose-600 text-white' : 'text-stone-300 hover:text-white'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  <span>History</span>
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {lobbyError && (
                <div className="border border-rose-400/70 bg-rose-950/60 px-3 py-2 text-xs text-rose-100 font-semibold">
                  {lobbyError}
                </div>
              )}

              {/* Incoming Live 1v1 Invites Banner */}
              {incomingInvites.length > 0 && (
                <div className="border-2 border-amber-400/75 bg-amber-950/40 p-3 space-y-2">
                  <div className="font-pixel text-[9px] text-amber-300 uppercase tracking-widest">
                    Incoming 1v1 Challenge!
                  </div>
                  {incomingInvites.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-2 bg-black/45 border border-white/15 px-3 py-2"
                    >
                      <div className="text-sm text-white">
                        <strong className="text-amber-200">{inv.fromName}</strong> challenged you!{' '}
                        <span className="text-xs text-stone-400 font-mono-num">Room {inv.roomCode}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            void onAcceptInvite(inv);
                            setTab('arena');
                          }}
                          className="px-3 py-1 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                        >
                          Accept &amp; Join
                        </button>
                        <button
                          onClick={() => void onDeclineInvite(inv.id)}
                          className="px-2.5 py-1 text-xs font-semibold text-stone-300 border border-white/20 hover:text-white cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* TAB: 1V1 ARENA / RAIDS */}
              {(tab === 'arena' || tab === 'raids') && (
                <>
                  {!room ? (
                    tab === 'raids' ? (
                      <div className="space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 border border-yellow-400/40 bg-yellow-950/25 px-3.5 py-2 text-xs">
                          <span className="text-yellow-100 font-semibold">
                            Raid Token Inventory
                          </span>
                          <span className="inline-flex items-center gap-1.5 rounded border border-yellow-400/60 bg-yellow-500/20 px-2.5 py-0.5 font-mono-num font-bold text-yellow-200">
                            {TOKENS.six_paths_seal.name}: {sealTokens}
                          </span>
                        </div>
                        {Object.values(RAIDS).map((rc) => {
                          const reqCfg = rc.requiredFighter ? getFighterConfig(rc.requiredFighter) : null;
                          const tokenCost = rc.entryTokenCost ?? 0;
                          const needsToken = rc.entryTokenId && tokenCost > 0;
                          const hasTokens = !needsToken || sealTokens >= tokenCost;
                          const maxPlayers = rc.maxPlayers ?? 3;
                          const duoOnly = rc.requiresDuo === 'naruto_uchiha';
                          return (
                            <div
                              key={rc.id}
                              className={`border-2 ${rc.border} bg-gradient-to-br ${rc.bgGradient} p-4 sm:p-5 space-y-3.5`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span
                                      className="font-pixel text-[8px] px-2 py-1 text-black uppercase"
                                      style={{ backgroundColor: rc.accent }}
                                    >
                                      {duoOnly
                                        ? '2-PLAYER DUO RAID'
                                        : `CO-OP BOSS RAID · 1–${maxPlayers} PLAYERS`}
                                    </span>
                                    <span className="font-pixel text-[8px] px-2 py-1 border border-white/25 bg-black/50 text-amber-200 uppercase">
                                      {rc.rewardBadge}
                                    </span>
                                    {needsToken && (
                                      <span className="font-pixel text-[8px] px-2 py-1 border border-yellow-400/70 bg-yellow-950/60 text-yellow-200 uppercase">
                                        COST: {tokenCost}X SEAL TOKEN
                                      </span>
                                    )}
                                  </div>
                                  <h3 className="font-display text-3xl sm:text-4xl font-extrabold text-white mt-2 leading-none">
                                    {rc.title}
                                  </h3>
                                  <div className="text-[11px] font-bold text-amber-200/95 mt-1">
                                    {rc.subtitle}
                                  </div>
                                  <p className="text-xs sm:text-sm text-stone-300 mt-1.5 max-w-xl leading-relaxed">
                                    {rc.description}
                                  </p>
                                </div>
                                <div className="border border-white/20 bg-black/55 px-3.5 py-2 text-right shrink-0">
                                  <div className="text-[10px] font-bold uppercase text-amber-300">Victory Rewards</div>
                                  <div className="font-display text-2xl font-extrabold text-amber-200 leading-tight">
                                    +500 Coins
                                  </div>
                                  <div className="text-[10px] text-rose-200 mt-0.5">
                                    {reqCfg ? reqCfg.name : rc.requiredSeries ? `${rc.requiredSeries} Only` : 'Any Fighter'}: <strong className="text-white">{rc.rewardLabel}</strong>
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                                <button
                                  onClick={() => onCreateRaid(rc.id)}
                                  disabled={!hasTokens}
                                  className="inline-flex items-center gap-2 px-5 py-2 text-[#120914] font-display text-xl font-extrabold tracking-wide border-2 border-white/75 cursor-pointer hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed transition"
                                  style={{ backgroundColor: rc.accent }}
                                >
                                  <Users className="w-4 h-4" />
                                  <span>
                                    {needsToken
                                      ? hasTokens
                                        ? `Host Co-Op Raid (-${tokenCost} Token)`
                                        : 'Need 1x Seal Token'
                                      : 'Host Co-Op Raid'}
                                  </span>
                                </button>
                                {!duoOnly && (
                                  <button
                                    onClick={() => onStartSoloRaid(rc.id)}
                                    disabled={!hasTokens}
                                    className="inline-flex items-center gap-2 px-4 py-2 bg-rose-700 hover:bg-rose-600 disabled:opacity-40 disabled:cursor-not-allowed text-white font-display text-lg font-extrabold tracking-wide border border-white/40 cursor-pointer"
                                  >
                                    <Flame className="w-4 h-4" />
                                    <span>{needsToken ? `Play Solo (-${tokenCost} Token)` : 'Play Solo Now'}</span>
                                  </button>
                                )}
                                {duoOnly && (
                                  <span className="text-[11px] font-bold text-amber-200">
                                    Requires 2 players: Naruto + Madara (or Sasuke)
                                  </span>
                                )}
                              </div>

                              <div className="border-t border-white/10 pt-2.5 text-[11px] text-stone-300">
                                {duoOnly ? (
                                  <>
                                    <strong style={{ color: rc.accent }}>Duo Raid Requirement:</strong> One player must pick{' '}
                                    <strong className="text-white">Naruto</strong> and the other{' '}
                                    <strong className="text-white">Madara or Sasuke</strong>. Both receive{' '}
                                    <strong className="text-yellow-200">1x Six Paths Seal Token</strong> to unlock &quot;The Rabbit Goddess&quot;.
                                  </>
                                ) : reqCfg ? (
                                  <>
                                    <strong style={{ color: rc.accent }}>Character-Locked Reward:</strong> Only players who fight using{' '}
                                    <strong className="text-white">{reqCfg.name.toUpperCase()}</strong> unlock{' '}
                                    <strong className="text-amber-200">{rc.rewardLabel}</strong> in <strong className="text-white">Characters</strong>.
                                  </>
                                ) : rc.requiredSeries ? (
                                  <>
                                    <strong style={{ color: rc.accent }}>Series-Locked Reward:</strong> Any fighter can play, but only{' '}
                                    <strong className="text-white">{rc.requiredSeries}</strong> fighters unlock{' '}
                                    <strong className="text-amber-200">{rc.rewardLabel}</strong> (equip Title in <strong className="text-white">Characters</strong>).
                                  </>
                                ) : (
                                  <>
                                    <strong style={{ color: rc.accent }}>All-Character Raid Reward:</strong> Clear with <strong className="text-white">any fighter</strong> to unlock{' '}
                                    <strong className="text-amber-200">{rc.rewardLabel}</strong> (equip Title in <strong className="text-white">Characters</strong>).
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="border-2 border-rose-500/70 bg-[#1b1126] p-4 flex flex-col justify-between gap-4">
                          <div>
                            <div className="font-pixel text-[8px] text-rose-300 uppercase">Instant Matchmaking</div>
                            <h3 className="font-display text-2xl font-extrabold text-white mt-1">
                              Quick Match
                            </h3>
                            <p className="text-xs text-stone-300 mt-1 leading-relaxed">
                              Jump into an open public 1v1 lobby or host one while another fighter joins.
                            </p>
                          </div>
                          <button
                            onClick={onQuickMatch}
                            className="w-full py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-display text-xl font-extrabold tracking-wide border border-amber-200/70 cursor-pointer"
                          >
                            Find Opponent
                          </button>
                        </div>

                        <div className="border-2 border-amber-400/60 bg-[#1b1126] p-4 flex flex-col justify-between gap-4">
                          <div>
                            <div className="font-pixel text-[8px] text-amber-300 uppercase">Private Duel</div>
                            <h3 className="font-display text-2xl font-extrabold text-white mt-1">
                              Host Room
                            </h3>
                            <p className="text-xs text-stone-300 mt-1 leading-relaxed">
                              Create a private 6-character room code to invite friends directly from your Friends list.
                            </p>
                          </div>
                          <button
                            onClick={() => onCreateRoom(false)}
                            className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-[#140d1a] font-display text-xl font-extrabold tracking-wide cursor-pointer"
                          >
                            Create Private Room
                          </button>
                        </div>

                        <div className="border-2 border-sky-400/60 bg-[#1b1126] p-4 flex flex-col justify-between gap-4">
                          <div>
                            <div className="font-pixel text-[8px] text-sky-300 uppercase">Have a Code?</div>
                            <h3 className="font-display text-2xl font-extrabold text-white mt-1">
                              Join Room
                            </h3>
                            <p className="text-xs text-stone-300 mt-1">
                              Enter your friend&apos;s 6-character duel or raid room code.
                            </p>
                          </div>
                          <div className="flex gap-1.5">
                            <input
                              value={joinCodeInput}
                              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase().slice(0, 6))}
                              placeholder="AB12CD"
                              className="flex-1 min-w-0 px-2.5 py-2 bg-black/70 border border-white/25 font-mono-num text-sm uppercase tracking-widest text-white focus:outline-none focus:border-sky-400"
                            />
                            <button
                              onClick={() => onJoinRoom(joinCodeInput)}
                              disabled={joinCodeInput.length !== 6}
                              className="px-4 py-2 bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-[#09121e] font-display text-lg font-extrabold cursor-pointer"
                            >
                              Join
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  ) : (
                    /* ACTIVE ROOM LOBBY (1v1 DUEL OR 1-3 PLAYER RAID) */
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-amber-300/60 bg-[#1b1027] px-4 py-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <span
                            className={`font-pixel text-[8px] px-2 py-1 uppercase ${
                              room.kind === 'raid' ? 'bg-amber-500 text-black' : 'bg-rose-600 text-white'
                            }`}
                          >
                            {room.kind === 'raid'
                              ? `RAID · ${RAIDS[room.raidId ?? 'taming_mahoraga'].title.toUpperCase()}`
                              : room.isPublic
                                ? 'PUBLIC MATCH'
                                : 'PRIVATE ROOM'}
                          </span>
                          <button
                            onClick={() => copyText('roomCode', room.roomCode)}
                            className="inline-flex items-center gap-1.5 font-mono-num text-lg font-bold tracking-widest text-amber-200 hover:text-white cursor-pointer"
                          >
                            <span>{room.roomCode}</span>
                            {copiedKey === 'roomCode' ? (
                              <Check className="w-4 h-4 text-emerald-300" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                          </button>
                          <span className="text-xs text-stone-400">
                            {room.kind === 'raid'
                              ? `${room.players.filter(Boolean).length}/${RAIDS[room.raidId ?? 'taming_mahoraga'].maxPlayers ?? 3} Raiders · Reward: ${RAIDS[room.raidId ?? 'taming_mahoraga'].rewardLabel}`
                              : room.players[1]
                                ? 'Both fighters joined — ready up!'
                                : 'Waiting for opponent…'}
                          </span>
                        </div>
                        <button
                          onClick={onLeaveRoom}
                          className="px-3 py-1.5 text-xs font-bold text-stone-200 border border-white/25 hover:border-rose-400 hover:text-rose-200 cursor-pointer"
                        >
                          Leave Room
                        </button>
                      </div>

                      {friendMsg && (
                        <div
                          className={`border px-3 py-1.5 text-xs font-semibold ${
                            friendMsg.ok
                              ? 'border-emerald-400/50 bg-emerald-950/40 text-emerald-200'
                              : 'border-rose-400/50 bg-rose-950/40 text-rose-200'
                          }`}
                        >
                          {friendMsg.text}
                        </div>
                      )}

                      {/* Player Slots (2 for Duel/Final Valley, 3 for other Raids) */}
                      {(() => {
                        const maxSlots =
                          room.kind === 'raid'
                            ? (RAIDS[room.raidId ?? 'taming_mahoraga'].maxPlayers ?? 3)
                            : 2;
                        return (
                      <div
                        className={`grid grid-cols-1 gap-3 ${
                          maxSlots === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'
                        }`}
                      >
                        {Array.from({ length: maxSlots }).map((_, slot) => {
                          const p = room.players[slot] ?? null;
                          const isMe = slot === yourSlot;
                          const cfg = p ? getFighterConfig(p.fighterId) : null;
                          const alreadyFriend = p ? isFriendUid(p.uid) : false;
                          const pendingFriend = p ? hasPendingUid(p.uid) : false;
                          return (
                            <div
                              key={slot}
                              className={`border-2 p-3 flex items-center gap-3 ${
                                p?.ready
                                  ? 'border-emerald-400 bg-emerald-950/25'
                                  : isMe
                                    ? 'border-rose-500 bg-[#1a1024]'
                                    : 'border-white/20 bg-[#130c1c]'
                              }`}
                            >
                              <div className="w-14 h-14 border border-white/25 bg-black overflow-hidden shrink-0 flex items-center justify-center">
                                {cfg ? (
                                  <PixelCanvasPortrait
                                    fighterId={cfg.id}
                                    facing={slot === 0 || room.kind === 'raid' ? 1 : -1}
                                    size={56}
                                    className="w-full h-full"
                                  />
                                ) : (
                                  <Users className="w-6 h-6 text-stone-600" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 text-[10px]">
                                  <span
                                    className={`font-pixel px-1.5 py-0.5 text-white ${
                                      slot === 0 ? 'bg-rose-600' : 'bg-sky-600'
                                    }`}
                                  >
                                    {room.kind === 'raid'
                                      ? slot === 0
                                        ? 'HOST'
                                        : `ALLY ${slot}`
                                      : slot === 0
                                        ? 'HOST · P1'
                                        : 'GUEST · P2'}
                                  </span>
                                  {isMe && <span className="text-amber-300 font-bold">YOU</span>}
                                  {p && (
                                    <span className="px-1 bg-amber-500/20 text-amber-200 border border-amber-400/35 text-[9px] font-bold">
                                      LV{p.level ?? 1}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 flex-wrap mt-1">
                                  <span className="font-display text-xl font-extrabold text-white truncate leading-none">
                                    {p ? p.displayName : 'Open slot'}
                                  </span>
                                  {p?.equippedTitle && TITLES[p.equippedTitle] && (
                                    <span
                                      className="rounded px-1.5 py-0.5 text-[7px] font-black uppercase tracking-wider border leading-none"
                                      style={{
                                        color: TITLES[p.equippedTitle].color,
                                        backgroundColor: TITLES[p.equippedTitle].bg,
                                        borderColor: TITLES[p.equippedTitle].border,
                                      }}
                                    >
                                      {TITLES[p.equippedTitle].label}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-stone-300 flex items-center justify-between gap-2">
                                  <span className="truncate">
                                    {cfg ? cfg.name : 'Invite a friend'}
                                    {p && (
                                      <span
                                        className={`ml-1.5 font-bold uppercase text-[9px] ${
                                          p.ready ? 'text-emerald-300' : 'text-amber-200'
                                        }`}
                                      >
                                        · {p.ready ? 'READY' : 'Picking…'}
                                      </span>
                                    )}
                                  </span>
                                  {p && !isMe && (
                                    <button
                                      type="button"
                                      disabled={alreadyFriend || pendingFriend}
                                      onClick={() => void handleQuickAddPlayer(p.uid, p.friendCode)}
                                      className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold border cursor-pointer ${
                                        alreadyFriend
                                          ? 'border-emerald-400/40 text-emerald-300 bg-emerald-950/30 cursor-default'
                                          : pendingFriend
                                            ? 'border-amber-400/40 text-amber-200 bg-amber-950/30 cursor-default'
                                            : 'border-sky-400/60 text-sky-200 bg-sky-950/40 hover:bg-sky-900/60'
                                      }`}
                                    >
                                      <UserPlus className="w-3 h-3" />
                                      <span>{alreadyFriend ? 'Friends' : pendingFriend ? 'Sent' : 'Add'}</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                        );
                      })()}

                      {/* Quick Invite Friends Inside Room */}
                      {room.players.some((p) => p === null) && friends.length > 0 && (
                        <div className="border border-white/15 bg-black/35 p-3">
                          <div className="font-pixel text-[8px] text-amber-300 uppercase mb-2">
                            Invite a Friend to {room.kind === 'raid' ? 'Raid' : 'Room'} {room.roomCode}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {friends.map((fr) => {
                              const friendUid = fr.uidA === profile.uid ? fr.uidB : fr.uidA;
                              const friendName = fr.uidA === profile.uid ? fr.nameB : fr.nameA;
                              const sent = invitedUid === friendUid;
                              return (
                                <button
                                  key={fr.id}
                                  onClick={() => {
                                    void onInviteFriend(friendUid, friendName);
                                    setInvitedUid(friendUid);
                                    window.setTimeout(() => setInvitedUid(null), 2500);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold bg-[#241634] border border-amber-300/45 text-amber-200 hover:bg-[#311d47] cursor-pointer"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>{sent ? `Invited ${friendName}!` : friendName}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Fighter Picker (ONLY OWNED FIGHTERS ALLOWED ONLINE!) */}
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="text-xs font-semibold text-stone-300">
                            Pick Your Fighter (Owned Fighters Only)
                          </span>
                          <span className="text-[10px] text-amber-200">
                            Owned: {unlockedFighters.length}/{FIGHTERS.length}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                          {FIGHTERS.map((f) => {
                            const owned = unlockedFighters.includes(f.id);
                            const active = selectedFighter === f.id;
                            const lv = Math.max(1, fighterLevels[f.id] ?? 1);
                            return (
                              <button
                                key={f.id}
                                disabled={!owned}
                                onClick={() => owned && onSelectFighter(f.id)}
                                className={`relative flex items-center gap-1.5 p-1.5 border text-left transition-colors ${
                                  !owned
                                    ? 'bg-[#0d0914] border-white/10 text-stone-500 opacity-55 cursor-not-allowed'
                                    : active
                                      ? 'bg-[#2a173d] border-amber-300 text-white cursor-pointer'
                                      : 'bg-[#150e1f] border-white/15 text-stone-300 hover:border-white/40 cursor-pointer'
                                }`}
                                title={
                                  owned
                                    ? `${f.name} (LV ${lv})`
                                    : (() => {
                                        const raid = getRaidForFighter(f.id);
                                        return raid
                                          ? `Raid Only: Clear "${raid.title}" to unlock ${f.name}`
                                          : `Unlock ${f.name} in Packs`;
                                      })()
                                }
                              >
                                <div className="relative w-8 h-8 border border-white/25 bg-black overflow-hidden shrink-0">
                                  <PixelCanvasPortrait
                                    fighterId={f.id}
                                    facing={1}
                                    size={32}
                                    className="w-full h-full"
                                  />
                                  {!owned && (
                                    <div className="absolute inset-0 bg-black/65 flex items-center justify-center">
                                      <Lock className="w-3.5 h-3.5 text-stone-300" />
                                    </div>
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <span className="block font-display text-sm font-bold leading-none truncate">
                                    {f.name}
                                  </span>
                                  <span className="block text-[9px] text-amber-200/90 leading-none mt-0.5">
                                    {owned ? `LV ${lv}` : 'Locked'}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Stage Picker + Ready / Launch Button */}
                      <div className="flex flex-wrap items-end justify-between gap-3 pt-2 border-t border-white/10">
                        <div>
                          <div className="text-xs font-semibold text-stone-300 mb-1.5">
                            Arena {yourSlot === 0 ? '(Host picks)' : '(Selected by Host)'}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {STAGES.map((st) => {
                              const active = room.stageId === st.id || (yourSlot === 0 && selectedStage === st.id);
                              return (
                                <button
                                  key={st.id}
                                  disabled={yourSlot !== 0}
                                  onClick={() => onSelectStage(st.id)}
                                  className={`px-3 py-1.5 text-xs font-bold border transition-colors ${
                                    active
                                      ? 'border-amber-300 bg-amber-400/20 text-amber-200'
                                      : 'border-white/15 bg-black/40 text-stone-300'
                                  } ${yourSlot === 0 ? 'cursor-pointer hover:border-white/50' : 'opacity-70'}`}
                                >
                                  {st.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {room.kind === 'raid' && yourSlot === 0 ? (() => {
                          const rCfg = RAIDS[room.raidId ?? 'taming_mahoraga'];
                          const activePlayers = room.players.filter(Boolean);
                          const isFv = rCfg.requiresDuo === 'naruto_uchiha';
                          const hasNaruto = activePlayers.some((pl) => pl?.fighterId === 'naruto');
                          const hasUchiha = activePlayers.some(
                            (pl) => pl?.fighterId === 'madara' || pl?.fighterId === 'sasuke'
                          );
                          const duoReady = !isFv || (activePlayers.length === 2 && hasNaruto && hasUchiha);
                          const maxSlots = rCfg.maxPlayers ?? 3;
                          return (
                            <div className="flex flex-col items-end gap-1.5">
                              {isFv && (
                                <div className="text-[10px] font-bold flex items-center gap-2">
                                  <span className={hasNaruto ? 'text-emerald-300' : 'text-rose-300'}>
                                    {hasNaruto ? '✓' : '✗'} Naruto
                                  </span>
                                  <span className={hasUchiha ? 'text-emerald-300' : 'text-rose-300'}>
                                    {hasUchiha ? '✓' : '✗'} Madara/Sasuke
                                  </span>
                                  <span className={activePlayers.length === 2 ? 'text-emerald-300' : 'text-amber-200'}>
                                    {activePlayers.length}/2 Players
                                  </span>
                                </div>
                              )}
                              <button
                                onClick={onStartRaid}
                                disabled={!duoReady}
                                className="px-8 py-3 font-display text-2xl font-extrabold tracking-wide border-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed border-amber-200 text-[#120914] cursor-pointer"
                              >
                                Launch Raid ({activePlayers.length}/{maxSlots})
                              </button>
                            </div>
                          );
                        })() : (
                          <button
                            onClick={() => onToggleReady(!myReady)}
                            disabled={room.kind !== 'raid' && !room.players[1]}
                            className={`px-8 py-3 font-display text-2xl font-extrabold tracking-wide border-2 transition-all cursor-pointer disabled:opacity-40 ${
                              myReady
                                ? 'bg-emerald-600 border-emerald-200 text-white'
                                : 'bg-rose-600 hover:bg-rose-500 border-amber-200/80 text-white'
                            }`}
                          >
                            {myReady ? 'Ready ✓ (Click to Cancel)' : 'Ready Up!'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* TAB: FRIENDS */}
              {tab === 'friends' && (
                <div className="space-y-4">
                  {/* Add Friend by Code */}
                  <form
                    onSubmit={(e) => void handleAddFriend(e)}
                    className="border-2 border-amber-300/45 bg-[#1a1126] p-3.5 flex flex-wrap items-end gap-3"
                  >
                    <div className="flex-1 min-w-[200px]">
                      <label className="font-pixel text-[8px] text-amber-300 uppercase block mb-1.5">
                        Add Friend by 6-Character Code
                      </label>
                      <input
                        value={friendCodeInput}
                        onChange={(e) => setFriendCodeInput(e.target.value.toUpperCase().slice(0, 6))}
                        placeholder="Enter Friend Code (e.g. AK7X2P)"
                        className="w-full px-3 py-2 bg-black/70 border border-white/25 font-mono-num text-sm uppercase tracking-widest text-white focus:outline-none focus:border-amber-300"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={friendCodeInput.length !== 6}
                      className="inline-flex items-center gap-1.5 px-5 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-[#140d1a] font-display text-xl font-extrabold cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>Send Request</span>
                    </button>
                    {friendMsg && (
                      <div
                        className={`w-full text-xs font-semibold ${
                          friendMsg.ok ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {friendMsg.text}
                      </div>
                    )}
                  </form>

                  {/* Incoming Requests */}
                  {incomingRequests.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="font-pixel text-[9px] text-emerald-300 uppercase">
                        Incoming Friend Requests ({incomingRequests.length})
                      </h4>
                      {incomingRequests.map((req) => (
                        <div
                          key={req.id}
                          className="flex flex-wrap items-center justify-between gap-2 border border-emerald-400/50 bg-emerald-950/25 px-3.5 py-2.5"
                        >
                          <div>
                            <div className="font-display text-lg font-bold text-white leading-none">
                              {req.fromName}
                            </div>
                            <div className="font-mono-num text-[11px] text-stone-400 mt-0.5">
                              Code {req.fromCode}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => void onAcceptRequest(req)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Accept</span>
                            </button>
                            <button
                              onClick={() => void onDeclineRequest(req.id)}
                              className="px-3 py-1.5 text-xs font-semibold text-stone-300 border border-white/20 hover:text-white cursor-pointer"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Friends List */}
                  <div className="space-y-2">
                    <h4 className="font-pixel text-[9px] text-amber-300 uppercase">
                      Your Friends ({friends.length})
                    </h4>
                    {friends.length === 0 ? (
                      <div className="border border-white/10 bg-black/30 p-5 text-center text-sm text-stone-400">
                        No friends yet. Share your code{' '}
                        <strong className="font-mono-num text-amber-200">{profile.friendCode}</strong>{' '}
                        or enter a friend&apos;s code above!
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {friends.map((fr) => {
                          const friendUid = fr.uidA === profile.uid ? fr.uidB : fr.uidA;
                          const friendName = fr.uidA === profile.uid ? fr.nameB : fr.nameA;
                          const friendCode = fr.uidA === profile.uid ? fr.codeB : fr.codeA;
                          return (
                            <div
                              key={fr.id}
                              className="flex items-center justify-between gap-2 border border-white/15 bg-[#170f23] px-3.5 py-2.5"
                            >
                              <button
                                type="button"
                                onClick={() => void openFriendProfile(friendUid)}
                                className="min-w-0 text-left hover:opacity-85 cursor-pointer"
                                title="View profile & equipped title"
                              >
                                <div className="font-display text-xl font-extrabold text-white leading-none truncate">
                                  {friendName}
                                </div>
                                <div className="font-mono-num text-[11px] text-stone-400 mt-0.5">
                                  Code {friendCode} · View Profile
                                </div>
                              </button>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  onClick={() => {
                                    void onInviteFriend(friendUid, friendName);
                                    setTab('arena');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>Challenge</span>
                                </button>
                                <button
                                  onClick={() => void onRemoveFriend(fr)}
                                  className="p-1.5 text-stone-400 hover:text-rose-300 border border-white/15 cursor-pointer"
                                  title="Remove friend"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Outgoing Requests */}
                  {outgoingRequests.length > 0 && (
                    <div className="space-y-1.5">
                      <h4 className="font-pixel text-[8px] text-stone-400 uppercase">
                        Sent Requests ({outgoingRequests.length})
                      </h4>
                      {outgoingRequests.map((req) => (
                        <div
                          key={req.id}
                          className="flex items-center justify-between gap-2 border border-white/10 bg-black/30 px-3 py-2 text-xs"
                        >
                          <span className="text-stone-300">
                            Pending request to <strong className="text-white">{req.toName}</strong> ({req.toCode})
                          </span>
                          <button
                            onClick={() => void onCancelRequest(req.id)}
                            className="text-rose-300 hover:underline cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB: MATCH HISTORY */}
              {tab === 'history' && (
                <div className="space-y-2">
                  <h4 className="font-pixel text-[9px] text-sky-300 uppercase">
                    Recent Online 1v1 Matches ({matchHistory.length})
                  </h4>
                  {matchHistory.length === 0 ? (
                    <div className="border border-white/10 bg-black/30 p-5 text-center text-sm text-stone-400">
                      Finish an online 1v1 duel to record it in your match history.
                    </div>
                  ) : (
                    matchHistory.map((m) => {
                      const won = m.winnerUid === profile.uid;
                      const draw = m.winnerUid === 'draw';
                      return (
                        <div
                          key={m.matchId}
                          className="flex flex-wrap items-center justify-between gap-2 border border-white/15 bg-[#170f23] px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-pixel text-[8px] px-1.5 py-0.5 ${
                                draw
                                  ? 'bg-stone-600 text-white'
                                  : won
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-rose-700 text-white'
                              }`}
                            >
                              {draw ? 'DRAW' : won ? 'WIN' : 'LOSS'}
                            </span>
                            <span className="font-display text-lg font-bold text-white">
                              {m.player1Name} ({getFighterConfig(m.fighter1).name}) vs {m.player2Name} (
                              {getFighterConfig(m.fighter2).name})
                            </span>
                          </div>
                          <span className="font-mono-num text-stone-400">Room {m.roomCode}</span>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Friend Profile Card Overlay */}
      {(viewedProfile || loadingProfile) && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4"
          onClick={() => setViewedProfile(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border-2 border-purple-400/60 bg-[#140d1f] p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {loadingProfile && !viewedProfile ? (
              <div className="py-8 text-center text-sm text-stone-300">Loading profile…</div>
            ) : viewedProfile ? (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-14 h-14 border-2 border-amber-300/60 bg-black overflow-hidden shrink-0">
                      <PixelCanvasPortrait
                        fighterId={viewedProfile.favoriteFighter || 'goku'}
                        size={56}
                      />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-2xl font-extrabold text-white truncate leading-none">
                        {viewedProfile.displayName}
                      </h3>
                      {viewedProfile.equippedTitle && TITLES[viewedProfile.equippedTitle] && (
                        <span
                          className="inline-block mt-1 rounded px-2 py-0.5 text-[9px] font-black uppercase tracking-wider border"
                          style={{
                            color: TITLES[viewedProfile.equippedTitle].color,
                            backgroundColor: TITLES[viewedProfile.equippedTitle].bg,
                            borderColor: TITLES[viewedProfile.equippedTitle].border,
                          }}
                        >
                          {TITLES[viewedProfile.equippedTitle].label}
                        </span>
                      )}
                      <div className="text-[11px] font-mono-num text-amber-200 mt-1">
                        Code: {viewedProfile.friendCode}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => setViewedProfile(null)}
                    className="p-1 text-stone-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center bg-black/40 border border-white/10 rounded-xl p-2.5 text-xs">
                  <div>
                    <div className="text-[9px] text-stone-400 uppercase font-bold">Record</div>
                    <div className="font-mono-num font-bold text-emerald-300">
                      {viewedProfile.wins}W / {viewedProfile.losses}L
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] text-stone-400 uppercase font-bold">Main</div>
                    <div className="font-bold text-white truncate">
                      {getFighterConfig(viewedProfile.favoriteFighter || 'goku').name}
                    </div>
                  </div>
                  <div>
                    <div className="text-[9px] text-stone-400 uppercase font-bold">Status</div>
                    <div className="font-bold uppercase text-[10px] text-sky-300">
                      {viewedProfile.status.replace('_', ' ')}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
