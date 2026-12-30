# UI, routes and GIS

Shared (client/src/shared): api.ts (adds token, handles 401), socket.ts, auth.tsx, formatIST.ts, RoleGuard.tsx, Login.tsx.
formatIST: `new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})`.
Route /login → /admin, /field or /checking by role. Every list has loading, empty and error states. Status is shown with text, not colour alone.

## A. Admin (/admin)

| Route | Component | Behaviour |
| --- | --- | --- |
| /admin | MapPage, StatsBar, PostDrawer | Full-screen map centred 13.93, 75.57, zoom 9, OSM tiles with attribution. Clicking a pin shows post details, staff, counts, cash, cases, last update, last visit |
| /admin/posts | PostsPage, PostForm, AssignmentForm | Add by map click or "Use my location"; edit; close or reopen; assign officers and shifts. Officer create and disable |
| /admin/rules | RulesPage | cash_limit (50000), goods_limit (10000), photo_required (off), inactive_minutes (30, quick button "1 (demo)") |
| /admin/cases | CasesPage, CaseDrawer | Slide-over with inspection, photo, gps_missing_flag warning, approve or reject, assign, status, notes history |
| /admin/alerts | LookoutBroadcaster, MessageForm | Choose seized or held inspection, target posts, expiry; show seen per post |
| /admin/tips | extras/TipsInbox | Admin only; photo, text, tip_status |
| /admin/reports | ReportsPage | Filter by dates, post, station. CSV built in browser (prefix cells starting = + - @ with '). PDF via a print stylesheet and window.print |

Pins (L.divIcon):

- active: solid green
- inactive: amber, badge "No signal / Inactive"
- closed: muted slate
- has_open_case: pulsing red ring AROUND any pin above (no pulse if prefers-reduced-motion)

Filters: station from station_name; taluk from this client map:
Thirthahalli PS→Thirthahalli, Kumsi PS→Shivamogga, Soraba PS→Soraba, Sagara Rural PS→Sagara, Shikaripura PS→Shikaripura, Bhadravathi Old Town PS→Bhadravathi, Tunga Nagar PS→Shivamogga, Hosanagara PS→Hosanagara. Unknown → "Other".

Bypass lines: client/src/admin/bypassRoutes.ts, dashed, legend "Illustrative, not surveyed":

```ts
export const bypassRoutes: { name: string; points: [number, number][] }[] = [
  { name: 'Sample bypass near Bhadravathi', points: [[13.87, 75.67], [13.82, 75.66], [13.80, 75.72]] },
  { name: 'Sample bypass near Ayanur', points: [[14.03, 75.40], [13.96, 75.39], [13.96, 75.47]] },
];
```

Live: seizure:new shows a toast and refetches; inactive, active and visit events update pins.

## B. Field (/field), mobile-first

1. StartDuty: assignment selector, GPS check-in, show "Location verified" or "Not verified".
2. StickyBar: post name; "No vehicles, post active" (heartbeat); "Show QR" modal (QrModal, refetch at expires_at, needs network); "Offline queue: N".
3. VehicleForm (Fast-Lane):
   - "Scan plate" → OCR → officer confirms. vehicle_no input auto-uppercase.
   - On blur, fetch history; MatchBanner if lookout or any hold/seized record. Offline shows "Match check unavailable".
   - Four large controls: vehicle_no, vehicle_type, movement, result. "Save check" button. Photo field appears outside accordions when photo_required.
   - Accordions: Driver and passengers, Travel, Documents, Cash and goods, Seizure (opens automatically for hold or seized).
   - Server validation errors open the matching accordion. Show returned warnings.
4. Receipt: case_no or inspection_id, IST time, post, vehicle_no, result, reason, items, QR of the inspection_id, print button. No ID numbers.
5. MyRecords, Inbox for messages and lookouts (mark seen), extras/TipModal (small "Report privately" link; disabled offline).

Offline queue (idb database checkmitra, store queue, key client_ref):
`{client_ref, user_id, body: InspectionBody, photo?: Blob, photo_fields?: EvidenceFields, photo_id?, status: 'pending'|'failed', error?}`

- On save with no network: client_ref = crypto.randomUUID(), device_time = now, is_offline = true.
- On "online", app start and every 30 s: upload photo, store photo_id, POST inspection, remove from queue.
- 400 or 403 → mark failed and show it; never drop silently. Network or 5xx → retry. 401 → ask to log in again, keep queue.
- Sync only items of the logged-in user_id. Receipt offline says "Pending sync".
- Keep token and assignment in localStorage. Reloading the page with no network is not supported (no service worker).

## C. Checking (/checking), mobile-first

| Route | Component | Behaviour |
| --- | --- | --- |
| /checking | PostList, InactiveFeed | Assigned posts with status and distance; live inactive alerts |
| /checking/visit | ChecklistForm | Officers present, register matches, evidence checked, seized items secured, device working; visit_remarks |
| /checking/scan | QrScanner, GpsCheck | html5-qrcode plus current position; show distance after submit; explain expired QR or too far |
| /checking/alerts/:alert_id | InactiveReason | resolution_note starting with: Poor network, Unmanned, Device problem, No traffic, Other |

Collect the checklist FIRST, then scan and submit within the QR window:
/checking/visit → /checking/scan → POST /visits.
