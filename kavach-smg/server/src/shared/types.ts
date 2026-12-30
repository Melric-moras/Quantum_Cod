export type Role = 'admin' | 'field' | 'checking';
export type CheckpostStatus = 'active' | 'inactive' | 'closed';
export type CheckpostType = 'border' | 'highway' | 'internal';
export type Priority = 'high' | 'medium' | 'low';
export type VehicleType = 'two_wheeler' | 'car' | 'bus' | 'truck' | 'other';
export type Movement = 'entry' | 'exit';
export type Result = 'clear' | 'hold' | 'emergency' | 'seized';
export type Reason = 'cash' | 'goods' | 'liquor' | 'document' | 'suspicious_activity' | 'other';
export type CaseStatus = 'reported' | 'acknowledged' | 'investigating' | 'closed';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';
export type TipStatus = 'new' | 'reviewed' | 'actioned';

export interface LoginBody {
  email: string; password: string;
}
export interface UserStatusBody {
  is_active: boolean;
}
export interface UserCreateBody {
  full_name: string; role: Role; badge_no: string; rank: string;
  phone?: string; station_name?: string;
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
export interface AutoScheduleBody {
  shift_hours?: 4 | 6 | 8 | 12;
  start_date: string;
  week_number?: number;
  replace_auto?: boolean;
}
export interface AutoScheduleFairness {
  min_shifts: number;
  max_shifts: number;
  total_slots: number;
  officers_scheduled: number;
}
export interface AutoScheduleResult {
  created_count: number;
  week_number: number;
  shift_hours: number;
  fairness_summary: AutoScheduleFairness;
}
export interface AssignmentOverrideBody {
  assignment_id: string;
  new_user_id: string;
  reason?: string;
}
export interface AssignmentOverrideResult {
  assignment_id: string;
  repaired_count: number;
  untouched_count: number;
  warning?: string;
}
export interface Passenger { passenger_name?: string; id_type?: string; id_number?: string }
export interface DocumentRow {
  doc_type: 'rc' | 'insurance' | 'pollution' | 'permit' | 'licence' | 'aadhaar';
  doc_number?: string; expiry_date?: string; doc_status: 'valid' | 'expired' | 'missing' | 'mismatch';
}
export interface CashGoods {
  cash_amount?: number; goods_type?: string; quantity?: string; goods_value?: number;
  owner_name?: string; proof_status?: 'shown' | 'not_shown';
}
export interface InspectionBody {
  checkpost_id: string; vehicle_no: string; vehicle_type: VehicleType;
  movement: Movement; result: Result;
  source: string; destination: string;
  make_model?: string; colour?: string; driver_name?: string; driver_phone?: string;
  licence_no?: string; passenger_count?: number;
  purpose?: string; remarks?: string; photo_id?: string; extra_photo_ids?: string[];
  reason?: Reason; case_no?: number;
  passengers?: Passenger[]; documents?: DocumentRow[]; cash_goods?: CashGoods[];
  client_ref?: string; device_time?: string; is_offline?: boolean;
}
export interface VehiclePrefill {
  vehicle_type: VehicleType;
  source: string | null;
  destination: string | null;
  driver_name: string | null;
  last_checkpost_name: string;
  last_inspected_at: string;
  last_result: Result;
  check_count_24h: number;
}
export interface DocumentOcrResult {
  doc_type: 'rc' | 'insurance' | 'pollution' | 'permit' | 'licence' | 'aadhaar' | null;
  doc_number: string | null;
  expiry_date: string | null;
  driver_name: string | null;
  licence_no: string | null;
  vehicle_no: string | null;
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
export type CustomRuleCategory = 'prohibited_goods' | 'item_limit' | 'general_rule';
export interface CustomRule {
  id: string;
  category: CustomRuleCategory;
  title: string;
  max_limit?: string;
  description: string;
  active: boolean;
}
export interface RulesPatchBody {
  cash_limit?: number; goods_limit?: number; photo_required?: boolean;
  inactive_minutes?: number; custom_rules?: CustomRule[];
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
