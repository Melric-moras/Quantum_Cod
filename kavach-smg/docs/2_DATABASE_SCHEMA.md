# Database

## server/prisma/schema.prisma

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}

enum Role {
  admin
  field
  checking
}
enum CheckpostType {
  border
  highway
  internal
}
enum Priority {
  high
  medium
  low
}
enum CheckpostStatus {
  active
  inactive
  closed
}
enum VehicleType {
  two_wheeler
  car
  bus
  truck
  other
}
enum Movement {
  entry
  exit
}
enum InspectionResult {
  clear
  hold
  seized
}
enum DocType {
  rc
  insurance
  pollution
  permit
  licence
}
enum DocStatus {
  valid
  expired
  missing
  mismatch
}
enum ProofStatus {
  shown
  not_shown
}
enum Reason {
  cash
  goods
  liquor
  document
  suspicious_activity
  other
}
enum CaseStatus {
  reported
  acknowledged
  investigating
  closed
}
enum ApprovalStatus {
  pending
  approved
  rejected
}
enum TipStatus {
  new
  reviewed
  actioned
}
enum AlertType {
  lookout
  inactive
}

model users {
  user_id       String          @id @default(uuid())
  full_name     String
  badge_no      String?
  rank          String?
  role          Role
  phone         String?
  login_id      String          @unique
  password_hash String
  station_name  String?
  is_active     Boolean         @default(true)
  assignments   assignments[]
  inspections   inspections[]
  cases         cases[]
  visits        visits[]
  alerts        alerts[]
  alert_targets alert_targets[]
  messages      messages[]
  rules         rules[]
  audit_logs    audit_logs[]
}

model checkposts {
  checkpost_id    String            @id @default(uuid())
  checkpost_name  String
  latitude        Float
  longitude       Float
  road_name       String?
  checkpost_type  CheckpostType     @default(highway)
  priority        Priority          @default(medium)
  station_name    String?
  status          CheckpostStatus   @default(active)
  last_update_at  DateTime          @default(now()) @db.Timestamptz(3)
  assignments     assignments[]
  inspections     inspections[]
  tips            tips[]
  visits          visits[]
  alerts          alerts[]
  alert_targets   alert_targets[]
  message_targets message_targets[]

  @@index([last_update_at])
  @@index([status])
}

model assignments {
  assignment_id String     @id @default(uuid())
  user_id       String
  checkpost_id  String
  shift_start   DateTime   @db.Timestamptz(3)
  shift_end     DateTime   @db.Timestamptz(3)
  is_incharge   Boolean    @default(false)
  checkin_at    DateTime?  @db.Timestamptz(3)
  user          users      @relation(fields: [user_id], references: [user_id])
  checkpost     checkposts @relation(fields: [checkpost_id], references: [checkpost_id])

  @@index([user_id])
  @@index([checkpost_id])
}

model evidence {
  photo_id         String        @id @default(uuid())
  file_path        String
  file_hash        String
  latitude         Float?
  longitude        Float?
  captured_at      DateTime?     @db.Timestamptz(3)
  gps_missing_flag Boolean       @default(false)
  inspections      inspections[]
  tips             tips[]
}

model inspections {
  inspection_id   String                  @id @default(uuid())
  checkpost_id    String
  officer_id      String
  vehicle_no      String
  vehicle_type    VehicleType
  make_model      String?
  colour          String?
  movement        Movement
  driver_name     String?
  driver_phone    String?
  licence_no      String?
  passenger_count Int?
  source          String?
  destination     String?
  purpose         String?
  inspected_at    DateTime                @default(now()) @db.Timestamptz(3)
  result          InspectionResult
  remarks         String?
  photo_id        String?
  client_ref      String?                 @unique
  device_time     DateTime?               @db.Timestamptz(3)
  is_offline      Boolean                 @default(false)
  checkpost       checkposts              @relation(fields: [checkpost_id], references: [checkpost_id])
  officer         users                   @relation(fields: [officer_id], references: [user_id])
  photo           evidence?               @relation(fields: [photo_id], references: [photo_id])
  passengers      inspection_passengers[]
  documents       inspection_documents[]
  cash_goods      cash_goods[]
  cases           cases[]
  alerts          alerts[]

  @@index([vehicle_no])
  @@index([checkpost_id, inspected_at])
}

model inspection_passengers {
  passenger_id   String      @id @default(uuid())
  inspection_id  String
  passenger_name String?
  id_type        String?
  id_number      String?
  inspection     inspections @relation(fields: [inspection_id], references: [inspection_id])

  @@index([inspection_id])
}

model inspection_documents {
  document_id   String      @id @default(uuid())
  inspection_id String
  doc_type      DocType
  doc_number    String?
  expiry_date   DateTime?   @db.Date
  doc_status    DocStatus
  inspection    inspections @relation(fields: [inspection_id], references: [inspection_id])

  @@index([inspection_id])
}

