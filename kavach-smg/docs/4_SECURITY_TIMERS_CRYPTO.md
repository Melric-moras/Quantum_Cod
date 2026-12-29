# Security, timers and crypto

Snippets are reference logic. `db`, `env`, `io`, `audit` come from server modules.

## A. Auth, shift and check-in

```ts
export const allow = (...roles: Role[]) => async (req, res, next) => {
  try {
    const t = jwt.verify((req.headers.authorization ?? '').slice(7), env.JWT_SECRET, { algorithms: ['HS256'] }) as { user_id: string };
    const u = await db.users.findUnique({ where: { user_id: t.user_id } });
    if (!u?.is_active) return res.sendStatus(401);
    if (!roles.includes(u.role)) return res.sendStatus(403);
    req.user = { user_id: u.user_id, role: u.role };
    next();
  } catch { res.sendStatus(401); }
};
// login: bcrypt.compare, then jwt.sign({ user_id }, env.JWT_SECRET, { expiresIn: '12h' })

export async function requireDuty(user_id: string, checkpost_id: string, at = new Date()) {
  const a = await db.assignments.findFirst({ where: { user_id, checkpost_id,
    shift_start: { lte: at }, shift_end: { gte: at }, checkin_at: { not: null } } });
  if (!a) throw new HttpError(403, 'NOT_ON_DUTY');
  return a;
}
```

For offline inspections call requireDuty with device_time (reject if in the future or older than 24 h). All other writes use server time.

Check-in: assignment must belong to the user and be inside the shift. Set checkin_at = now.
location_verified = GPS present and distance <= CHECKIN_MAX_DISTANCE_M. A failed or missing GPS does not block; audit it so admin can see.

## B. Evidence

```ts
export async function saveEvidence(buf: Buffer, f: EvidenceFields) {
  const isPng = buf.subarray(0, 4).toString('hex') === '89504e47';
  const isJpg = buf.subarray(0, 3).toString('hex') === 'ffd8ff';
  if (!isPng && !isJpg) throw new HttpError(400, 'BAD_FILE');
  const file_hash = createHash('sha256').update(buf).digest('hex');
  const file_path = `${randomUUID()}.${isPng ? 'png' : 'jpg'}`;
  await storage.put(file_path, buf); // never overwrite: local flag 'wx', Supabase upsert false
  const gps_missing_flag = f.latitude == null || f.longitude == null;
  return db.evidence.create({ data: { file_path, file_hash,
    latitude: gps_missing_flag ? null : f.latitude, longitude: gps_missing_flag ? null : f.longitude,
    captured_at: f.captured_at ?? null, gps_missing_flag } });
}
```

- Client takes photos with `<input type="file" accept="image/*" capture="environment">` and reads GPS at capture. This does not prove the camera was used or that GPS is genuine.
- photo_url: Supabase signed URL (300 s), or local `/files/:name?exp=&sig=` with sig = HMAC(FILE_URL_SECRET, name + '.' + exp), checked with timingSafeEqual. /files is outside /api and serves only names found in evidence.
- Before serving a local file, recompute SHA-256; on mismatch return 409 and audit "evidence_tampered".

## C. Rotating QR and geofence

```ts
const win = () => Math.floor(Date.now() / 60000);
const sign = (p: string) => createHmac('sha256', env.QR_SECRET).update(p).digest('base64url');
export function makeQr(checkpost_id: string) {
  const w = win(); const p = Buffer.from(`${checkpost_id}|${w}`).toString('base64url');
  return { qr_token: `${p}.${sign(p)}`, expires_at: new Date((w + 1) * 60000).toISOString() };
}
export function readQr(token: string): string | null {
  const [p, s = ''] = token.split('.');
  const good = Buffer.from(sign(p)), got = Buffer.from(s);
  if (got.length !== good.length || !timingSafeEqual(got, good)) return null;
  const [checkpost_id, w] = Buffer.from(p, 'base64url').toString().split('|');
  return win() - Number(w) >= 0 && win() - Number(w) <= 1 ? checkpost_id : null; // 1 window grace
}
export function haversine(a: number, b: number, c: number, d: number) {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
```

