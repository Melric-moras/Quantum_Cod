# API and real-time contract

Base path /api (omitted below). Header: Authorization: Bearer <token>.
Errors: `{"error":{"code":"VALIDATION","message":"driver_name is required","fields":["driver_name"]}}`
Status: 400 validation, 401 login, 403 role or scope, 404 missing, 409 conflict.
Scope: admin sees all. field and checking see only posts in their assignments, except vehicle history.

## server/src/shared/types.ts

```ts
export type Role = 'admin' | 'field' | 'checking';
export type CheckpostStatus = 'active' | 'inactive' | 'closed';
export type CheckpostType = 'border' | 'highway' | 'internal';
export type Priority = 'high' | 'medium' | 'low';
export type VehicleType = 'two_wheeler' | 'car' | 'bus' | 'truck' | 'other';
export type Movement = 'entry' | 'exit';
export type Result = 'clear' | 'hold' | 'seized';
export type Reason = 'cash' | 'goods' | 'liquor' | 'document' | 'suspicious_activity' | 'other';
export type CaseStatus = 'reported' | 'acknowledged' | 'investigating' | 'closed';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';
export type TipStatus = 'new' | 'reviewed' | 'actioned';

export interface LoginBody { login_id: string; password: string }
export interface UserCreateBody {
  full_name: string; role: Role; login_id: string; password: string;
  badge_no?: string; rank?: string; phone?: string; station_name?: string;
}
export interface UserPatchBody {
  full_name?: string; badge_no?: string; rank?: string; phone?: string;
  station_name?: string; role?: Role; password?: string; is_active?: boolean;
}
export interface CheckpostCreateBody {
  checkpost_name: string; latitude: number; longitude: number; road_name?: string;
  checkpost_type?: CheckpostType; priority?: Priority; station_name?: string;
}
export type CheckpostPatchBody = Partial<CheckpostCreateBody> & { status?: 'active' | 'closed' };
export type AssignmentBody =
  | { user_id: string; checkpost_id: string; shift_start: string; shift_end: string; is_incharge?: boolean }
  | { action: 'check_in'; assignment_id: string; latitude?: number; longitude?: number };
export interface Passenger { passenger_name?: string; id_type?: string; id_number?: string }
export interface DocumentRow {
  doc_type: 'rc' | 'insurance' | 'pollution' | 'permit' | 'licence';
  doc_number?: string; expiry_date?: string; doc_status: 'valid' | 'expired' | 'missing' | 'mismatch';
}
export interface CashGoods {
  cash_amount?: number; goods_type?: string; quantity?: string; goods_value?: number;
  owner_name?: string; proof_status?: 'shown' | 'not_shown';
}
export interface InspectionBody {
  checkpost_id: string; vehicle_no: string; vehicle_type: VehicleType;
  movement: Movement; result: Result;
  make_model?: string; colour?: string; driver_name?: string; driver_phone?: string;
  licence_no?: string; passenger_count?: number; source?: string; destination?: string;
  purpose?: string; remarks?: string; photo_id?: string; reason?: Reason; case_no?: number;
  passengers?: Passenger[]; documents?: DocumentRow[]; cash_goods?: CashGoods[];
  client_ref?: string; device_time?: string; is_offline?: boolean;
}
export interface CaseCreateBody { inspection_id: string; reason: Reason; action_note?: string }
export interface CasePatchBody {
  case_status?: CaseStatus; approval_status?: ApprovalStatus; assigned_to?: string; action_note?: string;
}
export interface EvidenceFields { checkpost_id: string; latitude?: number; longitude?: number; captured_at?: string } // + file "photo"
export interface TipFields { tip_text: string; vehicle_no?: string; checkpost_id?: string } // + optional file "photo"
export interface TipPatchBody { tip_status: TipStatus }
export interface Checklist {
  officers_present: boolean; register_matches: boolean; evidence_checked: boolean;
  seized_items_secured: boolean; device_working: boolean;
}
export interface VisitBody {
  qr_token: string; latitude: number; longitude: number; checklist: Checklist; visit_remarks?: string;
}
export interface RulesPatchBody {
  cash_limit?: number; goods_limit?: number; photo_required?: boolean; inactive_minutes?: number;
}
export interface HeartbeatBody { latitude?: number; longitude?: number }
export type AlertCreateBody =
  | { kind: 'alert'; alert_type: 'lookout'; inspection_id: string; target_posts: string[]; expires_at: string }
  | { kind: 'message'; message_text: string; target_posts: string[] };
export interface AlertPatchBody {
  kind?: 'alert' | 'message'; checkpost_id?: string; seen?: true; resolved?: true; resolution_note?: string;
}
export type PinState = 'active' | 'inactive' | 'closed';
export interface CheckpostView {
  checkpost_id: string; checkpost_name: string; latitude: number; longitude: number;
  road_name: string | null; checkpost_type: CheckpostType; priority: Priority;
  station_name: string | null; status: PinState; last_update_at: string; has_open_case: boolean;
}
```

