import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { allow } from '../middleware/auth';
import { requireDuty } from '../middleware/duty';
import { HttpError } from '../middleware/error';
import { audit } from '../services/audit';
import { saveEvidence } from '../services/storage';
import { touch } from '../services/touch';

// Mounted at /api/evidence in app.ts
const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const optionalCoord = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
    z.number({ invalid_type_error: `${label} must be a valid number` }).finite().min(min).max(max).optional()
  );

const evidenceFieldsSchema = z
  .object({
    checkpost_id: z.string().uuid('Invalid checkpost_id'),
    latitude: optionalCoord(-90, 90, 'latitude'),
    longitude: optionalCoord(-180, 180, 'longitude'),
    captured_at: z.preprocess(
      (v) => (v === '' || v === null || v === undefined ? undefined : v),
      z.string().trim().min(1).optional()
    ),
  })
  .strict();

router.post('/', allow('field'), upload.single('photo'), async (req, res, next) => {
  try {
    const fields = evidenceFieldsSchema.parse(req.body ?? {});
    if (!req.file) {
      throw new HttpError(400, 'BAD_FILE', 'photo file is required', ['photo']);
    }

    await requireDuty(req.user!.user_id, fields.checkpost_id);

    const saved = await saveEvidence(req.file.buffer, fields);
    await touch(fields.checkpost_id);

    await audit(req.user!.user_id, req.user!.role, 'evidence_uploaded', 'evidence', saved.photo_id, {
      checkpost_id: fields.checkpost_id,
      gps_missing_flag: saved.gps_missing_flag,
      file_hash: saved.file_hash,
    });

    res.status(201).json({
      photo_id: saved.photo_id,
      file_hash: saved.file_hash,
      gps_missing_flag: saved.gps_missing_flag,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
