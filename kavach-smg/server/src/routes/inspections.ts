import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db';
import { allow } from '../middleware/auth';
import { requireDuty } from '../middleware/duty';
import { HttpError } from '../middleware/error';
import { audit } from '../services/audit';
import { emitSeizureNew } from '../services/socket';
import { getPhotoUrl } from '../services/storage';
import { touch } from '../services/touch';
import type {
  ApprovalStatus,
  CaseStatus,
  Movement,
  Reason,
  Result,
  Role,
  VehicleType,
} from '../shared/types';

// Mounted at /api/inspections in app.ts
const router = Router();

const VEHICLE_NO_RE = /^[A-Z0-9]{4,12}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function normaliseVehicleNo(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]+/g, '');
}

function maskIdNumber(idNumber: string | null, role: Role): string | null {
  if (idNumber === null || role !== 'checking') return idNumber;
  if (idNumber.length <= 4) return idNumber;
  return `${'*'.repeat(idNumber.length - 4)}${idNumber.slice(-4)}`;
}

function parseQueryDate(raw: string, bound: 'from' | 'to'): Date {
  const value = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const d = new Date(`${value}${bound === 'from' ? 'T00:00:00.000Z' : 'T23:59:59.999Z'}`);
    if (!Number.isNaN(d.getTime())) return d;
  } else {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  throw new HttpError(400, 'VALIDATION', `Invalid ${bound} date`, [bound]);
}

function parseExpiryDate(raw: string): Date {
  const trimmed = raw.trim();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? new Date(`${trimmed}T00:00:00.000Z`)
    : new Date(trimmed);
  if (Number.isNaN(d.getTime())) {
    throw new HttpError(400, 'VALIDATION', 'Invalid expiry_date in documents', ['documents']);
  }
  return d;
}

const getQuerySchema = z.object({
  checkpost_id: z.string().uuid('Invalid checkpost_id').optional(),
  vehicle_no: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  result: z.enum(['clear', 'hold', 'emergency', 'seized']).optional(),
});

const passengerSchema = z
  .object({
    passenger_name: z.string().trim().optional(),
    id_type: z.string().trim().optional(),
    id_number: z.string().trim().optional(),
  })
  .strict();

const documentSchema = z
  .object({
    doc_type: z.enum(['rc', 'insurance', 'pollution', 'permit', 'licence', 'aadhaar']),
    doc_number: z.string().trim().optional(),
    expiry_date: z.string().trim().optional(),
    doc_status: z.enum(['valid', 'expired', 'missing', 'mismatch']),
  })
  .strict();

const cashGoodsSchema = z
  .object({
    cash_amount: z.number().finite().min(0, 'cash_amount must be >= 0').optional(),
    goods_type: z.string().trim().optional(),
    quantity: z.string().trim().optional(),
    goods_value: z.number().finite().min(0, 'goods_value must be >= 0').optional(),
    owner_name: z.string().trim().optional(),
    proof_status: z.enum(['shown', 'not_shown']).optional(),
  })
  .strict();

const createInspectionSchema = z
  .object({
    checkpost_id: z.string().uuid('Invalid checkpost_id'),
    vehicle_no: z
      .string()
      .transform(normaliseVehicleNo)
      .refine((v) => VEHICLE_NO_RE.test(v), 'vehicle_no must be 4 to 12 letters or digits'),
    vehicle_type: z.enum(['two_wheeler', 'car', 'bus', 'truck', 'other']),
    movement: z.enum(['entry', 'exit']),
    result: z.enum(['clear', 'hold', 'emergency', 'seized']),
    make_model: z.string().trim().optional(),
    colour: z.string().trim().optional(),
    driver_name: z.string().trim().optional(),
    driver_phone: z.string().trim().optional(),
    licence_no: z.string().trim().optional(),
    passenger_count: z.number().int().min(0).max(200).optional(),
    source: z
      .string({ required_error: 'source is required' })
      .trim()
      .min(2, 'source must be between 2 and 120 characters')
      .max(120, 'source must be between 2 and 120 characters'),
    destination: z
      .string({ required_error: 'destination is required' })
      .trim()
      .min(2, 'destination must be between 2 and 120 characters')
      .max(120, 'destination must be between 2 and 120 characters'),
    purpose: z.string().trim().optional(),
    remarks: z.string().trim().optional(),
    photo_id: z.string().uuid('Invalid photo_id').optional(),
    extra_photo_ids: z.array(z.string().uuid('Invalid extra_photo_ids entry')).max(10).optional(),
    reason: z.enum(['cash', 'goods', 'liquor', 'document', 'suspicious_activity', 'other']).optional(),
    case_no: z.number().int().positive('Invalid case_no').optional(),
    passengers: z.array(passengerSchema).optional(),
    documents: z.array(documentSchema).optional(),
    cash_goods: z.array(cashGoodsSchema).optional(),
    client_ref: z.string().trim().min(1).max(128).optional(),
    device_time: z.string().datetime({ offset: true }).optional(),
    is_offline: z.boolean().optional(),
  })
  .strict();

