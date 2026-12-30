import { GoogleGenAI } from '@google/genai';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../env';
import { allow } from '../middleware/auth';
import type { DocumentOcrResult } from '../shared/types';

// Mounted at /api/ocr in app.ts
const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const EMPTY_PLATE_OCR = {
  vehicle_no: null,
  vehicle_type: null,
  colour: null,
} as const;

const EMPTY_DOCUMENT_OCR: DocumentOcrResult = {
  doc_type: null,
  doc_number: null,
  expiry_date: null,
  driver_name: null,
  licence_no: null,
  vehicle_no: null,
};

function normalisePlate(v: string | null | undefined): string | null {
  if (!v) return null;
  const norm = v.toUpperCase().replace(/[\s-]+/g, '');
  return /^[A-Z0-9]{4,12}$/.test(norm) ? norm : null;
}

const ocrResultSchema = z.object({
  vehicle_no: z
    .string()
    .nullable()
    .optional()
    .catch(null)
    .transform((v) => normalisePlate(v)),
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

const documentOcrResultSchema = z.object({
  doc_type: z
    .enum(['rc', 'insurance', 'pollution', 'permit', 'licence', 'aadhaar'])
    .nullable()
    .optional()
    .catch(null)
    .transform((v) => v ?? null),
  doc_number: z
    .string()
    .trim()
    .nullable()
    .optional()
    .catch(null)
    .transform((v) => (v && v.length > 0 ? v : null)),
  expiry_date: z
    .string()
    .trim()
    .nullable()
    .optional()
    .catch(null)
    .transform((v) => {
      if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
      const d = new Date(`${v}T00:00:00.000Z`);
      return Number.isNaN(d.getTime()) ? null : v;
    }),
  driver_name: z
    .string()
    .trim()
    .nullable()
    .optional()
    .catch(null)
    .transform((v) => (v && v.length > 0 ? v : null)),
  licence_no: z
    .string()
    .trim()
    .nullable()
    .optional()
    .catch(null)
    .transform((v) => (v && v.length > 0 ? v : null)),
  vehicle_no: z
    .string()
    .nullable()
    .optional()
    .catch(null)
    .transform((v) => normalisePlate(v)),
});

function detectImageMimeType(buf: Buffer): 'image/png' | 'image/jpeg' | null {
  if (buf.subarray(0, 4).toString('hex') === '89504e47') return 'image/png';
  if (buf.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  return null;
}

router.post('/plate', allow('field'), upload.single('photo'), async (req, res) => {
  try {
    if (!req.file || !env.GEMINI_API_KEY) {
      res.status(200).json(EMPTY_PLATE_OCR);
      return;
    }

    const mimeType = detectImageMimeType(req.file.buffer);
    if (!mimeType) {
      res.status(200).json(EMPTY_PLATE_OCR);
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
      res.status(200).json(EMPTY_PLATE_OCR);
      return;
    }

    const parsedJson: unknown = JSON.parse(text);
    const parsed = ocrResultSchema.safeParse(parsedJson);
    if (!parsed.success) {
      res.status(200).json(EMPTY_PLATE_OCR);
      return;
    }

    res.status(200).json(parsed.data);
  } catch {
    res.status(200).json(EMPTY_PLATE_OCR);
  }
});

router.post('/document', allow('field'), upload.single('photo'), async (req, res) => {
  try {
    if (!req.file || !env.GEMINI_API_KEY) {
      res.status(200).json(EMPTY_DOCUMENT_OCR);
      return;
    }

    const mimeType = detectImageMimeType(req.file.buffer);
    if (!mimeType) {
      res.status(200).json(EMPTY_DOCUMENT_OCR);
      return;
    }

    const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    const out = await ai.models.generateContent({
      model: env.GEMINI_MODEL,
      contents: [
        { inlineData: { mimeType, data: req.file.buffer.toString('base64') } },
        {
          text: 'Extract fields from this Indian vehicle or driver document (RC, Driving Licence, Aadhaar Card, Insurance, PUC/pollution certificate, or Permit). For Aadhaar cards, set doc_type to "aadhaar", doc_number to the 12-digit Aadhaar number (digits/spaces), and driver_name to the holder name. Return JSON {doc_type: rc|insurance|pollution|permit|licence|aadhaar|null, doc_number: string|null, expiry_date: YYYY-MM-DD|null, driver_name: string|null, licence_no: string|null, vehicle_no: string|null}. Use null if unreadable or missing.',
        },
      ],
      config: { responseMimeType: 'application/json' },
    });

    const text = out.text?.trim();
    if (!text) {
      res.status(200).json(EMPTY_DOCUMENT_OCR);
      return;
    }

    const parsedJson: unknown = JSON.parse(text);
    const parsed = documentOcrResultSchema.safeParse(parsedJson);
    if (!parsed.success) {
      res.status(200).json(EMPTY_DOCUMENT_OCR);
      return;
    }

    res.status(200).json(parsed.data);
  } catch {
    res.status(200).json(EMPTY_DOCUMENT_OCR);
  }
});

export default router;
