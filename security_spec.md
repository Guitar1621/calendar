# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Central Shared Workspace Scope (`/calendars/{calendarId}`)**: Only the designated `calendarId == 'main'` workspace is accessible. Arbitrary workspace creation, root listing (`list: false`), or deletion of the workspace/settings root is strictly forbidden.
2. **Strict Schema & No Ghost Fields**: Both `create` and `update` on `SharedCalendar`, `SharedCalendarEvent`, `SharedCalendarPreferences`, and legacy `/users/{userId}` paths reject any fields outside the explicit schema allowlist (`hasAll` + `hasOnly` + `affectedKeys().hasOnly(...)`).
3. **Immutable Identifiers & Creation Time**: `calendarId` (on shared docs), `ownerId` (on user-owned docs), and `createdAt` can never be mutated on update.
4. **Server-Side Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
5. **Bounded Payload & Pattern Enforcement**: All strings are size-bounded (`title` 1..160, `description` <= 2000, `location` <= 300), `links` (<= 6 items) and `quickLinks` (<= 12 items) enforce strict `https?://` URL patterns (<= 500 chars), `images` (<= 6 items, <= 60,000 chars each, base64 data:image only), `startDate`/`endDate` match `YYYY-MM-DD`, `startTime`/`endTime` match `HH:mm`, `category` is in `['work', 'personal', 'family', 'health']`, and document IDs match `^[a-zA-Z0-9_\-]+$` with length <= 128.
6. **Legacy User Isolation (`/users/{userId}`)**: Every document under `/users/{userId}` remains strictly restricted to the verified owner (`request.auth.uid == userId`), with `list: false` on `/users`.

## 2. The "Dirty Dozen" Attack Payloads (Must All Fail with PERMISSION_DENIED)
1. **Arbitrary Workspace Creation**: `CREATE /calendars/otherWorkspace` where `calendarId != 'main'`.
2. **Workspace Root Listing**: `LIST /calendars`.
3. **Workspace / Settings Deletion**: `DELETE /calendars/main` or `DELETE /calendars/main/preferences/settings`.
4. **Shadow / Ghost Field Injection**: `CREATE /calendars/main/events/evt1` including `"isAdmin": true`.
5. **CalendarId Tampering on Update**: `UPDATE /calendars/main/events/evt1` changing `calendarId` to `"other"`.
6. **CreatedAt Tampering on Update**: `UPDATE /calendars/main/events/evt1` modifying `createdAt`.
7. **Client-Forged Timestamp**: `CREATE /calendars/main/events/evt1` passing `updatedAt` != `request.time`.
8. **Denial-of-Wallet Oversized String**: `CREATE /calendars/main/events/evt1` with 50,000-char `title` or `description`.
9. **ID Poisoning**: `CREATE /calendars/main/events/bad..id$123` violating `isValidId`.
10. **Invalid Category / Date Format**: `CREATE /calendars/main/events/evt1` with `category: "admin"` or `startDate: "2026/12/10"`.
11. **Malformed Image / XSS Link**: `CREATE /calendars/main/events/evt1` with `links: ["javascript:alert(1)"]` or unvalidated image URLs.
12. **Cross-User Legacy Read/Write**: `GET` or `CREATE` `/users/victimUid/events/evt1` as unauthenticated or `attackerUid`.
