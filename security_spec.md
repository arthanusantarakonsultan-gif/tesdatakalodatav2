# Security Specification

## Architecture Overview
- **Authentication**: Firebase Authentication (Google Sign-In via `signInWithPopup`). Clients obtain short-lived Firebase ID tokens dynamically via `auth.currentUser.getIdToken()` and never persist bearer tokens in `localStorage` or `sessionStorage`.
- **Token Verification**: Express API routes verify every Bearer token server-side with Firebase Admin `verifyIdToken(token)`.
- **Primary Database**: Cloud SQL (PostgreSQL) via Drizzle ORM (`src/db/schema.ts`), accessed exclusively from authenticated server routes with parameterized queries.
- **Firestore**: Minimal default-deny ruleset (`firestore.rules`) retained only for connectivity check (`test/connection`), verified admin registry (`admins/{uid}`), and owner-scoped user profile mirror (`users/{uid}`).

## Access Control Invariants
1. **Default Deny**: Unmatched Firestore paths and unauthenticated Express API routes deny access (`401` / `403`).
2. **Admin Authorization**: Admin routes enforce server-verified email equal to the bootstrap admin OR `users.role == 'admin'` in Cloud SQL — never trusting client claims or request bodies.
3. **Member Access Gating**: Member Secret Keys are stored hashed (`scrypt`) with a SHA-256 lookup fingerprint and masked display label. Keys are bound to a single Firebase UID (`bound_uid`), checked for `status = 'active'` and `expires_at > NOW()` on every API call. Revocation or expiration immediately blocks access and emits an SSE invalidation event.
4. **Owner Isolation**: Collections (`user_collections`), saved items (`user_saved_items`), history (`user_history`), and service requests (`service_requests`) always filter and mutate strictly by the verified caller's `uid`.
5. **No Secrets in Source or Responses**: Connection credentials come only from environment variables (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`). Optional key vault sealing uses `SESSION_SIGNING_SECRET` with safe masked fallback. Database errors are sanitized before returning HTTP responses.
6. **SSRF & Payload Protection**: External marketplace/media fetches validate allowlisted domains and resolve DNS against private IP ranges. Bulk JSON import parsers (25 MB) are scoped strictly to admin import/restore endpoints.
