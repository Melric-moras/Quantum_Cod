import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db';
import { allow } from '../middleware/auth';
import { requireDuty } from '../middleware/duty';
import { HttpError } from '../middleware/error';
import { audit } from '../services/audit';
import { emitSeizureNew } from '../services/socket';
import { getPhotoUrl } from '../services/storage';
import type {
  ApprovalStatus,
  CaseStatus,
  Movement,
  Reason,
  Result,
  VehicleType,
} from '../shared/types';

// Mounted at /api/cases in app.ts
const router = Router();

const createCaseSchema = z
  .object({
    inspection_id: z.string().uuid('Invalid inspection_id'),
    reason: z.enum(['cash', 'goods', 'liquor', 'document', 'suspicious_activity', 'other']),
    action_note: z.string().trim().min(1, 'action_note cannot be empty').max(1000).optional(),
  })
  .strict();

const patchCaseSchema = z
  .object({
    case_status: z.enum(['reported', 'acknowledged', 'investigating', 'closed']).optional(),
    approval_status: z.enum(['pending', 'approved', 'rejected']).optional(),
    assigned_to: z.string().uuid('Invalid assigned_to').nullable().optional(),
    action_note: z.string().trim().min(1, 'action_note cannot be empty').max(1000).optional(),
  })
  .strict();

const caseInclude = {
  assignee: {
    select: { full_name: true },
  },
  inspection: {
    include: {
      checkpost: { select: { checkpost_name: true } },
      officer: { select: { full_name: true } },
      photo: true,
      passengers: true,
      documents: true,
      cash_goods: true,
    },
  },
};

interface CaseWithRelations {
  case_no: number;
  inspection_id: string;
  reason: Reason;
  case_status: CaseStatus;
  assigned_to: string | null;
  approval_status: ApprovalStatus;
  action_note: string | null;
  assignee: { full_name: string } | null;
  inspection: {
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
    photo: {
      photo_id: string;
      file_path: string;
      file_hash: string;
      latitude: number | null;
      longitude: number | null;
      captured_at: Date | null;
      gps_missing_flag: boolean;
    } | null;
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
  };
}

