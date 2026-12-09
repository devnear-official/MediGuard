# MongoDB schema (Mongoose models in `apps/api/src/models`)

Embedded vs referenced follows access patterns: child data that is always read with its parent is embedded.

| Collection | Notes / indexes |
|---|---|
| `users` | email (unique), `passwordHash` (`select:false`), `roles[]`, `status`, `tokenVersion` (revokes sessions), `mustChangePassword`, `consents[]` |
| `authtokens` | hashed refresh/reset tokens; TTL index on `expiresAt`; refresh-token `family` for reuse detection |
| `familymembers` | `ownerId`, `linkedUserId`; partial unique index → one `self` per owner |
| `caregiverpermissions` | `familyMemberId`, `caregiverUserId`, `accessLevel`, `status`, hashed `inviteCodeHash` (unique, partial), `expiresAt` |
| `medicalrecords` | `memberId`+`recordDate`; text index (title, provider, description, OCR text, tags); `file{publicId,resourceType,url,format,mimeType,size}` |
| `prescriptions` | embeds `items[]`; `extractionRaw` (engine output, audit), `extractionStatus`, `confirmedAt` |
| `allergies`, `medicalconditions`, `doctorvisits`, `healthmetrics`, `healthgoals`, `appointments`, `healthexpenses` | all carry `memberId`, compound indexes on date |
| `labreports` | embeds `results[]` (flag computed server-side from the supplied range; originals untouched) |
| `medications` | embeds `schedules[]`; `memberId`+`status` |
| `medicationlogs` | unique `(medicationId, scheduledFor)` → idempotent logging; stock adjusted on status change |
| `emergencyprofiles`, `emergencyaccesslogs` | disabled by default; token stored hashed |
| `recordshares` | model only (routes not built yet) |
| `notifications`, `auditlogs` | audit stores actions + ids only, never medical content |
| `organizations` | `type`, `district`, GeoJSON `location` (2dsphere), text index, `status`, `hoursVerified` (hours public only if verified) |
| `orgassignments` | `(userId, orgId)` unique; `permissions[] ∈ view|edit` — the only source of org-level admin authority |
| `scanjobs` | `status` queued→processing→needs_review→confirmed (or failed/rejected), `result` (raw engine output), `reviewed` (user draft), retries in `attempts/nextAttemptAt/errorLog` |
| `systemsettings`, `metas` | super-admin switches; one-time flags (`superadmin_seeded`) |

**Not modelled yet** (existed in the previous backend): medicine catalogue/prices/interactions, pharmacy inventory, growth reference, blood donors/requests, health articles, complaints, push tokens, AI conversations.

**Data migration:** the previous backend never held real data, so nothing was migrated.