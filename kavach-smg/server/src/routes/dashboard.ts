import { Router } from 'express';
import { db } from '../db';
import { allow } from '../middleware/auth';
import type { VehicleType } from '../shared/types';

// Mounted at /api/dashboard in app.ts
const router = Router();

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // Asia/Kolkata is UTC+05:30 (no DST)
const DAY_MS = 24 * 60 * 60 * 1000;

function getIstDayBoundsUtc(now: Date = new Date()): { start: Date; end: Date } {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const startUtcMs =
    Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate(), 0, 0, 0, 0) -
    IST_OFFSET_MS;
  return {
    start: new Date(startUtcMs),
    end: new Date(startUtcMs + DAY_MS),
  };
}

router.get('/', allow('admin'), async (_req, res, next) => {
  try {
    const { start, end } = getIstDayBoundsUtc();

    const [posts, todayInspections, openCasesRows, seizedInspections, recentVisitsRows] =
      await Promise.all([
        db.checkposts.findMany({
          select: {
            checkpost_id: true,
            checkpost_name: true,
            status: true,
          },
          orderBy: { checkpost_name: 'asc' },
        }),
        db.inspections.findMany({
          where: {
            inspected_at: { gte: start, lt: end },
          },
          select: {
            checkpost_id: true,
            vehicle_type: true,
            movement: true,
          },
        }),
        db.cases.findMany({
          where: {
            case_status: { not: 'closed' },
          },
          select: {
            inspection: {
              select: { checkpost_id: true },
            },
          },
        }),
        db.inspections.findMany({
          where: {
            result: 'seized',
            cases: {
              none: { approval_status: 'rejected' },
            },
          },
          select: {
            checkpost_id: true,
            cash_goods: {
              select: { cash_amount: true },
            },
          },
        }),
        db.visits.findMany({
          take: 10,
          orderBy: { visit_at: 'desc' },
          include: {
            checkpost: { select: { checkpost_name: true } },
            officer: { select: { full_name: true } },
          },
        }),
      ]);

    let active_posts = 0;
    let inactive_posts = 0;
    let closed_posts = 0;

    const postStats = new Map<
      string,
      {
        checkpost_id: string;
        checkpost_name: string;
        entries: number;
        exits: number;
        seized_cash: number;
        open_cases: number;
      }
    >();

    for (const p of posts) {
      if (p.status === 'active') active_posts += 1;
      else if (p.status === 'inactive') inactive_posts += 1;
      else if (p.status === 'closed') closed_posts += 1;

      postStats.set(p.checkpost_id, {
        checkpost_id: p.checkpost_id,
        checkpost_name: p.checkpost_name,
        entries: 0,
        exits: 0,
        seized_cash: 0,
        open_cases: 0,
      });
    }

    const by_vehicle_type: Record<VehicleType, number> = {
      car: 0,
      truck: 0,
      two_wheeler: 0,
      bus: 0,
      other: 0,
    };

    for (const insp of todayInspections) {
      by_vehicle_type[insp.vehicle_type] += 1;
      const entry = postStats.get(insp.checkpost_id);
      if (entry) {
        if (insp.movement === 'entry') entry.entries += 1;
        else if (insp.movement === 'exit') entry.exits += 1;
      }
    }

    for (const c of openCasesRows) {
      const entry = postStats.get(c.inspection.checkpost_id);
      if (entry) {
        entry.open_cases += 1;
      }
    }

    let seized_cash = 0;
    for (const insp of seizedInspections) {
      let inspCash = 0;
      for (const cg of insp.cash_goods) {
        if (cg.cash_amount !== null) {
          const amt = Number(cg.cash_amount);
          if (Number.isFinite(amt)) {
            inspCash += amt;
          }
        }
      }
      seized_cash += inspCash;
      const entry = postStats.get(insp.checkpost_id);
      if (entry) {
        entry.seized_cash += inspCash;
      }
    }

    const recent_visits = recentVisitsRows.map((v) => ({
      visit_id: v.visit_id,
      checkpost_id: v.checkpost_id,
      checkpost_name: v.checkpost.checkpost_name,
      officer_id: v.officer_id,
      officer_name: v.officer.full_name,
      visit_at: v.visit_at.toISOString(),
      distance_meters: Math.round(v.distance_meters),
      location_verified: v.location_verified,
      checklist: v.checklist,
      visit_remarks: v.visit_remarks,
    }));

    res.json({
      active_posts,
      inactive_posts,
      closed_posts,
      vehicles_today: todayInspections.length,
      open_cases: openCasesRows.length,
      seized_cash,
      by_checkpost: Array.from(postStats.values()),
      by_vehicle_type,
      recent_visits,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
