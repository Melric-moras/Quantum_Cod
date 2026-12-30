Member 3 Runbook: Field Police Mobile Panel, Inspections, Evidence, OCR & Offline Sync

Branch: feature/field
Allowed Files (STRICT — Touch NOTHING else!):
• server/src/routes/inspections.ts
• server/src/routes/evidence.ts
• server/src/routes/vehicles.ts
• server/src/routes/ocr.ts
• client/src/field/** (FieldRoutes.tsx, StartDuty.tsx, StickyBar.tsx, QrModal.tsx, VehicleForm.tsx, MatchBanner.tsx, Receipt.tsx, MyRecords.tsx, Inbox.tsx, offline/queue.ts, offline/sync.ts)

STAGE 1: Backend APIs (evidence.ts, inspections.ts, vehicles.ts, ocr.ts)

(Run immediately after branching feature/field from origin/dev)
Paste this exact prompt into Google Antigravity:
Read GEMINI.md, docs/2_DATABASE_SCHEMA.md, docs/3_API_CONTRACTS.md, and docs/4_SECURITY_TIMERS_CRYPTO.md.
Execute Member 3 - Stage 1 (Inspections, Evidence, Vehicle History & Gemini OCR Routes).
STRICT FILE BOUNDARY: You are Member 3 on feature/field. You may ONLY edit server/src/routes/evidence.ts, server/src/routes/inspections.ts, server/src/routes/vehicles.ts, and server/src/routes/ocr.ts. NEVER edit schema.prisma, types.ts, app.ts, package.json, or any other file! Import db, allow, requireDuty, saveEvidence, touch, audit, and Socket.IO emitters from Member 1's services.
Implement exact specification compliance:

1. server/src/routes/evidence.ts (POST /api/evidence, role field, checked in via requireDuty):
 • Multipart photo (max 5 MB, JPEG/PNG verified via magic bytes in saveEvidence) + EvidenceFields (checkpost_id, optional latitude, longitude, captured_at).
 • Call touch(checkpost_id), audit upload, and return { photo_id, file_hash, gps_missing_flag }.
2. server/src/routes/inspections.ts (GET, POST /api/inspections):
 • GET: Scoped by role (admin all; field & checking assigned posts only). Filters: checkpost_id, vehicle_no, from, to, result. Return all inspections columns + checkpost_name, officer_name, photo_url, passengers, documents, cash_goods (numbers), cases. For checking role, mask passengers[].id_number so ONLY the last 4 characters are shown!
 • POST (field, checked in—if is_offline & device_time provided, validate device_time is not in future and <= 24h old, and pass device_time to requireDuty):
  • Idempotency: If client_ref already exists in inspections, return the existing record with HTTP 200 and create nothing!
  • Normalise vehicle_no: uppercase, strip all spaces AND hyphens; must be 4 to 12 alphanumeric chars (^[A-Z0-9]{4,12}$).
  • Always require checkpost_id, vehicle_no, vehicle_type, movement, result.
  • When result === 'clear': require photo_id ONLY if rules.photo_required === true; reject with 400 if reason or case_no is sent.
  • When result === 'hold' or 'seized': require driver_name, reason, and photo_id. If reason is 'cash', 'goods', or 'liquor', require at least one cash_goods item with cash_amount or goods_type. Inside the same db.$transaction, create the cases row (or link case_no) and after commit emit seizure:new to admin!
  • Compute advisory warnings array: 'no_entry_record' (movement === 'exit' with no 'entry' at any post in last 24h), 'destination_mismatch' (differs from latest record in last 24h), 'over_cash_limit', 'over_goods_limit'.
  • Call touch(checkpost_id) and audit().
3. server/src/routes/vehicles.ts (GET /api/vehicles/:vehicle_no/history, all roles, all posts):
 • Normalise vehicle_no. Strict allow-list output (max 20, newest first): { vehicle_no, lookout: boolean, records: [{ inspected_at, checkpost_name, photo_url, result, reason }] } — NEVER include driver or passenger personal data! lookout is true if an unresolved, unexpired lookout alert exists for vehicle_no.
4. server/src/routes/ocr.ts (POST /api/ocr/plate, role field):
 • Multipart photo in memory (do NOT store image). Call @google/genai with env.GEMINI_MODEL and responseMimeType: 'application/json' per docs/4_SECURITY_TIMERS_CRYPTO.md Section F, validate with zod, and on any error/429/unreadable image return { vehicle_no: null, vehicle_type: null, colour: null } with HTTP 200.

STAGE 2: Field Mobile UI (StartDuty, StickyBar, QrModal, VehicleForm, Receipt, Inbox)

Paste this exact prompt into Google Antigravity:
Read GEMINI.md, docs/3_API_CONTRACTS.md, and docs/5_UI_PANELS_AND_GIS.md.
Execute Member 3 - Stage 2 (Field Police Mobile-First Panel & Fast-Lane Form).
STRICT FILE BOUNDARY: ONLY edit files inside client/src/field/**. NEVER edit package.json, App.tsx, or client/src/shared/**. Import api, socket, useAuth, formatIST from ../shared/ and TipModal from ../extras/TipModal.
Build a high-contrast, mobile-first highway inspection interface inside client/src/field/:

1. FieldRoutes.tsx & StartDuty.tsx: Fetch officer's assignments (GET /api/assignments), allow selecting shift, capture GPS check-in (POST /api/assignments with action: 'check_in'), persist active assignment in localStorage, and show "Location verified" or "Not verified" text badge.
2. StickyBar.tsx & QrModal.tsx:
 • Top bar showing post name, "No vehicles, post active" heartbeat button (POST /api/checkposts/:id/heartbeat), "Show QR" button, and "Offline queue: N" indicator.
 • QrModal.tsx calls GET /api/checkposts/:id/qr-token, renders scannable QR code + countdown timer, and automatically refetches at expires_at (shows "Needs network" if offline).
 • Include discreet "Report privately" trigger opening <TipModal checkpost_id={...} onClose={...} /> (disabled when offline per spec).
3. VehicleForm.tsx & MatchBanner.tsx:
 • "Scan plate" camera input (accept="image/*" capture="environment") -> POST /api/ocr/plate -> populates fields for officer confirmation (never blocks manual typing).
 • vehicle_no auto-uppercases and strips spaces/hyphens. On blur, fetch GET /api/vehicles/:vehicle_no/history and show MatchBanner.tsx if lookout === true or any prior hold/seized record exists (when offline, display "Match check unavailable").
 • Fast-Lane layout: 4 large primary controls (vehicle_no, vehicle_type, movement, result) + "Save check" button. Show photo capture outside accordions when rules.photo_required === true.
 • 5 Collapsible Accordions: Driver and passengers, Travel, Documents, Cash and goods, Seizure (auto-opens when result is 'hold' or 'seized'). Automatically open the matching accordion if server returns field validation errors, and clearly display returned warnings.
4. Receipt.tsx, MyRecords.tsx, & Inbox.tsx:
 • Receipt.tsx: Displays case_no or inspection_id, IST time, post name, vehicle_no, result, reason, items, QR code of inspection_id, and Print button (NO personal ID numbers; shows "Pending sync" when saved offline).
 • MyRecords.tsx: Current post's recent inspections (GET /api/inspections).
 • Inbox.tsx: Polls GET /api/alerts?kind=message every 30s + listens to Socket.IO alert:lookout, allowing 1-tap "Mark seen" (PATCH /api/alerts/:id sending checkpost_id and seen: true).

STAGE 3: Offline Queue (idb database checkmitra) & Auto-Sync Engine

Paste this exact prompt into Google Antigravity:
Read GEMINI.md, docs/3_API_CONTRACTS.md, and docs/5_UI_PANELS_AND_GIS.md Section B (Offline queue).
Execute Member 3 - Stage 3 (IndexedDB Offline Queue & Idempotent Sync).
STRICT FILE BOUNDARY: ONLY edit files inside client/src/field/** (offline/queue.ts, offline/sync.ts, VehicleForm.tsx, StickyBar.tsx, MyRecords.tsx).
Implement the exact offline specification from docs/5_UI_PANELS_AND_GIS.md:

1. offline/queue.ts: Open idb database named 'checkmitra', object store 'queue', keyPath 'client_ref'. Store exact record shape: { client_ref, user_id, body: InspectionBody, photo?: Blob, photo_fields?: EvidenceFields, photo_id?: string, status: 'pending' | 'failed', error?: string }.
2. When saving in VehicleForm.tsx while offline (or on network fetch error): generate client_ref = crypto.randomUUID(), set device_time = new Date().toISOString(), is_offline = true, enqueue in 'checkmitra', update queue count in StickyBar.tsx, and open Receipt.tsx showing "Pending sync".
3. offline/sync.ts: Trigger sync on window 'online' event, on app start, and every 30s (plus manual retry button for failed items):
 • Sync ONLY items matching the currently logged-in user_id.
 • If photo exists and photo_id is not yet stored, upload POST /api/evidence first and persist photo_id on the queued item before POST /api/inspections (so retries never re-upload the photo).
 • On 200/201, remove item from 'checkmitra' queue.
 • On 400 or 403, mark status = 'failed' with server error.message and display in UI — NEVER drop failed records silently!
 • On network error or 5xx, keep 'pending' to retry. On 401, prompt officer to log in again while keeping the queue intact.
