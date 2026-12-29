import type { AutoScheduleFairness } from '../shared/types';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

export interface SchedulerOfficer {
  user_id: string;
  full_name?: string;
}

export interface SchedulerCheckpost {
  checkpost_id: string;
  checkpost_name?: string;
}

export interface SchedulerShiftRecord {
  assignment_id?: string;
  user_id: string;
  checkpost_id: string;
  shift_start: Date;
  shift_end: Date;
  is_manual: boolean;
}

export interface PlannedAssignment {
  user_id: string;
  checkpost_id: string;
  shift_start: Date;
  shift_end: Date;
  is_incharge: boolean;
  is_manual: boolean;
  is_active: boolean;
}

export interface GenerateWeeklyRosterInput {
  officers: SchedulerOfficer[];
  checkposts: SchedulerCheckpost[];
  shift_hours?: 4 | 6 | 8 | 12 | number;
  start_date_iso: string;
  week_number?: number;
  existing_manual_shifts?: SchedulerShiftRecord[];
}

export interface GenerateWeeklyRosterOutput {
  created_assignments: PlannedAssignment[];
  fairness_summary: AutoScheduleFairness;
}

export interface RepairAssignmentRecord {
  assignment_id: string;
  user_id: string;
  checkpost_id: string;
  shift_start: Date;
  shift_end: Date;
  is_manual: boolean;
}

export interface RepairUpdate {
  assignment_id: string;
  user_id: string;
  is_manual: boolean;
}

export interface RepairAfterManualOverrideInput {
  target_assignment: RepairAssignmentRecord;
  new_user_id: string;
  all_active_assignments: RepairAssignmentRecord[];
  officers: SchedulerOfficer[];
}

export interface RepairAfterManualOverrideOutput {
  updated_assignments: RepairUpdate[];
  repaired_count: number;
  untouched_count: number;
  warning?: string;
}

export function parseIstDayStartUtc(startDateIso: string): Date {
  const trimmed = startDateIso.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    const utcMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0) - IST_OFFSET_MS;
    if (!Number.isNaN(utcMs)) return new Date(utcMs);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('Invalid start_date');
  }
  const ist = new Date(parsed.getTime() + IST_OFFSET_MS);
  const utcMs =
    Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 0, 0, 0, 0) -
    IST_OFFSET_MS;
  return new Date(utcMs);
}

function hasOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function isBackToBack(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aEnd === bStart || bEnd === aStart;
}

function hasConflict(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return hasOverlap(aStart, aEnd, bStart, bEnd) || isBackToBack(aStart, aEnd, bStart, bEnd);
}

export function generateWeeklyRoster(
  input: GenerateWeeklyRosterInput
): GenerateWeeklyRosterOutput {
  const shiftHours = input.shift_hours ?? 8;
  const weekNumber = Math.max(1, Math.floor(input.week_number ?? 1));
  const existingManual = input.existing_manual_shifts ?? [];

  const officers = [...input.officers].sort((a, b) => a.user_id.localeCompare(b.user_id));
  const checkposts = [...input.checkposts].sort((a, b) =>
    a.checkpost_id.localeCompare(b.checkpost_id)
  );

  if (officers.length === 0 || checkposts.length === 0) {
    return {
      created_assignments: [],
      fairness_summary: {
        min_shifts: 0,
        max_shifts: 0,
        total_slots: 0,
        officers_scheduled: 0,
      },
    };
  }

  // Deterministic weekly rotation so every officer moves to a new primary post each week
  const primaryPostByOfficer = new Map<string, string>();
  officers.forEach((officer, index) => {
    const primaryPostIndex = (index + (weekNumber - 1)) % checkposts.length;
    primaryPostByOfficer.set(officer.user_id, checkposts[primaryPostIndex].checkpost_id);
  });

  // Track each officer's occupied windows (seeded with existing manual/locked shifts)
  const intervalsByOfficer = new Map<string, Array<{ start: number; end: number }>>();
  const totalCountByOfficer = new Map<string, number>();
  const createdCountByOfficer = new Map<string, number>();

  for (const officer of officers) {
    intervalsByOfficer.set(officer.user_id, []);
    totalCountByOfficer.set(officer.user_id, 0);
    createdCountByOfficer.set(officer.user_id, 0);
  }

  for (const locked of existingManual) {
    const start = locked.shift_start.getTime();
    const end = locked.shift_end.getTime();
    const bucket = intervalsByOfficer.get(locked.user_id);
    if (bucket) {
      bucket.push({ start, end });
      totalCountByOfficer.set(
        locked.user_id,
        (totalCountByOfficer.get(locked.user_id) ?? 0) + 1
      );
    }
  }

  const slotsPerDay = Math.floor(24 / shiftHours);
  const windowStartMs = parseIstDayStartUtc(input.start_date_iso).getTime();
  const created_assignments: PlannedAssignment[] = [];

  for (let day = 0; day < 7; day += 1) {
    for (let slotIndex = 0; slotIndex < slotsPerDay; slotIndex += 1) {
      const startMs = windowStartMs + day * DAY_MS + slotIndex * shiftHours * HOUR_MS;
      const endMs = startMs + shiftHours * HOUR_MS;

      for (const post of checkposts) {
        // Skip any (checkpost_id, shift_start) slot already covered by an active locked/existing shift
        const covered = existingManual.some(
          (m) =>
            m.checkpost_id === post.checkpost_id &&
            m.shift_start.getTime() === startMs
        );
        if (covered) continue;

        const eligible = officers.filter((officer) => {
          const occupied = intervalsByOfficer.get(officer.user_id) ?? [];
          return !occupied.some((w) => hasConflict(startMs, endMs, w.start, w.end));
        });

        if (eligible.length === 0) continue;

        const primaryEligible = eligible.filter(
          (officer) => primaryPostByOfficer.get(officer.user_id) === post.checkpost_id
        );
        const pool = primaryEligible.length > 0 ? primaryEligible : eligible;

        pool.sort((a, b) => {
          const diff =
            (totalCountByOfficer.get(a.user_id) ?? 0) -
            (totalCountByOfficer.get(b.user_id) ?? 0);
          return diff !== 0 ? diff : a.user_id.localeCompare(b.user_id);
        });

        const chosen = pool[0];
        created_assignments.push({
          user_id: chosen.user_id,
          checkpost_id: post.checkpost_id,
          shift_start: new Date(startMs),
          shift_end: new Date(endMs),
          is_incharge: false,
          is_manual: false,
          is_active: true,
        });

        const occupied = intervalsByOfficer.get(chosen.user_id) ?? [];
        occupied.push({ start: startMs, end: endMs });
        intervalsByOfficer.set(chosen.user_id, occupied);

        totalCountByOfficer.set(
          chosen.user_id,
          (totalCountByOfficer.get(chosen.user_id) ?? 0) + 1
        );
        createdCountByOfficer.set(
          chosen.user_id,
          (createdCountByOfficer.get(chosen.user_id) ?? 0) + 1
        );
      }
    }
  }

  const activeCounts = Array.from(createdCountByOfficer.values()).filter((c) => c > 0);
  const fairness_summary: AutoScheduleFairness = {
    min_shifts: activeCounts.length > 0 ? Math.min(...activeCounts) : 0,
    max_shifts: activeCounts.length > 0 ? Math.max(...activeCounts) : 0,
    total_slots: created_assignments.length,
    officers_scheduled: activeCounts.length,
  };

  return { created_assignments, fairness_summary };
}