POST /visits: readQr → assignment check → distance <= QR_MAX_DISTANCE_M → create visit → emit visit:verified.

## D. Anonymous tip (no sender trace in the app)

```ts
router.post('/tips', allow('field'), upload.single('photo'), async (req, res) => {
  delete req.user; // role was checked; identity is dropped
  for (const h of ['authorization', 'x-forwarded-for', 'x-real-ip', 'forwarded']) delete req.headers[h];
  const body = tipSchema.parse(req.body);
  const day = new Date(); day.setUTCHours(0, 0, 0, 0);
  let photo_id: string | null = null;
  if (req.file) {
    const clean = await sharp(req.file.buffer).rotate().jpeg().toBuffer(); // drops EXIF
    const file_path = `${randomUUID()}.jpg`;
    await localStorage.put(file_path, clean);           // always local for tips
    await localStorage.setTime(file_path, day);         // fs.utimes
    const e = await db.evidence.create({ data: { file_path,
      file_hash: createHash('sha256').update(clean).digest('hex') } });
    photo_id = e.photo_id;
  }
  await db.tips.create({ data: { ...body, photo_id, created_at: day } });
  res.status(201).json({ received: true });
});
```

No audit(), no socket event, no access logger, no `trust proxy`, no offline queue. `localStorage` here is the server storage module.
Limit to state honestly: network, hosting or database administrators may still infer a sender. This is not absolute anonymity.

## E. Inactive poller

```ts
export async function touch(checkpost_id: string) { // heartbeat, inspection, evidence, check-in
  const now = new Date();
  const post = await db.checkposts.findUniqueOrThrow({ where: { checkpost_id } });
  if (post.status === 'closed') return post;
  const updated = await db.checkposts.update({ where: { checkpost_id }, data: { status: 'active', last_update_at: now } });
  await db.alerts.updateMany({ where: { checkpost_id, alert_type: 'inactive', resolved_at: null }, data: { resolved_at: now } });
  if (post.status === 'inactive') emitActive(updated);
  return updated;
}

let busy = false;
setInterval(async () => {
  if (busy) return; busy = true;
  try {
    const { inactive_minutes } = await db.rules.findUniqueOrThrow({ where: { rule_id: 1 } });
    const cutoff = new Date(Date.now() - inactive_minutes * 60000);
    const stale = await db.checkposts.findMany({ where: { status: 'active', last_update_at: { lt: cutoff } } });
    for (const p of stale) {
      const alert = await db.$transaction(async tx => {
        const { count } = await tx.checkposts.updateMany({
          where: { checkpost_id: p.checkpost_id, status: 'active', last_update_at: { lt: cutoff } },
          data: { status: 'inactive' } });
        if (!count) return null;
        const open = await tx.alerts.findFirst({ where: { checkpost_id: p.checkpost_id, alert_type: 'inactive', resolved_at: null } });
        if (open) return null;
        const users = await tx.assignments.findMany({ distinct: ['user_id'], where: {
          checkpost_id: p.checkpost_id, user: { role: 'checking', is_active: true }, shift_end: { gte: new Date() } } });
        return tx.alerts.create({ data: { alert_type: 'inactive', checkpost_id: p.checkpost_id,
          targets: { create: users.map(u => ({ user_id: u.user_id })) } } });
      });
      if (alert) { emitInactive(p, alert); await audit(null, 'system', 'checkpost_inactive', 'checkposts', p.checkpost_id, {}); }
    }
  } catch (e) { console.error('poller failed', (e as Error).message); }
  finally { busy = false; }
}, env.POLL_SECONDS * 1000);
```

Run one server instance. Offline records update last_update_at at sync time.

## F. Plate OCR

```ts
const out = await ai.models.generateContent({ model: env.GEMINI_MODEL,
  contents: [{ inlineData: { mimeType: file.mimetype, data: file.buffer.toString('base64') } },
    { text: 'Return JSON {vehicle_no, vehicle_type: two_wheeler|car|bus|truck|other, colour}. Use null if unreadable.' }],
  config: { responseMimeType: 'application/json' } });
```

Validate with zod. Send test images only: they leave your system.