## Endpoints

Every GET takes no body. Money is returned as a number.

### 1. POST /login (public)

`LoginBody`. Inactive users are refused.
→ `{"token":"jwt","user":{"user_id":"uuid","full_name":"Test SP","role":"admin","login_id":"admin_sp"}}`

### 2. /users (admin)

GET, POST (`UserCreateBody`, password min 8), PATCH /users/:user_id (`UserPatchBody`). Never return password_hash.
→ `[{"user_id":"uuid","full_name":"Test Officer","badge_no":"T-101","rank":"PSI","role":"field","phone":null,"login_id":"field_agumbe","station_name":"Thirthahalli PS","is_active":true}]`

### 3. /checkposts

GET (all roles, scoped) → `CheckpostView[]`. POST and PATCH /checkposts/:checkpost_id (admin).
status "inactive" is set only by the poller.
→ `[{"checkpost_id":"uuid","checkpost_name":"Agumbe Ghat Border","latitude":13.5087,"longitude":75.0959,"road_name":"NH-169A","checkpost_type":"border","priority":"high","station_name":"Thirthahalli PS","status":"active","last_update_at":"2026-12-29T04:30:00.000Z","has_open_case":false}]`

### 4. /assignments

GET (admin all; field, checking own). POST admin creates; field checks in own assignment.
Reject overlapping shifts for a field user (409). checking users may hold many posts.
→ `{"assignment_id":"uuid","user_id":"uuid","checkpost_id":"uuid","checkpost_name":"Agumbe Ghat Border","shift_start":"2026-12-29T02:30:00.000Z","shift_end":"2026-12-29T14:30:00.000Z","is_incharge":true,"checkin_at":null,"location_verified":null}`
location_verified is returned by check-in only and recorded in audit metadata.

### 5. /inspections

GET (all roles, scoped). Query: checkpost_id, vehicle_no, from, to, result. For checking, id_number shows only the last 4 characters.
POST (field, checked in). Validation:

- Normalise vehicle_no: uppercase, remove spaces and hyphens. Must be 4 to 12 letters or digits.
- Always required: checkpost_id, vehicle_no, vehicle_type, movement, result.
- clear: all else optional. photo_id required if rules.photo_required. reason and case_no forbidden.
- hold or seized: driver_name, reason, photo_id required. Create the case (or link case_no) in the same transaction.
- reason cash, goods or liquor: at least one cash_goods row with cash_amount or goods_type.
- Repeated client_ref: return the existing record with 200, create nothing.
- officer_id and inspected_at are set by the server.
Warnings (advisory): no_entry_record (exit with no entry at any post in 24 h), destination_mismatch (differs from the latest record in 24 h), over_cash_limit, over_goods_limit.
→ `{"inspection_id":"uuid","vehicle_no":"KA14ZZ0001","result":"clear","inspected_at":"2026-12-29T04:31:00.000Z","case_no":null,"warnings":["no_entry_record"]}`
GET returns all inspections columns plus checkpost_name, officer_name, photo_url, passengers, documents, cash_goods, cases.

### 6. /cases

GET (admin all; field own post). POST (field): CaseCreateBody, inspection must be hold or seized.
PATCH /cases/:case_no: admin any field; field may only append action_note or set acknowledged when assigned.
approval_status is admin only. action_note is appended as "ISO time | user | text".
→ `{"case_no":1,"inspection_id":"uuid","reason":"cash","case_status":"investigating","assigned_to":"uuid","approval_status":"pending","action_note":null,"vehicle_no":"KA14MA4821","checkpost_name":"Bhadravathi Bypass"}`

### 7. POST /evidence (field, checked in)

multipart: photo (jpeg or png, max 5 MB) plus EvidenceFields.
→ `{"photo_id":"uuid","file_hash":"64 hex","gps_missing_flag":false}`

### 8. /tips