export function repairAfterManualOverride(
  input: RepairAfterManualOverrideInput
): RepairAfterManualOverrideOutput {
  const { target_assignment, new_user_id, all_active_assignments } = input;
  const officers = [...input.officers].sort((a, b) => a.user_id.localeCompare(b.user_id));

  // Build mutable working schedule without altering caller inputs
  const working = all_active_assignments.map((a) =>
    a.assignment_id === target_assignment.assignment_id
      ? { ...a, user_id: new_user_id, is_manual: true }
      : { ...a }
  );

  const targetStart = target_assignment.shift_start.getTime();
  const targetEnd = target_assignment.shift_end.getTime();
  const weekWindowStart = targetStart - WEEK_MS;
  const weekWindowEnd = targetStart + WEEK_MS;

  const updated_assignments: RepairUpdate[] = [
    {
      assignment_id: target_assignment.assignment_id,
      user_id: new_user_id,
      is_manual: true,
    },
  ];

  const warnings: string[] = [];

  // Note locked manual conflict without overwriting manual shifts
  const manualConflicts = working.filter(
    (a) =>
      a.assignment_id !== target_assignment.assignment_id &&
      a.user_id === new_user_id &&
      a.is_manual &&
      hasConflict(a.shift_start.getTime(), a.shift_end.getTime(), targetStart, targetEnd)
  );
  if (manualConflicts.length > 0) {
    warnings.push(
      `Assigned officer has ${manualConflicts.length} locked manual shift(s) overlapping or touching this slot.`
    );
  }

  // Scan ONLY new_user_id's other non-manual shifts for overlaps or back-to-back conflicts
  const conflictingAuto = working.filter(
    (a) =>
      a.assignment_id !== target_assignment.assignment_id &&
      a.user_id === new_user_id &&
      !a.is_manual &&
      hasConflict(a.shift_start.getTime(), a.shift_end.getTime(), targetStart, targetEnd)
  );

  let repaired_count = 0;

  for (const conflict of conflictingAuto) {
    const cStart = conflict.shift_start.getTime();
    const cEnd = conflict.shift_end.getTime();

    const eligible = officers.filter((officer) => {
      if (officer.user_id === new_user_id) return false;
      return !working.some(
        (other) =>
          other.assignment_id !== conflict.assignment_id &&
          other.user_id === officer.user_id &&
          hasConflict(cStart, cEnd, other.shift_start.getTime(), other.shift_end.getTime())
      );
    });

    if (eligible.length === 0) {
      warnings.push(
        `No conflict-free replacement available for shift starting ${conflict.shift_start.toISOString()}.`
      );
      continue;
    }

    const weeklyCount = (userId: string) =>
      working.filter((a) => {
        if (a.user_id !== userId) return false;
        const s = a.shift_start.getTime();
        return s >= weekWindowStart && s < weekWindowEnd;
      }).length;

    eligible.sort((a, b) => {
      const diff = weeklyCount(a.user_id) - weeklyCount(b.user_id);
      return diff !== 0 ? diff : a.user_id.localeCompare(b.user_id);
    });

    const replacement = eligible[0];
    conflict.user_id = replacement.user_id;
    updated_assignments.push({
      assignment_id: conflict.assignment_id,
      user_id: replacement.user_id,
      is_manual: false,
    });
    repaired_count += 1;
  }

  const untouched_count = Math.max(0, all_active_assignments.length - 1 - repaired_count);

  return {
    updated_assignments,
    repaired_count,
    untouched_count,
    ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {}),
  };
}
