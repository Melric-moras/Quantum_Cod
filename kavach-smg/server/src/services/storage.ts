import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { readFile, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { Router } from 'express';
import { db } from '../db';
import { env } from '../env';
import { HttpError } from '../middleware/error';
import type { EvidenceFields } from '../shared/types';
import { audit } from './audit';

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const BUCKET = 'evidence';

function safeName(filePath: string) {
  const base = path.basename(filePath);
  if (!base || base !== filePath || base.includes('..')) {
    throw new HttpError(400, 'BAD_FILE', 'Invalid file name');
  }
  return base;
}

function getSupabase() {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new HttpError(500, 'STORAGE_CONFIG', 'Supabase storage is not configured');
  }
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
}

export const localStorage = {
  async put(filePath: string, buf: Buffer) {
    const name = safeName(filePath);
    mkdirSync(UPLOADS_DIR, { recursive: true });
    await writeFile(path.join(UPLOADS_DIR, name), buf, { flag: 'wx' });
  },
  async setTime(filePath: string, date: Date) {
    const name = safeName(filePath);
    await utimes(path.join(UPLOADS_DIR, name), date, date);
  },
};

export const storage = {
  async put(filePath: string, buf: Buffer) {
    if (env.STORAGE_DRIVER === 'supabase') {
      const supabase = getSupabase();
      const { error } = await supabase.storage.from(BUCKET).upload(safeName(filePath), buf, {
        upsert: false,
        contentType: filePath.endsWith('.png') ? 'image/png' : 'image/jpeg',
      });
      if (error) throw new HttpError(500, 'STORAGE_ERROR', error.message);
      return;
    }
    await localStorage.put(filePath, buf);
  },
};

export async function saveEvidence(buf: Buffer, f: EvidenceFields) {
  const isPng = buf.subarray(0, 4).toString('hex') === '89504e47';
  const isJpg = buf.subarray(0, 3).toString('hex') === 'ffd8ff';
  if (!isPng && !isJpg) {
    throw new HttpError(400, 'BAD_FILE', 'Only PNG and JPEG images are allowed');
  }
  const file_hash = createHash('sha256').update(buf).digest('hex');
  const file_path = `${randomUUID()}.${isPng ? 'png' : 'jpg'}`;
  await storage.put(file_path, buf);
  const gps_missing_flag = f.latitude == null || f.longitude == null;
  let capturedAt: Date | null = null;
  if (f.captured_at) {
    capturedAt = new Date(f.captured_at);
    if (Number.isNaN(capturedAt.getTime())) {
      throw new HttpError(400, 'VALIDATION', 'Invalid captured_at timestamp', ['captured_at']);
    }
  }
  return db.evidence.create({
    data: {
      file_path,
      file_hash,
      latitude: gps_missing_flag ? null : f.latitude,
      longitude: gps_missing_flag ? null : f.longitude,
      captured_at: capturedAt,
      gps_missing_flag,
    },
  });
}

function signFileUrl(name: string, exp: number) {
  return createHmac('sha256', env.FILE_URL_SECRET).update(`${name}.${exp}`).digest('hex');
}

export async function getPhotoUrl(photo: { file_path: string } | null | undefined): Promise<string | null> {
  if (!photo?.file_path) return null;
  const name = safeName(photo.file_path);
  const localFile = path.join(UPLOADS_DIR, name);
  if (env.STORAGE_DRIVER === 'supabase' && !existsSync(localFile)) {
    const supabase = getSupabase();
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(name, 300);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  }
  const exp = Math.floor(Date.now() / 1000) + 300;
  const sig = signFileUrl(name, exp);
  return `/files/${encodeURIComponent(name)}?exp=${exp}&sig=${sig}`;
}

export const filesRouter = Router();

filesRouter.get('/:name', async (req, res, next) => {
  try {
    const name = safeName(req.params.name);
    const exp = Number(req.query.exp);
    const sig = typeof req.query.sig === 'string' ? req.query.sig : '';

    if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
      res.sendStatus(403);
      return;
    }

    const expected = Buffer.from(signFileUrl(name, exp), 'utf8');
    const provided = Buffer.from(sig, 'utf8');
    if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
      res.sendStatus(403);
      return;
    }

    const row = await db.evidence.findFirst({ where: { file_path: name } });
    if (!row) {
      res.sendStatus(404);
      return;
    }

    const fullPath = path.join(UPLOADS_DIR, name);
    if (!existsSync(fullPath)) {
      res.sendStatus(404);
      return;
    }

    const buf = await readFile(fullPath);
    const actualHash = createHash('sha256').update(buf).digest('hex');
    if (actualHash !== row.file_hash) {
      await audit(null, 'system', 'evidence_tampered', 'evidence', row.photo_id, { file_path: name });
      res.status(409).json({
        error: {
          code: 'EVIDENCE_TAMPERED',
          message: 'Evidence integrity verification failed',
        },
      });
      return;
    }

    res.type(name.endsWith('.png') ? 'image/png' : 'image/jpeg');
    res.send(buf);
  } catch (err) {
    next(err);
  }
});
