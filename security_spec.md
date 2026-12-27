# Security Specification — HọcCùngCon

## Data Invariants
1. Every document lives under `/families/{familyId}` where `familyId == request.auth.uid`.
2. Unverified users (`request.auth.token.email_verified != true`) and unauthenticated callers are denied all read and write access.
3. No subcollection record can exist without its parent `/families/{familyId}` document existing (and `/students/{studentId}` for student sub-resources).
4. Every document `ownerId` must equal `request.auth.uid` on create and remain immutable on update.
5. Every `createdAt` timestamp must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on update.
6. All string and list fields have explicit `.size()` bounds; all document IDs match `^[a-zA-Z0-9_\-]+$` (length <= 128).
7. Chat messages and focus alerts are append-only (no update allowed from client); file chunks are immutable write-once documents.

## Dirty Dozen Adversarial Payloads
1. Cross-tenant read on `/families/otherUid/students/s1` -> `PERMISSION_DENIED`.
2. Unverified token (`email_verified: false`) attempting write to `/families/{uid}` -> `PERMISSION_DENIED`.
3. Shadow field injection `{ ...validFamily, isAdmin: true }` -> `PERMISSION_DENIED`.
4. Owner spoofing `{ ...validTask, ownerId: "attacker" }` -> `PERMISSION_DENIED`.
5. Forged timestamp `{ ...validMessage, createdAt: "2020-01-01T00:00:00Z" }` -> `PERMISSION_DENIED`.
6. Invalid ID poisoning `/families/{uid}/students/${"a".repeat(200)}` -> `PERMISSION_DENIED`.
7. Invalid PIN format `{ ...validFamily, parentPin: "abc!" }` -> `PERMISSION_DENIED`.
8. Unbounded array in schedule `{ ...validSchedule, days: [0,1,2,3,4,5,6,7,8] }` -> `PERMISSION_DENIED`.
9. Malicious link protocol `{ ...validLink, url: "javascript:alert(1)" }` -> `PERMISSION_DENIED`.
10. Oversized file chunk (`data.size() > 140000`) -> `PERMISSION_DENIED`.
11. Mutating immutable `ownerId` or `createdAt` during task update -> `PERMISSION_DENIED`.
12. Value poisoning on allowed update key (`completed: "yes"` instead of boolean) -> `PERMISSION_DENIED`.
