# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Strict Ownership**: Every `UserProfile` under `/users/{userId}`, `CalendarEvent` under `/users/{userId}/events/{eventId}`, and `UserPreferences` under `/users/{userId}/preferences/settings` can be read, created, updated, or deleted only by the authenticated owner (`request.auth.uid == userId`), with writes requiring verified email and list disabled on `/users`.
2. **No Ghost Fields**: Both `create` and `update` reject any fields outside the explicit schema allowlist (`hasAll` + `hasOnly` + `affectedKeys().hasOnly(...)`).
3. **Immutable Ownership & Creation Time**: `ownerId` and `createdAt` can never be mutated on update.
4. **Server-Side Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
5. **Bounded Payload & Pattern Enforcement**: All strings are size-bounded (`title` 1..160, `description` <= 2000, `location` <= 300), `links` (<= 6 items) and `quickLinks` (<= 12 items) enforce strict `https?://` URL patterns (<= 500 chars), `startDate`/`endDate` match `YYYY-MM-DD`, `startTime`/`endTime` match `HH:mm`, `category` is in `['work', 'personal', 'family', 'health']`, and document IDs match `^[a-zA-Z0-9_\-]+$` with length <= 128.

## 2. The "Dirty Dozen" Attack Payloads (Must All Fail with PERMISSION_DENIED)
1. **Unauthenticated Read**: `GET /users/user123/events/evt1` with `auth == null`.
2. **Cross-User Read**: `GET /users/victimUid/events/evt1` signed in as `attackerUid`.
3. **Cross-User List**: `LIST /users/victimUid/events` signed in as `attackerUid`.
4. **Unverified Email Write**: `CREATE /users/user123/events/evt1` with `email_verified: false`.
5. **Identity Spoofing on Create**: `CREATE /users/user123/events/evt1` with `ownerId: "victimUid"` while signed in as `user123`.
6. **Shadow / Ghost Field Injection**: `CREATE /users/user123/events/evt1` including `"isAdmin": true`.
7. **Owner Reassignment on Update**: `UPDATE /users/user123/events/evt1` changing `ownerId` to `"otherUid"`.
8. **CreatedAt Tampering on Update**: `UPDATE /users/user123/events/evt1` modifying `createdAt`.
9. **Client-Forged Timestamp**: `CREATE /users/user123/events/evt1` passing `updatedAt` != `request.time`.
10. **Denial-of-Wallet Oversized String**: `CREATE /users/user123/events/evt1` with 50,000-char `title` or `description`.
11. **ID Poisoning**: `CREATE /users/user123/events/bad..id$123` violating `isValidId`.
12. **Invalid Category / Date Format**: `CREATE /users/user123/events/evt1` with `category: "admin"` or `startDate: "2026/12/10"`.
