Member 4 Runbook: Seed Data, Rotating QR/Geo, Poller, Visits/Tips/Alerts & Checking UI

Branch: feature/checking
Allowed Files (STRICT — Touch NOTHING else!):
• server/prisma/seed.ts
• server/src/services/qr.ts
• server/src/services/geo.ts
• server/src/jobs/inactivePoller.ts
• server/src/routes/visits.ts
• server/src/routes/tips.ts
• server/src/routes/alerts.ts
• client/src/checking/**(CheckingRoutes.tsx, PostList.tsx, InactiveFeed.tsx, QrScanner.tsx, GpsCheck.tsx, ChecklistForm.tsx, InactiveReason.tsx)
• client/src/extras/** (TipModal.tsx, TipsInbox.tsx)

STAGE 1: Seed Script, Crypto QR/Geo, 30-Min Poller & Backend Routes (visits, tips, alerts)

(Run immediately after branching feature/checking from origin/dev)
Paste this exact prompt into Google Antigravity:
Read GEMINI.md, docs/2_DATABASE_SCHEMA.md, docs/3_API_CONTRACTS.md, docs/4_SECURITY_TIMERS_CRYPTO.md, and docs/6_SHIVAMOGGA_SEED_DATA.md.
Execute Member 4 - Stage 1 (Seed Data, QR/Geo Services, Inactive Poller & Visits/Tips/Alerts Routes).
STRICT FILE BOUNDARY: You are Member 4 on feature/checking. You may ONLY edit server/prisma/seed.ts, server/src/services/qr.ts, server/src/services/geo.ts, server/src/jobs/inactivePoller.ts, server/src/routes/visits.ts, server/src/routes/tips.ts, and server/src/routes/alerts.ts. NEVER edit schema.prisma, types.ts, app.ts, package.json, or any other file!
Implement exact specification compliance:

1. server/prisma/seed.ts: Copy the exact idempotent seed implementation from docs/6_SHIVAMOGGA_SEED_DATA.md verbatim (honoring SEED_PASSWORD >= 8 chars and DEMO_MODE === 'true' leaving field_ayanur unassigned for the live venue demo).
2. server/src/services/qr.ts & server/src/services/geo.ts: Exact 60-second window HMAC-SHA256 makeQr / readQr (timingSafeEqual, 1-window grace) and haversine meter calculator from docs/4_SECURITY_TIMERS_CRYPTO.md Section C.
3. server/src/jobs/inactivePoller.ts: Exact single-flight busy interval poller (env.POLL_SECONDS * 1000) from docs/4_SECURITY_TIMERS_CRYPTO.md Section E that flips stale 'active' posts past rules.inactive_minutes to 'inactive', creates ONE deduplicated inactive alert targeting assigned active checking officers, emits checkpost:inactive, and logs system audit_logs.
4. server/src/routes/visits.ts (POST /api/visits, role checking):
 • Verify readQr(body.qr_token) -> verify checking officer holds an active assignment to that checkpost_id -> compute distance_meters via haversine and check <= env.QR_MAX_DISTANCE_M (default 150m).
 • If token invalid, unassigned, or distance_meters > QR_MAX_DISTANCE_M, audit the failed attempt and return 403 without creating a visits row!
 • On success, create visits row, call touch(checkpost_id), audit, emit visit:verified to admin and checkpost:{id}, and return { visit_id, checkpost_id, visit_at, distance_meters, location_verified: true }.
5. server/src/routes/tips.ts (POST, GET /api/tips and PATCH /api/tips/:tip_id):
 • POST (field): Exact zero-trace implementation from docs/4_SECURITY_TIMERS_CRYPTO.md Section D! Immediately delete req.user, strip authorization, x-forwarded-for, x-real-ip, forwarded headers, validate tip_text (10–1000 chars), round created_at to UTC midnight (00:00:00.000Z), strip image EXIF via sharp(buf).rotate().jpeg().toBuffer(), save locally + reset file mtime/atime via fs.utimes to UTC midnight, write ZERO audit_logs and ZERO Socket.IO events, and return 201 {"received":true}.
 • GET & PATCH /:tip_id: Strictly allow('admin') only.
6. server/src/routes/alerts.ts (GET, POST, PATCH /api/alerts):
 • Handle both kind=alert (alerts + alert_targets) and kind=message (messages + message_targets) per docs/3_API_CONTRACTS.md Endpoint 15, emitting alert:lookout to admin and target checkpost:{id} rooms when a lookout is created.

STAGE 2: Anonymous Tips UI (extras/) & Checking Officer Mobile UI (checking/)

Paste this exact prompt into Google Antigravity:
Read GEMINI.md, docs/3_API_CONTRACTS.md, and docs/5_UI_PANELS_AND_GIS.md Section C.
Execute Member 4 - Stage 2 (Extras Tip Components & Checking Officer Mobile Panel).
STRICT FILE BOUNDARY: ONLY edit files inside client/src/extras/** and client/src/checking/**. NEVER edit package.json, App.tsx, or client/src/shared/**. Import api, socket, useAuth, and formatIST from ../shared/.
Implement completely:

1. client/src/extras/TipModal.tsx & TipsInbox.tsx:
 • Export TipModal({ checkpost_id, onClose }: { checkpost_id?: string; onClose: () => void }): Multipart POST /api/tips with tip_text (10–1000 chars), optional vehicle_no, optional checkpost_id, optional photo file, and honest privacy note stating no sender ID or timestamp precision is stored in the app. Disable submit if offline.
 • Export TipsInbox(): Admin view fetching GET /api/tips, showing text, optional vehicle_no, photo preview, UTC-day date, and tip_status updater (PATCH /api/tips/:tip_id -> new | reviewed | actioned).
2. client/src/checking/ following the EXACT route order from docs/5_UI_PANELS_AND_GIS.md Section C (Checklist FIRST, then QR Scan within the 60s window!):
 • /checking (PostList.tsx & InactiveFeed.tsx): Assigned checkposts (GET /api/checkposts) with text+colour status, live GPS distance from officer, and "Start Visit" button -> navigates to /checking/visit. Live InactiveFeed listening to GET /api/alerts?kind=alert and Socket.IO checkpost:inactive, linking to /checking/alerts/:alert_id.
 • /checking/visit (ChecklistForm.tsx): Collects all 5 boolean checks (officers_present, register_matches, evidence_checked, seized_items_secured, device_working) + visit_remarks FIRST, holds state, and advances to /checking/scan.
 • /checking/scan (QrScanner.tsx & GpsCheck.tsx): Uses html5-qrcode camera scanner (plus manual token input fallback if camera permission fails), reads current navigator.geolocation, immediately submits POST /api/visits, displays verified distance_meters on success, or clearly explains "QR expired (>1 min)" vs "Too far (>150m from checkpost)" on 403 error.
 • /checking/alerts/:alert_id (InactiveReason.tsx): Submits PATCH /api/alerts/:alert_id with resolved: true and resolution_note prefixed with standardized category (Poor network, Unmanned, Device problem, No traffic, Other).

STAGE 3: End-to-End 5-Stage Checklist & 3-Minute Demo Rehearsal Lead

Once all 4 branches merge into dev, run the verification suite from docs/7_PARALLEL_BUILD_AND_DEMO.md:

1. In /server with DEMO_MODE=true and SEED_PASSWORD set:
 • Run npx prisma db push --force-reset
 • Run guards.sql
 • Run npx tsx prisma/seed.ts
2. Verify all Stages 1–4 checkboxes in docs/7_PARALLEL_BUILD_AND_DEMO.md (especially SQL DELETE rejection, 4-field clear save, seizure:new toast, PII-free KA14MA4821 lookout match, 1-minute inactive deduplicated alert, 60s QR + 150m distance check, zero-trace tips row, and single offline sync).
3. Rehearse the 3-Minute Script 3 times across your 4 screens (Admin laptop, field_ayanur phone, field_agumbe screen, checking_dysp phone) and record 1 clean backup video!
