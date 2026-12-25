import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  or,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { FighterId, StageId, TitleId } from '../game/types';

export interface PlayerProfile {
  uid: string;
  displayName: string;
  friendCode: string;
  favoriteFighter: FighterId;
  wins: number;
  losses: number;
  status: 'online' | 'in_match' | 'offline';
  equippedTitle?: TitleId | null;
}

export interface FriendRequestDoc {
  id: string;
  fromUid: string;
  toUid: string;
  fromName: string;
  toName: string;
  fromCode: string;
  toCode: string;
  status: 'pending' | 'accepted' | 'declined';
}

export interface FriendshipDoc {
  id: string;
  uidA: string;
  uidB: string;
  members: [string, string];
  nameA: string;
  nameB: string;
  codeA: string;
  codeB: string;
  requestId: string;
}

export interface MatchInviteDoc {
  id: string;
  fromUid: string;
  toUid: string;
  fromName: string;
  toName: string;
  roomCode: string;
  stageId: StageId;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
}

export interface MatchRecordDoc {
  matchId: string;
  player1Uid: string;
  player2Uid: string;
  player1Name: string;
  player2Name: string;
  fighter1: FighterId;
  fighter2: FighterId;
  winnerUid: string;
  roomCode: string;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateFriendCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

function sanitizeDisplayName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
  return cleaned.length >= 2 ? cleaned : 'Shinobi';
}

export function getCanonicalPairId(uid1: string, uid2: string): { id: string; uidA: string; uidB: string } {
  if (uid1 < uid2) return { id: `${uid1}_${uid2}`, uidA: uid1, uidB: uid2 };
  return { id: `${uid2}_${uid1}`, uidA: uid2, uidB: uid1 };
}