POST (field): multipart TipFields, tip_text 10 to 1000 chars. Returns `{"received":true}` only.
GET (admin) → `[{"tip_id":"uuid","tip_text":"...","vehicle_no":null,"checkpost_id":null,"photo_id":null,"photo_url":null,"tip_status":"new","created_at":"2026-12-29T00:00:00.000Z"}]`
PATCH /tips/:tip_id (admin): TipPatchBody.

### 9. POST /visits (checking)

VisitBody. Valid token, assignment to that post, distance <= 150 m. Otherwise 403 and audit the failed attempt; no visit row.
→ `{"visit_id":"uuid","checkpost_id":"uuid","visit_at":"2026-12-29T05:00:00.000Z","distance_meters":42,"location_verified":true}`

### 10. GET /dashboard (admin)

"Today" means the IST day. seized_cash sums cash_goods of seized inspections with approval not rejected.
→ `{"active_posts":3,"inactive_posts":0,"closed_posts":5,"vehicles_today":10,"open_cases":1,"seized_cash":250000,"by_checkpost":[{"checkpost_id":"uuid","checkpost_name":"Bhadravathi Bypass","entries":4,"exits":0,"seized_cash":250000,"open_cases":1}],"by_vehicle_type":{"car":6,"truck":2,"two_wheeler":1,"bus":1,"other":0},"recent_visits":[]}`

### 11. /rules

GET (all roles). PATCH (admin): limits >= 0, inactive_minutes 1 to 240.
→ `{"rule_id":1,"cash_limit":50000,"goods_limit":10000,"photo_required":false,"inactive_minutes":30,"changed_by":null,"changed_at":"2026-12-29T02:00:00.000Z"}`

### 12. POST /checkposts/:checkpost_id/heartbeat (field, checked in)

HeartbeatBody. 409 if closed.
→ `{"checkpost_id":"uuid","status":"active","last_update_at":"2026-12-29T05:10:00.000Z"}`

### 13. GET /checkposts/:checkpost_id/qr-token (field, checked in)

→ `{"qr_token":"payload.signature","expires_at":"2026-12-29T05:11:00.000Z"}`

### 14. GET /vehicles/:vehicle_no/history (all roles, all posts)

Allow-list response, max 20, newest first. lookout is true for an unresolved, unexpired lookout.
→ `{"vehicle_no":"KA14MA4821","lookout":true,"records":[{"inspected_at":"2026-12-28T11:00:00.000Z","checkpost_name":"Bhadravathi Bypass","photo_url":"/files/...","result":"seized","reason":"cash"}]}`

### 15. /alerts

GET (all roles, own targets; admin all). Query kind=alert|message.
POST (admin): AlertCreateBody. reason and vehicle_no are copied from the inspection and its case.
PATCH /alerts/:alert_id: seen (recipient; field sends checkpost_id), resolved and resolution_note (checking or admin; inactive alerts). Note may be added after auto-resolve.
→ `[{"alert_id":"uuid","alert_type":"lookout","vehicle_no":"KA14MA4821","reason":"cash","checkpost_id":"uuid","created_at":"2026-12-29T04:00:00.000Z","expires_at":"2027-01-05T00:00:00.000Z","resolved_at":null,"resolution_note":null,"target_posts":["uuid"],"seen_at":null}]`
kind=message → `[{"message_id":"uuid","message_text":"Check goods vehicles","created_at":"2026-12-29T04:00:00.000Z","target_posts":["uuid"],"seen_at":null}]`
seen_at is the caller's own target; admin also gets targets:[{checkpost_id,user_id,seen_at}].

### 16. POST /ocr/plate (field)

multipart photo. The image is not stored. Officer must confirm. On failure return nulls with 200.
→ `{"vehicle_no":"KA14MA4821","vehicle_type":"car","colour":"white"}`

## Socket.IO

Connect with `io({ auth: { token } })`. Server rooms: admin, user:{user_id}, checkpost:{checkpost_id}.
Emit after the DB commit. Clients refetch after reconnect.

| Event | To | Payload |
| --- | --- | --- |
| seizure:new | admin | {case_no, inspection_id, checkpost_id, vehicle_no, reason, result, inspected_at}; sent for hold and seized |
| checkpost:inactive | admin, assigned checking users | {alert_id, checkpost_id, checkpost_name, last_update_at} |
| checkpost:active | admin, assigned checking users, post | {checkpost_id, last_update_at} |
| alert:lookout | admin, target posts | {alert_id, vehicle_no, reason, expires_at} |
| visit:verified | admin, post | {visit_id, checkpost_id, visit_at, distance_meters} |

Messages have no event: clients poll GET /alerts?kind=message every 30 s.
