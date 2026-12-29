import { GoogleGenAI } from '@google/genai';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../env';
import { allow } from '../middleware/auth';

// Mounted at /api/ocr in app.ts
const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const EMPTY_OCR = {
  vehicle_no: null,
  vehicle_type: null,
  colour: null,
} as const;

const ocrResultSchema = z.object({
  vehicle_no: z
    .string()
    .nullable()
    .optional()
    .catch(null)
    .transform((v) => {
      if (!v) return null;
      const norm = v.toUpperCase().replace(/[\s-]+/g, '');
      return /^[A-Z0-9]{4,12}$/.test(norm) ? norm : null;
    }),
  vehicle_type: z
    .enum(['two_wheeler', 'car', 'bus', 'truck', 'other'])
    .nullable()
    .optional()
    .catch(null)
    .transform((v) => v ?? null),
  colour: z
    .string()
    .trim()
    .nullable()
    .optional()
    .catch(null)
    .transform((v) => (v && v.length > 0 ? v : null)),
});

function detectImageMimeType(buf: Buffer): 'image/png' | 'image/jpeg' | null {
  if (buf.subarray(0, 4).toString('hex') === '89504e47') return 'image/png';
  if (buf.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  return null;
}

router.post('/plate', allow('field'), upload.single('photo'), async (req, res) => {
  try {
    if (!req.file || !env.GEMINI_API_KEY) {
      res.status(200).json(EMPTY_OCR);
      return;
    }

    const mimeType = detectImageMimeType(req.file.buffer);
    if (!mimeType) {
      res.status(200).json(EMPTY_OCR);
      return;
    }

    const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    const out = await ai.models.generateContent({
      model: env.GEMINI_MODEL,
      contents: [
        { inlineData: { mimeType, data: req.file.buffer.toString('base64') } },
        {
          text: 'Return JSON {vehicle_no, vehicle_type: two_wheeler|car|bus|truck|other, colour}. Use null if unreadable.',
        },
      ],
      config: { responseMimeType: 'application/json' },
    });

    const text = out.text?.trim();
    if (!text) {
      res.status(200).json(EMPTY_OCR);
      return;
    }

    const parsedJson: unknown = JSON.parse(text);
    const parsed = ocrResultSchema.safeParse(parsedJson);
    if (!parsed.success) {
      res.status(200).json(EMPTY_OCR);
      return;
    }

    res.status(200).json(parsed.data);
  } catch {
    res.status(200).json(EMPTY_OCR);
  }
});

export default router;