export async function ensurePlayerProfile(
  user: User,
  defaultFighter: FighterId = 'goku'
): Promise<PlayerProfile> {
  const uid = user.uid;
  const profileRef = doc(db, 'profiles', uid);
  const privateRef = doc(db, 'usersPrivate', uid);

  try {
    const existingSnap = await getDoc(profileRef);
    if (existingSnap.exists()) {
      const data = existingSnap.data() as PlayerProfile;
      // Keep status online cleanly without touching immutable fields
      if (data.status !== 'online') {
        await updateDoc(profileRef, { status: 'online', updatedAt: serverTimestamp() });
      }
      return { ...data, status: 'online' };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `profiles/${uid}`);
  }

  const displayName = sanitizeDisplayName(user.displayName || user.email?.split('@')[0] || 'Fighter');
  const email = (user.email || 'user@example.com').slice(0, 200);

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateFriendCode();
    const codeRef = doc(db, 'friendCodes', code);
    try {
      const codeSnap = await getDoc(codeRef);
      if (codeSnap.exists()) continue;

      const batch = writeBatch(db);
      batch.set(codeRef, {
        code,
        uid,
        createdAt: serverTimestamp(),
      });
      batch.set(profileRef, {
        uid,
        displayName,
        friendCode: code,
        favoriteFighter: defaultFighter,
        wins: 0,
        losses: 0,
        status: 'online',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(privateRef, {
        uid,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return {
        uid,
        displayName,
        friendCode: code,
        favoriteFighter: defaultFighter,
        wins: 0,
        losses: 0,
        status: 'online',
      };
    } catch (err) {
      if (attempt === 4) {
        handleFirestoreError(err, OperationType.CREATE, `profiles/${uid}`);
      }
    }
  }

  throw new Error('Could not allocate unique friend code. Please try again.');
}

export async function updateProfileSettings(
  uid: string,
  updates: {
    displayName?: string;
    favoriteFighter?: FighterId;
    status?: PlayerProfile['status'];
    equippedTitle?: TitleId | null;
  }
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.displayName !== undefined) payload.displayName = sanitizeDisplayName(updates.displayName);
  if (updates.favoriteFighter !== undefined) payload.favoriteFighter = updates.favoriteFighter;
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.equippedTitle !== undefined) payload.equippedTitle = updates.equippedTitle;
  try {
    await updateDoc(doc(db, 'profiles', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${uid}`);
  }
}

export async function fetchPlayerProfile(uid: string): Promise<PlayerProfile | null> {
  if (!uid || !auth.currentUser) return null;
  try {
    const snap = await getDoc(doc(db, 'profiles', uid));
    if (!snap.exists()) return null;
    return snap.data() as PlayerProfile;
  } catch {
    return null;
  }
}

export async function sendFriendRequestByCode(
  myProfile: PlayerProfile,
  rawCode: string
): Promise<{ ok: boolean; message: string }> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 6) {
    return { ok: false, message: 'Enter a valid 6-character friend code.' };
  }
  if (code === myProfile.friendCode) {
    return { ok: false, message: "That's your own friend code!" };
  }

  let targetUid: string | null = null;
  try {
    const codeSnap = await getDoc(doc(db, 'friendCodes', code));
    if (!codeSnap.exists()) {
      return { ok: false, message: `No player found with code ${code}.` };
    }
    targetUid = String(codeSnap.data().uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `friendCodes/${code}`);
  }

  if (!targetUid || targetUid === myProfile.uid) {
    return { ok: false, message: 'Cannot add yourself as a friend.' };
  }

  const pair = getCanonicalPairId(myProfile.uid, targetUid);
  try {
    const friendSnap = await getDoc(doc(db, 'friends', pair.id));
    if (friendSnap.exists()) {
      return { ok: false, message: 'You are already friends!' };
    }
  } catch {
    // non-existent doc check may return permission denied only if rule blocks non-members; proceed safely
  }

  let targetProfile: PlayerProfile | null = null;
  try {
    const profSnap = await getDoc(doc(db, 'profiles', targetUid));
    if (!profSnap.exists()) {
      return { ok: false, message: 'Target profile no longer exists.' };
    }
    targetProfile = profSnap.data() as PlayerProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `profiles/${targetUid}`);
  }

  const reqId = `${myProfile.uid}_${targetUid}`;
  try {
    const existingReq = await getDoc(doc(db, 'friendRequests', reqId));
    if (existingReq.exists() && existingReq.data().status === 'pending') {
      return { ok: false, message: `Friend request to ${targetProfile!.displayName} is already pending.` };
    }
  } catch {
    // safe to continue to create
  }

  try {
    await setDoc(doc(db, 'friendRequests', reqId), {
      fromUid: myProfile.uid,
      toUid: targetUid,
      fromName: sanitizeDisplayName(myProfile.displayName),
      toName: sanitizeDisplayName(targetProfile!.displayName),
      fromCode: myProfile.friendCode,
      toCode: targetProfile!.friendCode,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ok: true, message: `Sent friend request to ${targetProfile!.displayName}!` };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `friendRequests/${reqId}`);
  }
}

export async function acceptFriendRequest(
  myProfile: PlayerProfile,
  req: FriendRequestDoc
): Promise<void> {
  if (req.toUid !== myProfile.uid) return;
  const pair = getCanonicalPairId(req.fromUid, req.toUid);
  const nameA = pair.uidA === req.fromUid ? req.fromName : req.toName;
  const nameB = pair.uidB === req.fromUid ? req.fromName : req.toName;
  const codeA = pair.uidA === req.fromUid ? req.fromCode : req.toCode;
  const codeB = pair.uidB === req.fromUid ? req.fromCode : req.toCode;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'friendRequests', req.id), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'friends', pair.id), {
      uidA: pair.uidA,
      uidB: pair.uidB,
      members: [pair.uidA, pair.uidB],
      nameA,
      nameB,
      codeA,
      codeB,
      requestId: req.id,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `friends/${pair.id}`);
  }
}

export async function removeFriendRequest(reqId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendRequests', reqId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friendRequests/${reqId}`);
  }
}

export async function declineFriendRequest(reqId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'friendRequests', reqId), {
      status: 'declined',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `friendRequests/${reqId}`);
  }
}