const inspectionInclude = {
  checkpost: { select: { checkpost_name: true } },
  officer: { select: { full_name: true } },
  photo: { select: { file_path: true } },
  passengers: true,
  documents: true,
  cash_goods: true,
  cases: { orderBy: { case_no: 'desc' as const } },
};

interface InspectionWithRelations {
  inspection_id: string;
  checkpost_id: string;
  officer_id: string;
  vehicle_no: string;
  vehicle_type: VehicleType;
  make_model: string | null;
  colour: string | null;
  movement: Movement;
  driver_name: string | null;
  driver_phone: string | null;
  licence_no: string | null;
  passenger_count: number | null;
  source: string | null;
  destination: string | null;
  purpose: string | null;
  inspected_at: Date;
  result: Result;
  remarks: string | null;
  photo_id: string | null;
  extra_photo_ids: string[];
  client_ref: string | null;
  device_time: Date | null;
  is_offline: boolean;
  checkpost: { checkpost_name: string };
  officer: { full_name: string };
  photo: { file_path: string } | null;
  passengers: Array<{
    passenger_id: string;
    inspection_id: string;
    passenger_name: string | null;
    id_type: string | null;
    id_number: string | null;
  }>;
  documents: Array<{
    document_id: string;
    inspection_id: string;
    doc_type: string;
    doc_number: string | null;
    expiry_date: Date | null;
    doc_status: string;
  }>;
  cash_goods: Array<{
    cash_goods_id: string;
    inspection_id: string;
    cash_amount: { toString(): string } | number | null;
    goods_type: string | null;
    quantity: string | null;
    goods_value: { toString(): string } | number | null;
    owner_name: string | null;
    proof_status: string | null;
  }>;
  cases: Array<{
    case_no: number;
    inspection_id: string;
    reason: Reason;
    case_status: CaseStatus;
    assigned_to: string | null;
    approval_status: ApprovalStatus;
    action_note: string | null;
  }>;
}

async function loadExtraPhotoUrlMap(ids: string[]): Promise<Map<string, string>> {
  const unique = Array.from(new Set(ids));
  const map = new Map<string, string>();
  if (unique.length === 0) return map;

  const evidenceRows = await db.evidence.findMany({
    where: { photo_id: { in: unique } },
    select: { photo_id: true, file_path: true },
  });
  await Promise.all(
    evidenceRows.map(async (ev) => {
      const url = await getPhotoUrl(ev);
      if (url) map.set(ev.photo_id, url);
    })
  );
  return map;
}

