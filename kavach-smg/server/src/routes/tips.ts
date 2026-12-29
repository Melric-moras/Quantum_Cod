import { createHash, randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { z } from 'zod';
import { db } from '../db';
import { allow } from '../middleware/auth';
import { HttpError } from '../middleware/error';
import { audit } from '../services/audit';
import { getPhotoUrl, localStorage } from '../services/storage';

// Mounted at /api/tips in app.ts
const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const dropIdentity: RequestHandler = (req, _res, next) => {
  delete req.user; // role was checked; identity is dropped
  for (const h of ['authorization', 'x-forwarded-for', 'x-real-ip', 'forwarded']) {
    delete req.headers[h];
  }
  next();
};

const tipSchema = z
  .object({
    tip_text: z
      .string()
      .trim()
      .min(10, 'tip_text must be between 10 and 1000 characters')
      .max(1000, 'tip_text must be between 10 and 1000 characters'),
    vehicle_no: z
      .string()
      .trim()
      .transform((v) => (v === '' ? undefined : v.toUpperCase().replace(/[\s-]+/g, '')))
      .optional(),
    checkpost_id: z
      .string()
      .trim()
      .transform((v) => (v === '' ? undefined : v))
      .pipe(z.string().uuid('Invalid checkpost_id').optional())
      .optional(),
  })
  .strict();

const tipPatchSchema = z
  .object({
    tip_status: z.enum(['new', 'reviewed', 'actioned']),
  })
  .strict();

async function formatTip(t: {
  tip_id: string;
  tip_text: string;
  vehicle_no: string | null;
  checkpost_id: string | null;
  photo_id: string | null;
  tip_status: 'new' | 'reviewed' | 'actioned';
  created_at: Date;
  photo: { file_path: string } | null;
}) {
  return {
    tip_id: t.tip_id,
    tip_text: t.tip_text,
    vehicle_no: t.vehicle_no,
    checkpost_id: t.checkpost_id,
    photo_id: t.photo_id,
    photo_url: await getPhotoUrl(t.photo),
    tip_status: t.tip_status,
    created_at: t.created_at.toISOString(),
  };
}

// Anonymous tip submission — ZERO audit_logs, ZERO Socket.IO events
router.post('/', allow('field'), dropIdentity, upload.single('photo'), async (req, res, next) => {
  try {
    const body = tipSchema.parse(req.body);
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);

    let photo_id: string | null = null;
    if (req.file) {
      const buf = req.file.buffer;
      const isPng = buf.subarray(0, 4).toString('hex') === '89504e47';
      const isJpg = buf.subarray(0, 3).toString('hex') === 'ffd8ff';
      if (!isPng && !isJpg) {
        throw new HttpError(400, 'BAD_FILE', 'Only PNG and JPEG images are allowed');
      }

      const clean = await sharp(buf).rotate().jpeg().toBuffer(); // drops EXIF
      const file_path = `${randomUUID()}.jpg`;
      await localStorage.put(file_path, clean); // always local for tips
      await localStorage.setTime(file_path, day); // fs.utimes
      const e = await db.evidence.create({
        data: {
          file_path,
          file_hash: createHash('sha256').update(clean).digest('hex'),
        },
      });
      photo_id = e.photo_id;
    }

    await db.tips.create({
      data: {
        tip_text: body.tip_text,
        vehicle_no: body.vehicle_no ?? null,
        checkpost_id: body.checkpost_id ?? null,
        photo_id,
        created_at: day,
      },
    });

    res.status(201).json({ received: true });
  } catch (err) {
    next(err);
  }
});

router.get('/', allow('admin'), async (_req, res, next) => {
  try {
    const rows = await db.tips.findMany({
      include: { photo: { select: { file_path: true } } },
      orderBy: [{ created_at: 'desc' }, { tip_id: 'asc' }],
    });
    const out = await Promise.all(rows.map((t) => formatTip(t)));
    res.json(out);
  } catch (err) {
    next(err);
  }
});

router.patch('/:tip_id', allow('admin'), async (req, res, next) => {
  try {
    const tip_id = z.string().uuid('Invalid tip_id').parse(req.params.tip_id);
    const body = tipPatchSchema.parse(req.body);

    const updated = await db.tips.update({
      where: { tip_id },
      data: { tip_status: body.tip_status },
      include: { photo: { select: { file_path: true } } },
    });

    await audit(req.user!.user_id, req.user!.role, 'tip_status_updated', 'tips', updated.tip_id, {
      tip_status: updated.tip_status,
    });

    res.json(await formatTip(updated));
  } catch (err) {
    next(err);
  }
});

export default router;