export async function removeFriendship(friendship: FriendshipDoc): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friends', friendship.id));
    if (friendship.requestId) {
      await deleteDoc(doc(db, 'friendRequests', friendship.requestId)).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friends/${friendship.id}`);
  }
}

export async function sendMatchInvite(
  myProfile: PlayerProfile,
  friendUid: string,
  friendName: string,
  roomCode: string,
  stageId: StageId
): Promise<string> {
  const inviteId = `inv_${myProfile.uid.slice(0, 8)}_${roomCode}_${Date.now()}`;
  try {
    await setDoc(doc(db, 'matchInvites', inviteId), {
      fromUid: myProfile.uid,
      toUid: friendUid,
      fromName: sanitizeDisplayName(myProfile.displayName),
      toName: sanitizeDisplayName(friendName),
      roomCode,
      stageId,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return inviteId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `matchInvites/${inviteId}`);
  }
}

export async function respondMatchInvite(
  inviteId: string,
  status: 'accepted' | 'declined' | 'expired'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'matchInvites', inviteId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `matchInvites/${inviteId}`);
  }
}

export async function recordOnlineMatch(
  myProfile: PlayerProfile,
  record: MatchRecordDoc
): Promise<void> {
  const didWin = record.winnerUid === myProfile.uid;
  const didLose = record.winnerUid !== 'draw' && record.winnerUid !== myProfile.uid;
  try {
    const matchRef = doc(db, 'matchHistory', record.matchId);
    const existingMatch = await getDoc(matchRef);
    if (!existingMatch.exists()) {
      await setDoc(matchRef, {
        ...record,
        members: [record.player1Uid, record.player2Uid],
        createdAt: serverTimestamp(),
      });
    }
    if (didWin || didLose) {
      const profRef = doc(db, 'profiles', myProfile.uid);
      const profSnap = await getDoc(profRef);
      if (profSnap.exists()) {
        const cur = profSnap.data() as PlayerProfile;
        await updateDoc(profRef, {
          wins: cur.wins + (didWin ? 1 : 0),
          losses: cur.losses + (didLose ? 1 : 0),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    console.warn('Could not save online match record:', err);
  }
}

export function subscribeFriendRequests(
  uid: string,
  onData: (items: FriendRequestDoc[]) => void
): () => void {
  const path = 'friendRequests';
  const q = query(
    collection(db, path),
    or(where('fromUid', '==', uid), where('toUid', '==', uid)),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const out: FriendRequestDoc[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRequestDoc, 'id'>) }))
        .filter((r) => r.status === 'pending');
      onData(out);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeFriends(
  uid: string,
  onData: (items: FriendshipDoc[]) => void
): () => void {
  const path = 'friends';
  const q = query(collection(db, path), where('members', 'array-contains', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const out: FriendshipDoc[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FriendshipDoc, 'id'>),
      }));
      onData(out);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeMatchInvites(
  uid: string,
  onData: (items: MatchInviteDoc[]) => void
): () => void {
  const path = 'matchInvites';
  const q = query(
    collection(db, path),
    or(where('toUid', '==', uid), where('fromUid', '==', uid)),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => {
      const out: MatchInviteDoc[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<MatchInviteDoc, 'id'>) }))
        .filter((inv) => inv.status === 'pending');
      onData(out);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeMatchHistory(
  uid: string,
  onData: (items: MatchRecordDoc[]) => void
): () => void {
  const path = 'matchHistory';
  const q = query(collection(db, path), where('members', 'array-contains', uid), limit(25));
  return onSnapshot(
    q,
    (snap) => {
      const out: MatchRecordDoc[] = snap.docs.map((d) => d.data() as MatchRecordDoc);
      onData(out);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}
