# Akatsuki Blade Online Security Specification

## 1. Data Invariants
1. **PII Isolation**: User emails live exclusively inside `usersPrivate/{uid}`, readable and writable only by `uid`. Public `profiles/{uid}` never stores email or PII.
2. **Identity Integrity**: Every document creation must bind its owner/sender UID strictly to `request.auth.uid`, and `request.auth.token.email_verified == true`.
3. **Immutable Ownership & Timestamps**: `uid`, `friendCode`, `fromUid`, `toUid`, `player1Uid`, `player2Uid`, and `createdAt` are immutable. Timestamps must equal `request.time`.
4. **Canonical Friendships**: A `friends/{friendshipId}` doc can only be created when the corresponding `friendRequests/{requestId}` transitions to `status == 'accepted'` in the same atomic batch (`getAfter`).
5. **Terminal-State Locking**: Once a `friendRequests` or `matchInvites` document leaves `pending`, no further updates are permitted.
6. **Scoped List Queries**: Every `allow list` verifies `resource.data` against `request.auth.uid` (no blanket `isSignedIn()` list queries).
7. **ID Poisoning Guard**: Every single-doc `get`, `create`, `update`, and `delete` enforces `isValidId(id)`.
8. **Permanent Owner-Only Cloud Save**: `/userSaves/{uid}` is strictly readable and writable only by `request.auth.uid == uid`, never listable, and never deletable. All numeric bounds, map sizes, list sizes, and server timestamps are strictly validated.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. Reading another user's `/usersPrivate/{victimUid}` document.
2. Writing an `email` shadow field onto `/profiles/{myUid}`.
3. Creating `/profiles/{victimUid}` with `uid: attackerUid`.
4. Updating `/profiles/{myUid}` with `createdAt` forged to a client timestamp.
5. Listing all `/profiles`, `/friendCodes`, or `/userSaves` without strict exact `get`.
6. Sending a `/friendRequests/{id}` to yourself (`fromUid == toUid`).
7. Sender (`fromUid`) trying to self-accept their own outgoing friend request.
8. Updating an already `'declined'` or `'accepted'` friend request back to `'pending'`.
9. Creating `/friends/{pairId}` directly without an accepted `friendRequests` doc in the batch.
10. Sending a `/matchInvites/{id}` with an invalid room code (`"ab!!"` or 1000-char string).
11. Injecting a ghost field `isAdmin: true` on any profile/save/request/invite create or update.
12. Creating `/matchHistory/{id}` where `winnerUid` is a third-party UID not in `[player1Uid, player2Uid, 'draw']`.
13. Reading, modifying, or deleting another player's `/userSaves/{victimUid}` document.
14. Writing negative coins, an unbounded `unlocked` array (>64), or a forged `updatedAt` timestamp into `/userSaves/{myUid}`.
