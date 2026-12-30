import type { ApprovalStatus, CaseStatus, Reason, Result } from '@shared/types';
import { AlertTriangle, RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { ApiError, api } from '../shared/api';
import { formatIST } from '../shared/formatIST';
import CaseDrawer, { type CaseRow } from './CaseDrawer';
import type { StaffUser } from './PostDrawer';

const APPROVAL_META: Record<ApprovalStatus, { label: string; className: string }> = {
  pending: { label: 'Pending', className: 'bg-[#FDF1D6] text-[#9A6300]' },
  approved: { label: 'Approved', className: 'bg-[#E2F5EA] text-[#146C43]' },
  rejected: { label: 'Rejected', className: 'bg-[#FCE6E6] text-[#A12323]' },
};

const STATUS_META: Record<CaseStatus, string> = {
  reported: 'bg-[#EEF3F5] text-[#5B7080]',
  acknowledged: 'bg-[#E4EFF7] text-[#163244]',
  investigating: 'bg-[#FDF1D6] text-[#9A6300]',
  closed: 'bg-[#E2F5EA] text-[#146C43]',
};

export function CasesPage() {
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [officers, setOfficers] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCaseNo, setSelectedCaseNo] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CaseStatus>('all');
  const [approvalFilter, setApprovalFilter] = useState<'all' | ApprovalStatus>('all');
  const [reasonFilter, setReasonFilter] = useState<'all' | Reason>('all');
  const [resultFilter, setResultFilter] = useState<'all' | Result>('all');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [caseList, userList] = await Promise.all([
        api.get<CaseRow[]>('/api/cases'),
        api.get<StaffUser[]>('/api/users').catch(() => [] as StaffUser[]),
      ]);
      setCases(caseList);
      setOfficers(userList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load cases');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cases.filter((c) => {
      if (statusFilter !== 'all' && c.case_status !== statusFilter) return false;
      if (approvalFilter !== 'all' && c.approval_status !== approvalFilter) return false;
      if (reasonFilter !== 'all' && c.reason !== reasonFilter) return false;
      if (resultFilter !== 'all' && c.inspection.result !== resultFilter) return false;
      if (q) {
        const hay = `${c.case_no} ${c.vehicle_no} ${c.checkpost_name} ${c.inspection.officer_name} ${c.reason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cases, search, statusFilter, approvalFilter, reasonFilter, resultFilter]);

  const selectedCase = useMemo(
    () => cases.find((c) => c.case_no === selectedCaseNo) ?? null,
    [cases, selectedCaseNo]
  );

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#162B3A]">
            Emergency &amp; Seizure Cases
          </h1>
          <p className="mt-0.5 text-sm text-[#5B7080]">
            Review evidence, approve or reject emergency/seized cases, assign officers, and append
            notes.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void loadData()} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-[#7C909E]"
              aria-hidden="true"
            />
            <Input
              placeholder="Search vehicle, post, case #"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 text-xs"
            />
          </div>

          <select
            value={approvalFilter}
            onChange={(e) => setApprovalFilter(e.target.value as 'all' | ApprovalStatus)}
            className="rounded-full border border-transparent bg-[#EEF3F5] px-4 py-2 text-xs text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none"
            aria-label="Filter by approval status"
          >
            <option value="all">All approvals</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | CaseStatus)}
            className="rounded-full border border-transparent bg-[#EEF3F5] px-4 py-2 text-xs text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none"
            aria-label="Filter by case status"
          >
            <option value="all">All case statuses</option>
            <option value="reported">Reported</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="investigating">Investigating</option>
            <option value="closed">Closed</option>
          </select>

          <select
            value={reasonFilter}
            onChange={(e) => setReasonFilter(e.target.value as 'all' | Reason)}
            className="rounded-full border border-transparent bg-[#EEF3F5] px-4 py-2 text-xs text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none"
            aria-label="Filter by reason"
          >
            <option value="all">All reasons</option>
            <option value="cash">Cash</option>
            <option value="goods">Goods</option>
            <option value="liquor">Liquor</option>
            <option value="document">Document</option>
            <option value="suspicious_activity">Suspicious activity</option>
            <option value="other">Other</option>
          </select>

          <select
            value={resultFilter}
            onChange={(e) => setResultFilter(e.target.value as 'all' | Result)}
            className="rounded-full border border-transparent bg-[#EEF3F5] px-4 py-2 text-xs text-[#162B3A] focus:border-[#C99A2E] focus:bg-white focus:outline-none"
            aria-label="Filter by result"
          >
            <option value="all">Emergency &amp; Seized</option>
            <option value="emergency">Emergency only</option>
            <option value="seized">Seized only</option>
            <option value="hold">Hold (legacy)</option>
          </select>
        </div>
      </Card>

      {loading ? (
        <Card className="p-10 text-center text-sm text-[#5B7080]">Loading cases...</Card>
      ) : error ? (
        <Card className="space-y-3 bg-[#FCE6E6] p-6 text-center shadow-none">
          <p className="text-sm font-medium text-[#A12323]">{error}</p>
          <Button variant="secondary" onClick={() => void loadData()}>
            Retry
          </Button>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center text-sm text-[#5B7080]">
          {cases.length === 0 ? 'No cases recorded yet.' : 'No cases match the current filters.'}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="sticky top-0 bg-[#F4F8F9] text-[11px] font-semibold uppercase tracking-wide text-[#5B7080]">
                <tr>
                  <th className="px-4 py-3">Case #</th>
                  <th className="px-4 py-3">Vehicle / Result</th>
                  <th className="px-4 py-3">Checkpost</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Case Status</th>
                  <th className="px-4 py-3">Approval</th>
                  <th className="px-4 py-3">Assigned</th>
                  <th className="px-4 py-3">Inspected (IST)</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF3F5] bg-white">
                {filtered.map((c) => {
                  const approval = APPROVAL_META[c.approval_status];
                  return (
                    <tr
                      key={c.case_no}
                      className="cursor-pointer transition-colors hover:bg-[#F4F8F9]/60"
                      onClick={() => setSelectedCaseNo(c.case_no)}
                    >
                      <td className="px-4 py-3.5 font-bold tabular-nums text-[#162B3A]">
                        #{c.case_no}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-semibold text-[#162B3A]">
                            {c.vehicle_no}
                          </span>
                          {c.inspection.gps_missing_flag === true && (
                            <span
                              title="Evidence photo missing GPS metadata"
                              className="inline-flex items-center gap-0.5 rounded-full bg-[#FCE6E6] px-2 py-0.5 text-[10px] font-semibold text-[#A12323]"
                            >
                              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                              No GPS
                            </span>
                          )}
                        </div>
                        <span
                          className={`mt-1 inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                            c.inspection.result === 'seized'
                              ? 'bg-[#FCE6E6] text-[#A12323]'
                              : c.inspection.result === 'emergency' || c.inspection.result === 'hold'
                                ? 'bg-[#FDF1D6] text-[#9A6300]'
                                : 'bg-[#E2F5EA] text-[#146C43]'
                          }`}
                        >
                          {c.inspection.result}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-[#162B3A]">{c.checkpost_name}</td>
                      <td className="px-4 py-3.5 capitalize text-[#5B7080]">
                        {c.reason.replace('_', ' ')}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${STATUS_META[c.case_status]}`}
                        >
                          {c.case_status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${approval.className}`}
                        >
                          {approval.label}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-[#5B7080]">
                        {c.assigned_to_name ?? 'Unassigned'}
                      </td>
                      <td className="px-4 py-3.5 tabular-nums text-[#7C909E]">
                        {formatIST(c.inspection.inspected_at)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Button
                          variant="secondary"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedCaseNo(c.case_no);
                          }}
                          className="bg-[#EEF3F5] px-3 py-1 text-xs shadow-none hover:bg-[#DCE5E9]"
                        >
                          Review
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <CaseDrawer
        caseRow={selectedCase}
        officers={officers}
        onClose={() => setSelectedCaseNo(null)}
        onUpdated={(updated) =>
          setCases((prev) => prev.map((c) => (c.case_no === updated.case_no ? updated : c)))
        }
      />
    </div>
  );
}

export default CasesPage;
