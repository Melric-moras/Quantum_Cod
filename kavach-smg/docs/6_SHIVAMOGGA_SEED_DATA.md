# Seed data (test only)

Coordinates are demo positions, NOT official check post locations. Place centres: Agumbe, Hulikal, Anavatti, Gajanur, Bhadravathi. Estimates: Ayanur, Sagara-Siddapura, Shikaripura-Honnali. Verify road numbers and police jurisdiction with the officers.
Three posts start active; five start closed so the demo is not flooded with alerts.
Set DEMO_MODE=true to leave field_ayanur unassigned, so Admin can assign that officer to the venue post during the demo.

## server/prisma/seed.ts

```ts
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';

process.loadEnvFile(); // Node 20.12+, run from /server
const db = new PrismaClient();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const HOUR = 3600_000;

async function main() {
  const pw = process.env.SEED_PASSWORD;
  if (!pw || pw.length < 8) throw new Error('Set SEED_PASSWORD (8+ characters)');
  const password_hash = await bcrypt.hash(pw, 10);
  const now = new Date();

  const officers = [
    { user_id: id(1), login_id: 'admin_sp', full_name: 'Test SP', role: 'admin' as const, rank: 'SP', badge_no: 'T-001', station_name: 'District Office' },
    { user_id: id(2), login_id: 'field_agumbe', full_name: 'Test Officer Agumbe', role: 'field' as const, rank: 'PSI', badge_no: 'T-101', station_name: 'Thirthahalli PS' },
    { user_id: id(3), login_id: 'field_ayanur', full_name: 'Test Officer Ayanur', role: 'field' as const, rank: 'PSI', badge_no: 'T-102', station_name: 'Kumsi PS' },
    { user_id: id(4), login_id: 'checking_dysp', full_name: 'Test DySP', role: 'checking' as const, rank: 'DySP', badge_no: 'T-201', station_name: 'District Office' },
  ];
  for (const u of officers)
    await db.users.upsert({ where: { user_id: u.user_id }, update: { password_hash, is_active: true }, create: { ...u, password_hash } });

  const posts = [
    ['Agumbe Ghat Border', 13.5087, 75.0959, 'NH-169A', 'border', 'high', 'Thirthahalli PS', 'active'],
    ['Ayanur Junction', 14.000, 75.430, 'NH-69', 'highway', 'high', 'Kumsi PS', 'active'],
    ['Anavatti Border', 14.5633, 75.1517, 'Anavatti road', 'border', 'medium', 'Soraba PS', 'closed'],
    ['Sagara-Siddapura Border', 14.260, 74.950, 'Sagara-Siddapura road', 'border', 'medium', 'Sagara Rural PS', 'closed'],
    ['Shikaripura-Honnali Road', 14.260, 75.420, 'Shikaripura-Honnali road', 'internal', 'medium', 'Shikaripura PS', 'closed'],
    ['Bhadravathi Bypass', 13.840, 75.702, 'NH-69', 'highway', 'high', 'Bhadravathi Old Town PS', 'active'],
    ['Gajanur Tunga Dam Checkpost', 13.839, 75.527, 'Shivamogga-Thirthahalli road', 'internal', 'low', 'Tunga Nagar PS', 'closed'],
    ['Hulikal Ghat Border', 13.731, 75.015, 'Hulikal ghat road', 'border', 'high', 'Hosanagara PS', 'closed'],
  ] as const;
  for (const [i, p] of posts.entries()) {
    const [checkpost_name, latitude, longitude, road_name, checkpost_type, priority, station_name, status] = p;
    await db.checkposts.upsert({ where: { checkpost_id: id(101 + i) },
      update: { status, last_update_at: now },
      create: { checkpost_id: id(101 + i), checkpost_name, latitude, longitude, road_name, checkpost_type, priority, station_name, status, last_update_at: now } });
  }

  // [assignment, user, post, incharge]
  const duty = ([[201, 2, 101, true], [202, 3, 102, true], [203, 4, 101, false], [204, 4, 102, false], [205, 4, 106, false]] as const)
    .filter(([a]) => !(process.env.DEMO_MODE === 'true' && a === 202));
  for (const [a, u, p, is_incharge] of duty) {
    const shift = { shift_start: new Date(now.getTime() - HOUR), shift_end: new Date(now.getTime() + 12 * HOUR), checkin_at: null };
    await db.assignments.upsert({ where: { assignment_id: id(a) }, update: shift,
      create: { assignment_id: id(a), user_id: id(u), checkpost_id: id(p), is_incharge, ...shift } });
  }

  await db.rules.upsert({ where: { rule_id: 1 },
    update: { cash_limit: 50000, goods_limit: 10000, photo_required: false, inactive_minutes: 30 },
    create: { rule_id: 1 } });

  mkdirSync('uploads', { recursive: true });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  writeFileSync('uploads/seed.png', png);
  await db.evidence.upsert({ where: { photo_id: id(301) }, update: {},
    create: { photo_id: id(301), file_path: 'seed.png', file_hash: createHash('sha256').update(png).digest('hex'),
      latitude: 13.840, longitude: 75.702, captured_at: now } });

  // [vehicle_no, type, post, officer, movement, result]
  const rows = [
    ['KA14MA4821', 'car', 106, 2, 'entry', 'seized'],
    ['KA14ZZ0001', 'car', 101, 2, 'entry', 'clear'],
    ['KA14ZZ0002', 'truck', 101, 2, 'entry', 'clear'],
    ['KA14ZZ0003', 'bus', 101, 2, 'exit', 'clear'],
    ['KA15ZZ0004', 'two_wheeler', 102, 3, 'entry', 'clear'],
    ['KA15ZZ0005', 'car', 102, 3, 'entry', 'clear'],
    ['KA15ZZ0006', 'car', 102, 3, 'exit', 'clear'],
    ['KA20ZZ0007', 'truck', 106, 2, 'entry', 'clear'],
    ['KA20ZZ0008', 'car', 106, 2, 'entry', 'clear'],
    ['KA19ZZ0009', 'car', 106, 2, 'entry', 'clear'],
  ] as const;
  for (const [i, [vehicle_no, vehicle_type, post, officer, movement, result]] of rows.entries()) {
    const flagged = result === 'seized';
    await db.inspections.upsert({ where: { inspection_id: id(401 + i) }, update: {},
      create: { inspection_id: id(401 + i), client_ref: `seed-${i + 1}`, vehicle_no, vehicle_type, movement, result,
        checkpost_id: id(post), officer_id: id(officer), inspected_at: new Date(now.getTime() - (10 - i) * 600_000),
        ...(flagged ? { driver_name: 'Test Driver', photo_id: id(301) } : {}) } });
  }

  await db.cash_goods.upsert({ where: { cash_goods_id: id(501) }, update: {},
    create: { cash_goods_id: id(501), inspection_id: id(401), cash_amount: 250000, owner_name: 'Test Owner', proof_status: 'not_shown' } });
  if (!(await db.cases.findFirst({ where: { inspection_id: id(401) } })))
    await db.cases.create({ data: { inspection_id: id(401), reason: 'cash' } });
  await db.alerts.upsert({ where: { alert_id: id(601) },
    update: { resolved_at: null, expires_at: new Date(now.getTime() + 168 * HOUR) },
    create: { alert_id: id(601), alert_type: 'lookout', inspection_id: id(401), checkpost_id: id(106),
      vehicle_no: 'KA14MA4821', reason: 'cash', created_by: id(1), expires_at: new Date(now.getTime() + 168 * HOUR),
      targets: { create: posts.map((_, i) => ({ checkpost_id: id(101 + i) })) } } });
}

main().then(() => db.$disconnect()).catch(async e => { console.error(e); await db.$disconnect(); process.exit(1); });
```

field_agumbe recorded the Bhadravathi seed rows as historical test data.