function appendActionNote(
  existing: string | null,
  userLabel: string,
  text: string,
  now: Date
): string {
  const cleanText = text.replace(/\r?\n/g, ' ').trim();
  const line = `${now.toISOString()} | ${userLabel} | ${cleanText}`;
  return existing ? `${existing}\n${line}` : line;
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

async function formatCase(c: CaseWithRelations, extraUrlMap?: Map<string, string>) {
  const insp = c.inspection;
  const photo_url = await getPhotoUrl(insp.photo);
  const extraIds = insp.extra_photo_ids ?? [];
  const resolvedMap = extraUrlMap ?? (await loadExtraPhotoUrlMap(extraIds));
  const extra_photo_urls = extraIds
    .map((id) => resolvedMap.get(id))
    .filter((u): u is string => Boolean(u));

  return {
    case_no: c.case_no,
    inspection_id: c.inspection_id,
    reason: c.reason,
    case_status: c.case_status,
    assigned_to: c.assigned_to,
    assigned_to_name: c.assignee?.full_name ?? null,
    approval_status: c.approval_status,
    action_note: c.action_note,
    vehicle_no: insp.vehicle_no,
    checkpost_name: insp.checkpost.checkpost_name,
    inspection: {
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
      photo_url,
      extra_photo_ids: extraIds,
      extra_photo_urls,
      gps_missing_flag: insp.photo?.gps_missing_flag ?? null,
      client_ref: insp.client_ref,
      device_time: insp.device_time ? insp.device_time.toISOString() : null,
      is_offline: insp.is_offline,
      passengers: insp.passengers.map((p) => ({
        passenger_id: p.passenger_id,
        inspection_id: p.inspection_id,
        passenger_name: p.passenger_name,
        id_type: p.id_type,
        id_number: p.id_number,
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
    },
  };
}

function parseCaseNo(raw: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new HttpError(400, 'VALIDATION', 'Invalid case_no', ['case_no']);
  }
  const caseNo = Number(raw);
  if (!Number.isSafeInteger(caseNo) || caseNo <= 0) {
    throw new HttpError(400, 'VALIDATION', 'Invalid case_no', ['case_no']);
  }
  return caseNo;
}

router.get('/', allow('admin', 'field'), async (req, res, next) => {
  try {
    const isAdmin = req.user!.role === 'admin';
    let postFilter: string[] | undefined;

    if (!isAdmin) {
      const assignments = await db.assignments.findMany({
        where: { user_id: req.user!.user_id, shift_end: { gte: new Date() } },
        select: { checkpost_id: true },
      });
      postFilter = Array.from(new Set(assignments.map((a) => a.checkpost_id)));
      if (postFilter.length === 0) {
        res.json([]);
        return;
      }
    }

    const rows = await db.cases.findMany({
      where: isAdmin ? undefined : { inspection: { checkpost_id: { in: postFilter } } },
      include: caseInclude,
      orderBy: { case_no: 'desc' },
    });

    const allExtraIds = rows.flatMap((c) => c.inspection.extra_photo_ids ?? []);
    const extraUrlMap = await loadExtraPhotoUrlMap(allExtraIds);
    const formatted = await Promise.all(rows.map((c) => formatCase(c, extraUrlMap)));
    res.json(formatted);
  } catch (err) {
    next(err);
  }
});

router.post('/', allow('field'), async (req, res, next) => {
  try {
    const body = createCaseSchema.parse(req.body);

    const inspection = await db.inspections.findUnique({
      where: { inspection_id: body.inspection_id },
      select: {
        inspection_id: true,
        checkpost_id: true,
        vehicle_no: true,
        result: true,
        inspected_at: true,
      },
    });
    if (!inspection) {
      throw new HttpError(404, 'NOT_FOUND', 'Inspection not found');
    }

    await requireDuty(req.user!.user_id, inspection.checkpost_id);

    if (
      inspection.result !== 'hold' &&
      inspection.result !== 'emergency' &&
      inspection.result !== 'seized'
    ) {
      throw new HttpError(
        400,
        'VALIDATION',
        'A case can only be created for an emergency, hold, or seized inspection',
        ['inspection_id']
      );
    }

    let action_note: string | null = null;
    if (body.action_note !== undefined) {
      const actor = await db.users.findUnique({
        where: { user_id: req.user!.user_id },
        select: { full_name: true },
      });
      action_note = appendActionNote(
        null,
        actor?.full_name ?? req.user!.user_id,
        body.action_note,
        new Date()
      );
    }

    const created = await db.cases.create({
      data: {
        inspection_id: inspection.inspection_id,
        reason: body.reason,
        action_note,
      },
      include: caseInclude,
    });

    await audit(req.user!.user_id, req.user!.role, 'case_created', 'cases', String(created.case_no), {
      inspection_id: created.inspection_id,
      checkpost_id: inspection.checkpost_id,
      reason: created.reason,
      result: inspection.result,
    });

    emitSeizureNew({
      case_no: created.case_no,
      inspection_id: created.inspection_id,
      checkpost_id: inspection.checkpost_id,
      vehicle_no: inspection.vehicle_no,
      reason: created.reason,
      result: inspection.result,
      inspected_at: inspection.inspected_at,
    });

    res.status(201).json(await formatCase(created));
  } catch (err) {
    next(err);
  }
});

router.patch('/:case_no', allow('admin', 'field'), async (req, res, next) => {
  try {
    const case_no = parseCaseNo(req.params.case_no);
    const body = patchCaseSchema.parse(req.body);

    if (
      body.case_status === undefined &&
      body.approval_status === undefined &&
      body.assigned_to === undefined &&
      body.action_note === undefined
    ) {
      throw new HttpError(
        400,
        'VALIDATION',
        'Provide at least one of case_status, approval_status, assigned_to, or action_note',
        ['case_status', 'approval_status', 'assigned_to', 'action_note']
      );
    }

    const existing = await db.cases.findUnique({ where: { case_no } });
    if (!existing) {
      throw new HttpError(404, 'NOT_FOUND', 'Case not found');
    }

    const isAdmin = req.user!.role === 'admin';
    if (!isAdmin) {
      if (body.approval_status !== undefined) {
        throw new HttpError(403, 'FORBIDDEN', 'Only admin can update approval_status');
      }
      if (body.assigned_to !== undefined) {
        throw new HttpError(403, 'FORBIDDEN', 'Only admin can assign cases');
      }
      if (body.case_status !== undefined && body.case_status !== 'acknowledged') {
        throw new HttpError(
          403,
          'FORBIDDEN',
          'Field officers may only set case_status to acknowledged'
        );
      }
      if (existing.assigned_to !== req.user!.user_id) {
        throw new HttpError(
          403,
          'FORBIDDEN',
          'Only the assigned field officer may update this case'
        );
      }
    } else if (body.assigned_to) {
      const assignee = await db.users.findUnique({
        where: { user_id: body.assigned_to },
        select: { user_id: true, is_active: true },
      });
      if (!assignee) {
        throw new HttpError(404, 'NOT_FOUND', 'Assigned officer not found');
      }
      if (!assignee.is_active) {
        throw new HttpError(400, 'VALIDATION', 'Cannot assign a case to an inactive user', [
          'assigned_to',
        ]);
      }
    }

    const data: {
      case_status?: CaseStatus;
      approval_status?: ApprovalStatus;
      assigned_to?: string | null;
      action_note?: string;
    } = {};

    if (body.case_status !== undefined) data.case_status = body.case_status;
    if (body.approval_status !== undefined) data.approval_status = body.approval_status;
    if (body.assigned_to !== undefined) data.assigned_to = body.assigned_to;

    if (body.action_note !== undefined) {
      const actor = await db.users.findUnique({
        where: { user_id: req.user!.user_id },
        select: { full_name: true },
      });
      data.action_note = appendActionNote(
        existing.action_note,
        actor?.full_name ?? req.user!.user_id,
        body.action_note,
        new Date()
      );
    }

    const updated = await db.cases.update({
      where: { case_no },
      data,
      include: caseInclude,
    });

    await audit(req.user!.user_id, req.user!.role, 'case_updated', 'cases', String(updated.case_no), {
      fields: Object.keys(data),
      case_status: updated.case_status,
      approval_status: updated.approval_status,
      assigned_to: updated.assigned_to,
      appended_note: body.action_note !== undefined,
    });

    res.json(await formatCase(updated));
  } catch (err) {
    next(err);
  }
});

export default router;
