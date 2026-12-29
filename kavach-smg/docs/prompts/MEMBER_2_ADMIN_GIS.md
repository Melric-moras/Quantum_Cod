Member 2 Runbook: Admin GIS Map, Rules, Cases, Dashboard & Reports

Branch: feature/admin
Allowed Files (STRICT — Touch NOTHING else!):
• server/src/routes/dashboard.ts
• server/src/routes/rules.ts
• server/src/routes/cases.ts
• client/src/admin/** (AdminRoutes.tsx, MapPage.tsx, StatsBar.tsx, PostDrawer.tsx, PostsPage.tsx, PostForm.tsx, AssignmentForm.tsx, RulesPage.tsx, CasesPage.tsx, CaseDrawer.tsx, LookoutBroadcaster.tsx, MessageForm.tsx, ReportsPage.tsx, bypassRoutes.ts)

STAGE 1: Backend APIs (dashboard.ts, rules.ts, cases.ts)

(Run immediately after branching feature/admin from origin/dev)
Paste this exact prompt into Google Antigravity:
Read GEMINI.md, docs/2_DATABASE_SCHEMA.md, docs/3_API_CONTRACTS.md, and docs/4_SECURITY_TIMERS_CRYPTO.md.
Execute Member 2 - Stage 1 (Dashboard, Rules & Cases Backend Routes).
STRICT FILE BOUNDARY: You are Member 2 on feature/admin. You may ONLY edit server/src/routes/dashboard.ts, server/src/routes/rules.ts, and server/src/routes/cases.ts. NEVER edit schema.prisma, types.ts, app.ts, package.json, or any other file! Import db, allow, requireDuty, audit, io / socket emitters, and shared types from Member 1's modules.
Implement exact specification compliance:

1. server/src/routes/dashboard.ts (GET /api/dashboard, role: admin):
 • Compute "Today" using the current IST (Asia/Kolkata) calendar day converted to UTC bounds.
 • Return exact shape: { active_posts, inactive_posts, closed_posts, vehicles_today, open_cases, seized_cash, by_checkpost: [{ checkpost_id, checkpost_name, entries, exits, seized_cash, open_cases }], by_vehicle_type: { car, truck, two_wheeler, bus, other }, recent_visits }.
 • seized_cash sums cash_goods.cash_amount (returned as number) for seized inspections whose case approval_status !== 'rejected'.
2. server/src/routes/rules.ts (GET /api/rules for all roles; PATCH /api/rules for admin):
 • Validate cash_limit >= 0, goods_limit >= 0, inactive_minutes integer 1 to 240.
 • Update rule_id = 1 with changed_by = req.user.user_id, changed_at = new Date(), return money limits as number, and write an audit_logs entry.
3. server/src/routes/cases.ts (GET, POST /api/cases and PATCH /api/cases/:case_no):
 • GET: admin sees all cases; field sees only cases belonging to posts in their assignments. Include vehicle_no and checkpost_name (and full inspection details when needed).
 • POST (field, checked in): CaseCreateBody, verify linked inspection is 'hold' or 'seized', create case, audit, and emit seizure:new to admin room.
 • PATCH /:case_no: admin may update case_status, approval_status, assigned_to, and action_note. field may ONLY append action_note or set case_status = 'acknowledged' when assigned_to === req.user.user_id (approval_status is strictly admin only -> 403 for field). Append action_note preserving history formatted exactly as "ISO time | user | text" (newline-separated) and write to audit_logs.

STAGE 2: Shivamogga GIS Map, Checkpost/Shift Forms & Dynamic Rules UI

Paste this exact prompt into Google Antigravity:
Read GEMINI.md, docs/3_API_CONTRACTS.md, and docs/5_UI_PANELS_AND_GIS.md.
Execute Member 2 - Stage 2 (Admin Shell, GIS Map, Checkposts & Rules UI).
STRICT FILE BOUNDARY: ONLY edit files inside client/src/admin/**. NEVER edit package.json, App.tsx, or client/src/shared/**. Import api, socket, useAuth, formatIST from ../shared/ and TipsInbox from ../extras/TipsInbox.
Implement completely inside client/src/admin/:

1. AdminRoutes.tsx: Clean Government Command layout with navigation for /admin (GIS Map), /admin/posts, /admin/cases, /admin/rules, /admin/alerts, /admin/tips (renders <TipsInbox />), and /admin/reports. Every list must have loading, empty, and error states, and show status with text (not colour alone).
2. bypassRoutes.ts: Exact dashed bypass polylines from docs/5_UI_PANELS_AND_GIS.md Section A with map legend "Illustrative, not surveyed".
3. MapPage.tsx, StatsBar.tsx, & PostDrawer.tsx:
 • Full-screen React-Leaflet map centred at [13.93, 75.57], zoom 9, OpenStreetMap tiles with attribution.
 • Custom L.divIcon pins: active = solid green; inactive = amber with "No signal / Inactive" text badge; closed = muted slate; has_open_case === true = pulsing red ring AROUND the pin (respect prefers-reduced-motion).
 • Station filter (station_name) and Taluk filter using the exact station->taluk client map (Thirthahalli PS->Thirthahalli, Kumsi PS->Shivamogga, Soraba PS->Soraba, Sagara Rural PS->Sagara, Shikaripura PS->Shikaripura, Bhadravathi Old Town PS->Bhadravathi, Tunga Nagar PS->Shivamogga, Hosanagara PS->Hosanagara, else "Other").
 • Clicking any pin opens PostDrawer.tsx showing post details, assigned staff, entry/exit counts, seized cash, open cases, last_update_at (IST), and last visit.
 • Live Socket.IO handlers for seizure:new (toast + refetch), checkpost:inactive, checkpost:active, and visit:verified.
4. PostsPage.tsx, PostForm.tsx, & AssignmentForm.tsx: Add checkpost by clicking on the map or "Use my location" button (navigator.geolocation), edit/close/reopen checkposts (POST, PATCH /api/checkposts), create/disable officer accounts (GET, POST, PATCH /api/users), and assign shifts (GET, POST /api/assignments).
5. RulesPage.tsx: Edit cash_limit, goods_limit, photo_required, and inactive_minutes, including a prominent 1-click "1 (demo)" quick button for inactive_minutes (PATCH /api/rules).

STAGE 3: Case Approval Drawer, Lookout/Message Broadcaster & CSV/Print Reports

Paste this exact prompt into Google Antigravity:
Read GEMINI.md, docs/3_API_CONTRACTS.md, and docs/5_UI_PANELS_AND_GIS.md.
Execute Member 2 - Stage 3 (Cases Slide-Over, Lookout Alerts & Reports).
STRICT FILE BOUNDARY: ONLY edit files inside client/src/admin/**.
Implement completely:

1. CasesPage.tsx & CaseDrawer.tsx: Filterable cases table + slide-over drawer displaying every inspections, passengers, documents, and cash_goods field (showing officer & checkpost names instead of UUIDs), evidence photo preview, prominent red warning if gps_missing_flag === true, clearly stating rule thresholds are advisory flags requiring authorised officer decision, controls to approve or reject (approval_status), assign officer (assigned_to), update case_status, and append/view chronological action_note history.
2. LookoutBroadcaster.tsx & MessageForm.tsx (/admin/alerts): Select a hold or seized inspection to broadcast a BOLO lookout alert (POST /api/alerts with kind: 'alert', target_posts, expires_at), send operational messages (kind: 'message'), and display per-post seen_at status (GET /api/alerts).
3. ReportsPage.tsx (/admin/reports): Filter inspections & cases by date range, checkpost, and police station. Build CSV export in browser (CRITICAL security rule from docs/5_UI_PANELS_AND_GIS.md: prefix any cell starting with =, +, -, or @ with a single quote ' to prevent CSV formula injection!) and PDF export via clean @media print stylesheet + window.print().
