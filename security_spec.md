# Firestore Security Specification — Malachi Rugby

## 1. Data Invariants
1. **Strict Ownership & Verified Email**: Every user profile and nested subcollection (`squads`, `tournaments`, `market/pool`) is readable and writable strictly by the verified authenticated user whose `request.auth.uid == userId` (`request.auth.token.email_verified == true`), with zero cross-user PII exposure or blanket `isSignedIn()` reads.
2. **Master Gate Parent Synchronization**: Subcollection writes (`squads`, `tournaments`, `market/pool`) verify parent `/userProfiles/{userId}` existence via `exists(...)` (or `existsAfter(...)` on initial atomic batch creation) and `incoming().ownerId == userId == request.auth.uid`.
3. **Immutable Provenance & Temporal Integrity**: `ownerId` and `createdAt` are immutable across updates (`incoming().ownerId == existing().ownerId && incoming().createdAt == existing().createdAt`). Creation requires `createdAt == request.time && updatedAt == request.time`; updates require `updatedAt == request.time`.
4. **No Shadow Fields or Unbounded Payloads**: Every entity enforces `keys().hasAll(...) && keys().hasOnly(...)`, strict `affectedKeys().hasOnly(...)` action branches on updates, bounded strings (`size()` checks), bounded enums (`clubTier`, `formation`, `mode`, `division`), and bounded lists (`squad.size() == 20`, `players.size() <= 24`, `participantIds.size() <= 12`, `standings.size() <= 12`, `matches.size() <= 40`).
5. **Path ID Hardening**: All document ID path variables (`userId`, `teamId`, `tournamentId`) match `^[a-zA-Z0-9_\-]+$` and length `<= 128`.
6. **Terminal State Protection**: Completed tournaments (`existing().completed == true`) cannot have results overwritten or tampered with.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-User Profile Read**: User B (`uid_b`) attempts `get(/userProfiles/uid_a)` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: User with `email_verified: false` creates `/userProfiles/{uid}` -> `PERMISSION_DENIED`.
3. **Ghost Shadow Field on Profile Create**: Include `isAdmin: true` in `/userProfiles/{uid}` -> `PERMISSION_DENIED` (`hasOnly` check).
4. **OwnerId Spoofing**: User B sets `ownerId: "uid_a"` inside `/userProfiles/uid_b` -> `PERMISSION_DENIED`.
5. **Backdated Client Timestamp**: Set `createdAt: Timestamp.fromMillis(1000)` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
6. **Negative Treasury Poisoning**: Update `/userProfiles/{uid}` with `treasury: -50000` -> `PERMISSION_DENIED`.
7. **Invalid Club Tier Enum**: Update `clubTier: "god_mode"` -> `PERMISSION_DENIED`.
8. **Club World Cup Cheat Unlock without Progression**: Update `clubWorldCupUnlocked: true` alongside unpermitted keys or invalid boolean -> `PERMISSION_DENIED`.
9. **Path ID Poisoning**: Create `/userProfiles/{uid}/squads/invalid$id..1500chars` -> `PERMISSION_DENIED`.
10. **Oversized Array Denial-of-Wallet**: Write `/userProfiles/{uid}/market/pool` with 200 items in `players` -> `PERMISSION_DENIED`.
11. **Mutate Immutable `createdAt` on Update**: Update `/userProfiles/{uid}/squads/zim` altering `createdAt` -> `PERMISSION_DENIED`.
12. **Tamper Completed Tournament**: Update `/userProfiles/{uid}/tournaments/tourn_1` when `existing().completed == true` -> `PERMISSION_DENIED`.
