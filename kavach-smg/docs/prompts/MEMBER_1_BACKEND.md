Member 1 Runbook: Lead (Stage 0 Skeleton, Core DB, Auth & Shared Shell)

Branch: feature/core (after pushing Stage 0 to main and creating dev)
Allowed Files:
• GEMINI.md, .gitignore, docs/**
• server/package.json, server/tsconfig.json, server/.env.example
• server/prisma/schema.prisma, server/prisma/guards.sql
• server/src/{index,app,db,env}.ts, server/src/shared/types.ts
• server/src/middleware/{auth,duty,error}.ts
• server/src/services/{audit,storage,socket,touch}.ts
• server/src/routes/{auth,users,checkposts,assignments}.ts
• client/package.json, client/vite.config.ts, client/index.html
• client/src/{main,App}.tsx, client/src/shared/**, client/src/components/ui/**
(Note: Create minimal compiling stubs in Members 2/3/4 files ONLY during Stage 0 before they branch. Never touch their files after Stage 0!)

STAGE 0 (URGENT — Run First Before Teammates Branch): Full Monorepo Skeleton & Contracts

Paste this exact prompt into Google Antigravity:
Read GEMINI.md, docs/2_DATABASE_SCHEMA.md, docs/3_API_CONTRACTS.md, docs/5_UI_PANELS_AND_GIS.md, and docs/7_PARALLEL_BUILD_AND_DEMO.md.
Execute Member 1 - Stage 0 (Monorepo Skeleton, All Dependencies & Compiling Stubs).
Build the complete compiling TypeScript skeleton so Members 2, 3, and 4 never have to touch package.json, types.ts, app.ts, or App.tsx:

1. server/package.json & server/tsconfig.json & server/.env.example: Include ALL server dependencies needed by all 4 members (express, cors, socket.io, @prisma/client, prisma, jsonwebtoken, bcryptjs, multer, sharp, zod, @google/genai, tsx, TypeScript @types/*). Configure env vars (DATABASE_URL, DIRECT_URL, JWT_SECRET, QR_SECRET, FILE_URL_SECRET, GEMINI_API_KEY, GEMINI_MODEL, POLL_SECONDS, CHECKIN_MAX_DISTANCE_M, QR_MAX_DISTANCE_M, SEED_PASSWORD, DEMO_MODE).
2. server/prisma/schema.prisma & server/prisma/guards.sql: Copy docs/2_DATABASE_SCHEMA.md verbatim.
3. server/src/shared/types.ts: Copy ALL TypeScript interfaces and types from docs/3_API_CONTRACTS.md verbatim.
4. server/src/app.ts & server/src/index.ts: Mount every /api/*router (auth, users, checkposts, assignments, dashboard, rules, cases, inspections, evidence, vehicles, ocr, visits, tips, alerts) plus /files/:name outside /api, and place clean compiling Express Router() stubs in Member 2/3/4 route files (qr.ts, geo.ts, inactivePoller.ts, and their routes/*.ts) so npm run build passes immediately.
5. client/package.json, client/vite.config.ts (proxy /api, /files, and /socket.io to backend), client/index.html: Include ALL client dependencies needed by all 4 members (react, react-dom, react-router-dom, socket.io-client, leaflet, react-leaflet, idb, html5-qrcode, qrcode.react or qrcode, lucide-react, Tailwind CSS, @types/leaflet).
6. client/src/App.tsx, client/src/main.tsx, and minimal compiling stubs for AdminRoutes.tsx, FieldRoutes.tsx, CheckingRoutes.tsx, and client/src/extras/{TipModal,TipsInbox}.tsx matching the exact stub contracts (TipModal({ checkpost_id, onClose }) and TipsInbox()).
Action after Stage 0: Run npm install in both server/ and client/, verify tsc --noEmit passes in both, push to main, create dev, push dev, and tell Members 2, 3, and 4 to branch off origin/dev now!

STAGE 1: Core Services, Middleware, Auth, Users, Checkposts, Assignments & Shared Client

(Run on branch feature/core — NEVER touch Member 2, 3, or 4 files from this point on!)
Paste this exact prompt into Google Antigravity:
Read GEMINI.md, docs/2_DATABASE_SCHEMA.md, docs/3_API_CONTRACTS.md, docs/4_SECURITY_TIMERS_CRYPTO.md, and docs/5_UI_PANELS_AND_GIS.md.
Execute Member 1 - Stage 1 (Core Services, Auth/Posts/Assignments APIs & Shared Frontend).
STRICT FILE BOUNDARY: You are Member 1 on feature/core. ONLY edit server/src/{index,app,db,env}.ts, server/src/middleware/{auth,duty,error}.ts, server/src/services/{audit,storage,socket,touch}.ts, server/src/routes/{auth,users,checkposts,assignments}.ts, client/src/{main,App}.tsx, client/src/shared/**, and client/src/components/ui/**. NEVER edit any file owned by Member 2, 3, or 4!
Implement completely with zero placeholders:

1. middleware/auth.ts (allow(...roles) verifying HS256 JWT + is_active), middleware/duty.ts (requireDuty(user_id, checkpost_id, at) supporting device_time within 24h for offline inspections), and middleware/error.ts (formatting {"error":{"code","message","fields"}} with 400/401/403/404/409).
2. services/audit.ts (append-only audit_logs writer), services/socket.ts (Socket.IO JWT handshake joining admin, user:{user_id}, and assigned checkpost:{checkpost_id} rooms + typed emit helpers for seizure:new, checkpost:inactive, checkpost:active, alert:lookout, visit:verified), services/touch.ts (exact touch(checkpost_id) logic from docs/4_SECURITY_TIMERS_CRYPTO.md Section E resolving open inactive alerts and emitting checkpost:active), and services/storage.ts (saveEvidence with PNG/JPEG magic-byte check, SHA-256 file_hash, 'wx' non-overwrite local/Supabase save, plus /files/:name?exp=&sig= HMAC timingSafeEqual verification and SHA-256 recomputation returning 409 + auditing "evidence_tampered" on mismatch!).
3. routes/auth.ts (POST /api/login), routes/users.ts (GET, POST, PATCH /api/users, min 8 char password, never returning password_hash), routes/checkposts.ts (GET, POST, PATCH /api/checkposts returning CheckpostView[] with has_open_case, scoped for field/checking, plus POST /api/checkposts/:checkpost_id/heartbeat returning 409 if closed and GET /api/checkposts/:checkpost_id/qr-token delegating to services/qr.ts), and routes/assignments.ts (GET, POST /api/assignments rejecting overlapping field shifts with 409, handling action: 'check_in' with GPS distance verification against CHECKIN_MAX_DISTANCE_M without blocking missing GPS, auditing location_verified, and calling touch()).
4. Client shared layer in client/src/shared/: api.ts (Bearer token attachment + 401 handler), socket.ts (io({ auth: { token } }) + reconnect listener), formatIST.ts (Asia/Kolkata medium date / short time), auth.tsx (persisting token & active assignment in localStorage), RoleGuard.tsx, and Login.tsx (routing /login -> /admin, /field, or /checking by role).
Action after Stage 1: Run npx prisma db push and execute server/prisma/guards.sql against Supabase/Postgres. Verify DELETE fails in SQL and all 4 roles/logins pass once Member 4's seed.ts merges!

STAGE 2: Integration Lead, Poller Wiring & Security Hardening

Paste this exact prompt into Google Antigravity after merging Member 2, 3, and 4 PRs into dev:
Read GEMINI.md, docs/3_API_CONTRACTS.md, docs/4_SECURITY_TIMERS_CRYPTO.md, and docs/7_PARALLEL_BUILD_AND_DEMO.md.
Execute Member 1 - Stage 2 (Integration Hardening & Security Verification).
STRICT FILE BOUNDARY: Only edit Member 1 owned files (server/src/{index,app,db,env}.ts, server/src/middleware/*, server/src/services/{audit,storage,socket,touch}.ts, server/src/routes/{auth,users,checkposts,assignments}.ts, client/src/shared/*).
Verify and harden:

1. Ensure server/src/index.ts cleanly starts inactivePoller once on server boot.
2. Ensure POST /api/tips bypasses access-logging / trust proxy IP leakage in app.ts per docs/4_SECURITY_TIMERS_CRYPTO.md Section D.
3. Ensure all Decimal money fields from Prisma serialize cleanly as JS number across JSON responses, all role scopes return 403 when accessing unassigned posts, and tsc --noEmit passes across both server/ and client/.