async function formatInspection(
  insp: InspectionWithRelations,
  role: Role,
  extraUrlMap: Map<string, string>
) {
  const extraIds = insp.extra_photo_ids ?? [];
  const extra_photo_urls = extraIds
    .map((id) => extraUrlMap.get(id))
    .filter((u): u is string => Boolean(u));

  return {
    inspection_id: insp.inspection_id,
    checkpost_id: insp.checkpost_id,
    checkpost_name: insp.checkpost.checkpost_name,
    officer_id: insp.officer_id,
    officer_name: insp.officer.full_name,
    vehicle_no: insp.vehicle_no,
    vehicle_type: insp.vehicle_type,
    make_model: insp.make_model,
    colour: insp.colour,
    movement: insp.movement,
    driver_name: insp.driver_name,
    driver_phone: insp.driver_phone,
    licence_no: insp.licence_no,
    passenger_count: insp.passenger_count,
    source: insp.source,
    destination: insp.destination,
    purpose: insp.purpose,
    inspected_at: insp.inspected_at.toISOString(),
    result: insp.result,
    remarks: insp.remarks,
    photo_id: insp.photo_id,
    photo_url: await getPhotoUrl(insp.photo),
    extra_photo_ids: extraIds,
    extra_photo_urls,
    client_ref: insp.client_ref,
    device_time: insp.device_time ? insp.device_time.toISOString() : null,
    is_offline: insp.is_offline,
    passengers: insp.passengers.map((p) => ({
      passenger_id: p.passenger_id,
      inspection_id: p.inspection_id,
      passenger_name: p.passenger_name,
      id_type: p.id_type,
      id_number: maskIdNumber(p.id_number, role),
    })),
    documents: insp.documents.map((d) => ({
      document_id: d.document_id,
      inspection_id: d.inspection_id,
      doc_type: d.doc_type,
      doc_number: d.doc_number,
      expiry_date: d.expiry_date ? d.expiry_date.toISOString().slice(0, 10) : null,
      doc_status: d.doc_status,
    })),
    cash_goods: insp.cash_goods.map((cg) => ({
      cash_goods_id: cg.cash_goods_id,
      inspection_id: cg.inspection_id,
      cash_amount: cg.cash_amount !== null ? Number(cg.cash_amount) : null,
      goods_type: cg.goods_type,
      quantity: cg.quantity,
      goods_value: cg.goods_value !== null ? Number(cg.goods_value) : null,
      owner_name: cg.owner_name,
      proof_status: cg.proof_status,
    })),
    cases: insp.cases.map((c) => ({
      case_no: c.case_no,
      inspection_id: c.inspection_id,
      reason: c.reason,
      case_status: c.case_status,
      assigned_to: c.assigned_to,
      approval_status: c.approval_status,
      action_note: c.action_note,
    })),
  };
}

function buildExistingResponse(existing: {
  inspection_id: string;
  vehicle_no: string;
  result: Result;
  inspected_at: Date;
  cases: Array<{ case_no: number }>;
}) {
  return {
    inspection_id: existing.inspection_id,
    vehicle_no: existing.vehicle_no,
    result: existing.result,
    inspected_at: existing.inspected_at.toISOString(),
    case_no: existing.cases[0]?.case_no ?? null,
    warnings: [] as string[],
  };
}

router.get('/', allow('admin', 'field', 'checking'), async (req, res, next) => {
  try {
    const query = getQuerySchema.parse(req.query);
    const isAdmin = req.user!.role === 'admin';
    const where: Prisma.inspectionsWhereInput = {};

    if (!isAdmin) {
      const assignments = await db.assignments.findMany({
        where: { user_id: req.user!.user_id, shift_end: { gte: new Date() } },
        select: { checkpost_id: true },
      });
      const myPostIds = Array.from(new Set(assignments.map((a) => a.checkpost_id)));
      if (query.checkpost_id) {
        if (!myPostIds.includes(query.checkpost_id)) {
          throw new HttpError(403, 'FORBIDDEN', 'You are not assigned to this checkpost');
        }
        where.checkpost_id = query.checkpost_id;
      } else {
        if (myPostIds.length === 0) {
          res.json([]);
          return;
        }
        where.checkpost_id = { in: myPostIds };
      }
    } else if (query.checkpost_id) {
      where.checkpost_id = query.checkpost_id;
    }

    if (query.vehicle_no) {
      const normalised = normaliseVehicleNo(query.vehicle_no);
      if (normalised) {
        where.vehicle_no = normalised;
      }
    }
    if (query.result) {
      where.result = query.result;
    }
    if (query.from || query.to) {
      const inspectedAt: Prisma.DateTimeFilter = {};
      if (query.from) inspectedAt.gte = parseQueryDate(query.from, 'from');
      if (query.to) inspectedAt.lte = parseQueryDate(query.to, 'to');
      where.inspected_at = inspectedAt;
    }

    const rows = await db.inspections.findMany({
      where,
      include: inspectionInclude,
      orderBy: { inspected_at: 'desc' },
    });

    const allExtraIds = rows.flatMap((r) => r.extra_photo_ids ?? []);
    const extraUrlMap = await loadExtraPhotoUrlMap(allExtraIds);
    const formatted = await Promise.all(
      rows.map((r) => formatInspection(r, req.user!.role, extraUrlMap))
    );
    res.json(formatted);
  } catch (err) {
    next(err);
  }
});