model cash_goods {
  cash_goods_id String       @id @default(uuid())
  inspection_id String
  cash_amount   Decimal?     @db.Decimal(14, 2)
  goods_type    String?
  quantity      String?
  goods_value   Decimal?     @db.Decimal(14, 2)
  owner_name    String?
  proof_status  ProofStatus?
  inspection    inspections  @relation(fields: [inspection_id], references: [inspection_id])

  @@index([inspection_id])
}

model cases {
  case_no         Int            @id @default(autoincrement())
  inspection_id   String
  reason          Reason
  case_status     CaseStatus     @default(reported)
  assigned_to     String?
  approval_status ApprovalStatus @default(pending)
  action_note     String?
  inspection      inspections    @relation(fields: [inspection_id], references: [inspection_id])
  assignee        users?         @relation(fields: [assigned_to], references: [user_id])

  @@index([inspection_id])
}

model tips {
  tip_id       String      @id @default(uuid())
  tip_text     String
  vehicle_no   String?
  checkpost_id String?
  photo_id     String?
  tip_status   TipStatus   @default(new)
  created_at   DateTime    @db.Timestamptz(3)
  checkpost    checkposts? @relation(fields: [checkpost_id], references: [checkpost_id])
  photo        evidence?   @relation(fields: [photo_id], references: [photo_id])
}

model visits {
  visit_id          String     @id @default(uuid())
  checkpost_id      String
  officer_id        String
  visit_at          DateTime   @default(now()) @db.Timestamptz(3)
  latitude          Float
  longitude         Float
  distance_meters   Float
  location_verified Boolean
  checklist         Json
  visit_remarks     String?
  checkpost         checkposts @relation(fields: [checkpost_id], references: [checkpost_id])
  officer           users      @relation(fields: [officer_id], references: [user_id])

  @@index([checkpost_id])
}

model alerts {
  alert_id        String          @id @default(uuid())
  alert_type      AlertType
  checkpost_id    String?
  inspection_id   String?
  vehicle_no      String?
  reason          Reason?
  created_by      String?
  created_at      DateTime        @default(now()) @db.Timestamptz(3)
  expires_at      DateTime?       @db.Timestamptz(3)
  resolved_at     DateTime?       @db.Timestamptz(3)
  resolution_note String?
  checkpost       checkposts?     @relation(fields: [checkpost_id], references: [checkpost_id])
  inspection      inspections?    @relation(fields: [inspection_id], references: [inspection_id])
  creator         users?          @relation(fields: [created_by], references: [user_id])
  targets         alert_targets[]

  @@index([vehicle_no])
  @@index([checkpost_id])
}

model alert_targets {
  target_id    String      @id @default(uuid())
  alert_id     String
  checkpost_id String?
  user_id      String?
  seen_at      DateTime?   @db.Timestamptz(3)
  alert        alerts      @relation(fields: [alert_id], references: [alert_id])
  checkpost    checkposts? @relation(fields: [checkpost_id], references: [checkpost_id])
  user         users?      @relation(fields: [user_id], references: [user_id])

  @@index([alert_id])
}

model messages {
  message_id   String            @id @default(uuid())
  message_text String
  created_by   String
  created_at   DateTime          @default(now()) @db.Timestamptz(3)
  creator      users             @relation(fields: [created_by], references: [user_id])
  targets      message_targets[]
}

model message_targets {
  message_id   String
  checkpost_id String
  seen_at      DateTime?  @db.Timestamptz(3)
  message      messages   @relation(fields: [message_id], references: [message_id])
  checkpost    checkposts @relation(fields: [checkpost_id], references: [checkpost_id])

  @@id([message_id, checkpost_id])
}

model rules {
  rule_id          Int      @id @default(1)
  cash_limit       Decimal  @default(50000) @db.Decimal(14, 2)
  goods_limit      Decimal  @default(10000) @db.Decimal(14, 2)
  photo_required   Boolean  @default(false)
  inactive_minutes Int      @default(30)
  changed_by       String?
  changed_at       DateTime @default(now()) @db.Timestamptz(3)
  changer          users?   @relation(fields: [changed_by], references: [user_id])
}

model audit_logs {
  log_id        String   @id @default(uuid())
  actor_user_id String?
  actor_role    String
  action_type   String
  entity_table  String
  entity_id     String
  metadata_json Json
  created_at    DateTime @default(now()) @db.Timestamptz(3)
  actor         users?   @relation(fields: [actor_user_id], references: [user_id])
}
```

## server/prisma/guards.sql (run after db push)

RLS with no policies blocks Supabase's public Data API; Prisma connects as the table owner.

```sql
CREATE OR REPLACE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is not allowed on %', TG_OP, TG_TABLE_NAME; END $$;

DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP TRIGGER IF EXISTS no_delete ON public.%I', t);
    EXECUTE format('CREATE TRIGGER no_delete BEFORE DELETE OR TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION forbid_change()', t);
  END LOOP;
END $$;

DROP TRIGGER IF EXISTS audit_no_update ON audit_logs;
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();

CREATE UNIQUE INDEX IF NOT EXISTS one_open_inactive_alert ON alerts (checkpost_id)
  WHERE alert_type = 'inactive' AND resolved_at IS NULL;
```
