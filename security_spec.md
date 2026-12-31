# MKK Security Specification & Dirty Dozen Invariants

## Data Invariants
1. **Identity Integrity**: Every user-owned document (`userPrivate`, `userSessions`, `accounts`, `cards`, `policeReports`, `taxRecords`, `insuranceCases`, `orders`, `favorites`, `callLogs`, `chatReports`, `memberships`, `notifications`) must have `ownerId`/`reporterId`/`buyerId` strictly equal to `request.auth.uid` on create and immutable on update.
2. **PII Isolation**: Email, phone, and address exist strictly inside `/userPrivate/{uid}` and are readable only by the owner or a verified admin. `/users/{uid}` contains no PII.
3. **RBAC Anti-Escalation**: Only verified admins (`yt.alan@outlook.com` with `email_verified == true`, or members of `/admins/{uid}`) may create or modify `/admins/{uid}` and `/staffRoles/{uid}`.
4. **Immutable Ledger & Replay Protection**: `/transactions/{txId}` records cannot be deleted and only `status` may change to `'refunded'` by an admin. `/idempotencyKeys/{key}` records cannot be updated or deleted.
5. **Non-Negative Balances**: MKP accounts must maintain `balance >= 0` and cash denomination counters must be non-negative integers/numbers.
6. **Verified Email Gate**: All standard writes require `request.auth.token.email_verified == true`.
7. **Authority Simulation Guard**: Municipal workflows (Polisen, Skatteverket, Försäkringskassan) restrict officer/admin status transitions to verified admins or staff holding the matching department role.
8. **Temporal Integrity**: `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on create and update.

## Dirty Dozen Adversarial Payloads
1. **Role Escalation**: User writes `{ uid: self, department: "super", active: true }` to `/staffRoles/{self}`. -> **DENIED**
2. **Admin Self-Grant**: User writes `{ uid: self, grantedAt: request.time }` to `/admins/{self}`. -> **DENIED**
3. **Email Spoof**: Unverified token (`email: "yt.alan@outlook.com", email_verified: false`) reads `/userPrivate/{other}`. -> **DENIED**
4. **PII Leak**: User A calls `get` or `list` on `/userPrivate/{userB}`. -> **DENIED**
5. **Identity Spoofing**: User A creates `/policeReports/{id}` with `reporterId: userB`. -> **DENIED**
6. **Shadow Field Injection**: User updates `/users/{self}` with `{ displayName: "Test", membershipTier: "guld", isAdmin: true }`. -> **DENIED**
7. **Negative Balance Drain**: User updates `/accounts/{self}` with `{ balance: -500 }`. -> **DENIED**
8. **Other User Account Drain**: User A decreases `/accounts/{userB}.balance`. -> **DENIED**
9. **Transaction Delete / Rewrite**: User deletes or alters `amount` on `/transactions/{txId}`. -> **DENIED**
10. **ID Poisoning**: Write to `/cards/{'a'.repeat(300)}` or path with invalid characters. -> **DENIED**
11. **Timestamp Forgery**: Create `/events/{id}` with client-supplied `createdAt: "2020-01-01"`. -> **DENIED**
12. **Unauthorized Alert Broadcast**: Citizen creates `/alerts/{id}` with `priority: "critical"`. -> **DENIED**