router.post('/', allow('field'), async (req, res, next) => {
  try {
    const body = createInspectionSchema.parse(req.body);

    // Idempotent retry check for client_ref before writing anything
    if (body.client_ref) {
      const existing = await db.inspections.findUnique({
        where: { client_ref: body.client_ref },
        include: { cases: { orderBy: { case_no: 'desc' }, take: 1, select: { case_no: true } } },
      });
      if (existing) {
        if (existing.officer_id !== req.user!.user_id) {
          throw new HttpError(409, 'CONFLICT', 'client_ref already exists', ['client_ref']);
        }
        res.status(200).json(buildExistingResponse(existing));
        return;
      }
    }

    const deviceTime = body.device_time ? new Date(body.device_time) : undefined;
    await requireDuty(
      req.user!.user_id,
      body.checkpost_id,
      body.is_offline && deviceTime ? deviceTime : undefined
    );

    const rules = await db.rules.findUniqueOrThrow({ where: { rule_id: 1 } });

    if (body.result === 'clear') {
      const forbidden: string[] = [];
      if (body.reason !== undefined) forbidden.push('reason');
      if (body.case_no !== undefined) forbidden.push('case_no');
      if (forbidden.length > 0) {
        throw new HttpError(
          400,
          'VALIDATION',
          `${forbidden.join(', ')} forbidden when result is clear`,
          forbidden
        );
      }
      if (rules.photo_required && !body.photo_id) {
        throw new HttpError(400, 'VALIDATION', 'photo_id is required by current rules', ['photo_id']);
      }
    } else {
      const missing: string[] = [];
      if (!body.driver_name) missing.push('driver_name');
      if (!body.reason) missing.push('reason');
      if (!body.photo_id) missing.push('photo_id');
      if (missing.length > 0) {
        throw new HttpError(
          400,
          'VALIDATION',
          `${missing.join(', ')} required when result is ${body.result}`,
          missing
        );
      }

      if (body.reason === 'cash' || body.reason === 'goods' || body.reason === 'liquor') {
        const hasCashOrGoods = (body.cash_goods ?? []).some(
          (item) => item.cash_amount !== undefined || Boolean(item.goods_type)
        );
        if (!hasCashOrGoods) {
          throw new HttpError(
            400,
            'VALIDATION',
            'At least one cash_goods item with cash_amount or goods_type is required',
            ['cash_goods']
          );
        }
      }
    }

    const cleanExtraPhotoIds = Array.from(
      new Set((body.extra_photo_ids ?? []).filter((id) => id !== body.photo_id))
    );

    if (body.photo_id) {
      const photo = await db.evidence.findUnique({
        where: { photo_id: body.photo_id },
        select: { photo_id: true },
      });
      if (!photo) {
        throw new HttpError(400, 'VALIDATION', 'Referenced photo_id does not exist', ['photo_id']);
      }
    }

    if (cleanExtraPhotoIds.length > 0) {
      const foundExtras = await db.evidence.findMany({
        where: { photo_id: { in: cleanExtraPhotoIds } },
        select: { photo_id: true },
      });
      if (foundExtras.length !== cleanExtraPhotoIds.length) {
        throw new HttpError(
          400,
          'VALIDATION',
          'One or more extra_photo_ids do not exist',
          ['extra_photo_ids']
        );
      }
    }

    const parsedDocuments = (body.documents ?? []).map((d) => ({
      doc_type: d.doc_type,
      doc_number: d.doc_number || null,
      expiry_date: d.expiry_date ? parseExpiryDate(d.expiry_date) : null,
      doc_status: d.doc_status,
    }));

    const now = new Date();
    const since24h = new Date(now.getTime() - DAY_MS);

    const [currentCheckpost, recent24h] = await Promise.all([
      db.checkposts.findUnique({
        where: { checkpost_id: body.checkpost_id },
        select: {
          checkpost_id: true,
          checkpost_name: true,
          station_name: true,
          road_name: true,
        },
      }),
      db.inspections.findMany({
        where: {
          vehicle_no: body.vehicle_no,
          inspected_at: { gte: since24h },
        },
        orderBy: { inspected_at: 'desc' },
        select: {
          checkpost_id: true,
          movement: true,
          destination: true,
        },
      }),
    ]);

    const destinationMatchesCheckpost = (
      declaredDest: string,
      post: {
        checkpost_name: string;
        station_name: string | null;
        road_name: string | null;
      } | null
    ): boolean => {
      if (!post) return false;
      const d = declaredDest.trim().toLowerCase();
      if (!d) return false;
      const candidates = [post.checkpost_name, post.station_name, post.road_name]
        .filter((s): s is string => Boolean(s && s.trim()))
        .map((s) => s.trim().toLowerCase());
      return candidates.some((c) => c.includes(d) || d.includes(c));
    };

    const warnings: string[] = [];
    const latestEntry = recent24h.find((r) => r.movement === 'entry');
    if (body.movement === 'exit' && !latestEntry) {
      warnings.push('no_entry_record');
    }
    const latestDest = recent24h[0]?.destination?.trim();
    const currentDest = body.destination.trim();
    if (latestDest && currentDest && latestDest.toLowerCase() !== currentDest.toLowerCase()) {
      warnings.push('destination_mismatch');
    }

    const entryDest = latestEntry?.destination?.trim() ?? '';
    const entryDestLower = entryDest.toLowerCase();
    const currentDestLower = currentDest.toLowerCase();
    const exitRouteDeviation =
      body.movement === 'exit' &&
      Boolean(entryDest) &&
      !destinationMatchesCheckpost(entryDest, currentCheckpost) &&
      entryDestLower !== currentDestLower;
    const crossPostConflict =
      Boolean(latestEntry) &&
      latestEntry!.checkpost_id !== body.checkpost_id &&
      Boolean(entryDest) &&
      entryDestLower !== currentDestLower;
    if (exitRouteDeviation || crossPostConflict) {
      warnings.push('route_deviation');
    }

    const totalCash = (body.cash_goods ?? []).reduce((sum, item) => sum + (item.cash_amount ?? 0), 0);
    const totalGoods = (body.cash_goods ?? []).reduce((sum, item) => sum + (item.goods_value ?? 0), 0);
    if (totalCash > Number(rules.cash_limit)) {
      warnings.push('over_cash_limit');
    }
    if (totalGoods > Number(rules.goods_limit)) {
      warnings.push('over_goods_limit');
    }

    let createdResult: {
      inspection: {
        inspection_id: string;
        checkpost_id: string;
        vehicle_no: string;
        result: Result;
        inspected_at: Date;
        is_offline: boolean;
      };
      caseRow: { case_no: number; reason: Reason } | null;
    };

    try {
      createdResult = await db.$transaction(async (tx) => {
        const inspection = await tx.inspections.create({
          data: {
            checkpost_id: body.checkpost_id,
            officer_id: req.user!.user_id,
            vehicle_no: body.vehicle_no,
            vehicle_type: body.vehicle_type,
            make_model: body.make_model || null,
            colour: body.colour || null,
            movement: body.movement,
            driver_name: body.driver_name || null,
            driver_phone: body.driver_phone || null,
            licence_no: body.licence_no || null,
            passenger_count: body.passenger_count ?? null,
            source: body.source || null,
            destination: body.destination || null,
            purpose: body.purpose || null,
            inspected_at: now,
            result: body.result,
            remarks: body.remarks || null,
            photo_id: body.photo_id ?? null,
            extra_photo_ids: cleanExtraPhotoIds,
            client_ref: body.client_ref ?? null,
            device_time: deviceTime ?? null,
            is_offline: Boolean(body.is_offline),
            passengers: body.passengers?.length
              ? {
                  create: body.passengers.map((p) => ({
                    passenger_name: p.passenger_name || null,
                    id_type: p.id_type || null,
                    id_number: p.id_number || null,
                  })),
                }
              : undefined,
            documents: parsedDocuments.length ? { create: parsedDocuments } : undefined,
            cash_goods: body.cash_goods?.length
              ? {
                  create: body.cash_goods.map((cg) => ({
                    cash_amount: cg.cash_amount ?? null,
                    goods_type: cg.goods_type || null,
                    quantity: cg.quantity || null,
                    goods_value: cg.goods_value ?? null,
                    owner_name: cg.owner_name || null,
                    proof_status: cg.proof_status ?? null,
                  })),
                }
              : undefined,
          },
          select: {
            inspection_id: true,
            checkpost_id: true,
            vehicle_no: true,
            result: true,
            inspected_at: true,
            is_offline: true,
          },
        });

        let caseRow: { case_no: number; reason: Reason } | null = null;
        if (
          body.result === 'hold' ||
          body.result === 'emergency' ||
          body.result === 'seized'
        ) {
          if (body.case_no !== undefined) {
            const existingCase = await tx.cases.findUnique({
              where: { case_no: body.case_no },
              select: { case_no: true },
            });
            if (!existingCase) {
              throw new HttpError(404, 'NOT_FOUND', 'Referenced case_no not found', ['case_no']);
            }
            caseRow = await tx.cases.update({
              where: { case_no: body.case_no },
              data: { inspection_id: inspection.inspection_id },
              select: { case_no: true, reason: true },
            });
          } else {
            caseRow = await tx.cases.create({
              data: {
                inspection_id: inspection.inspection_id,
                reason: body.reason!,
              },
              select: { case_no: true, reason: true },
            });
          }
        }

        return { inspection, caseRow };
      });
    } catch (err) {
      // Handle concurrent duplicate client_ref race idempotently
      if (
        body.client_ref &&
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const existing = await db.inspections.findUnique({
          where: { client_ref: body.client_ref },
          include: { cases: { orderBy: { case_no: 'desc' }, take: 1, select: { case_no: true } } },
        });
        if (existing) {
          if (existing.officer_id !== req.user!.user_id) {
            throw new HttpError(409, 'CONFLICT', 'client_ref already exists', ['client_ref']);
          }
          res.status(200).json(buildExistingResponse(existing));
          return;
        }
      }
      throw err;
    }

    const { inspection, caseRow } = createdResult;

    await touch(inspection.checkpost_id);

    await audit(
      req.user!.user_id,
      req.user!.role,
      'inspection_created',
      'inspections',
      inspection.inspection_id,
      {
        checkpost_id: inspection.checkpost_id,
        vehicle_no: inspection.vehicle_no,
        result: inspection.result,
        case_no: caseRow?.case_no ?? null,
        is_offline: inspection.is_offline,
        warnings,
      }
    );

    if (
      caseRow &&
      (inspection.result === 'hold' ||
        inspection.result === 'emergency' ||
        inspection.result === 'seized')
    ) {
      emitSeizureNew({
        case_no: caseRow.case_no,
        inspection_id: inspection.inspection_id,
        checkpost_id: inspection.checkpost_id,
        vehicle_no: inspection.vehicle_no,
        reason: caseRow.reason,
        result: inspection.result,
        inspected_at: inspection.inspected_at,
      });
    }

    res.status(201).json({
      inspection_id: inspection.inspection_id,
      vehicle_no: inspection.vehicle_no,
      result: inspection.result,
      inspected_at: inspection.inspected_at.toISOString(),
      case_no: caseRow?.case_no ?? null,
      warnings,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
