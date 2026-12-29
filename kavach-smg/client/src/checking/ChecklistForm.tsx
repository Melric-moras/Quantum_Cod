import type { CheckpostView, Checklist } from '@shared/types';
import { ClipboardCheck, Clock } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';

type ChecklistKey = keyof Checklist;

const CHECKLIST_ITEMS: Array<{ key: ChecklistKey; label: string; help: string }> = [
  {
    key: 'officers_present',
    label: 'Officers present',
    help: 'Assigned field officers are physically present at the checkpost.',
  },
  {
    key: 'register_matches',
    label: 'Register matches',
    help: 'Physical register entries match logged digital inspections.',
  },
  {
    key: 'evidence_checked',
    label: 'Evidence checked',
    help: 'Photos and supporting evidence records were spot-checked.',
  },
  {
    key: 'seized_items_secured',
    label: 'Seized items secured',
    help: 'Any held or seized cash, liquor, or goods are properly sealed and stored.',
  },
  {
    key: 'device_working',
    label: 'Device working',
    help: 'Field phone/tablet, camera, GPS, and power/connectivity are functional.',
  },
];

export interface ChecklistFormProps {
  selectedPost?: CheckpostView | null;
  initialChecklist?: Checklist | null;
  initialRemarks?: string;
  onComplete?: (checklist: Checklist, remarks: string) => void;
}

export function ChecklistForm({
  selectedPost = null,
  initialChecklist = null,
  initialRemarks = '',
  onComplete,
}: ChecklistFormProps) {
  const navigate = useNavigate();
  const [answers, setAnswers] = useState<Partial<Record<ChecklistKey, boolean>>>(() =>
    initialChecklist ? { ...initialChecklist } : {}
  );
  const [remarks, setRemarks] = useState(initialRemarks);
  const [error, setError] = useState<string | null>(null);

  const completedCount = CHECKLIST_ITEMS.filter((item) => typeof answers[item.key] === 'boolean').length;
  const allAnswered = completedCount === CHECKLIST_ITEMS.length;

  function handleAnswer(key: ChecklistKey, value: boolean) {
    setError(null);
    setAnswers((prev) => ({ ...prev, [key]: value }));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!allAnswered) {
      setError('Please answer Yes or No for all 5 verification items before scanning the QR code.');
      return;
    }

    const checklist: Checklist = {
      officers_present: Boolean(answers.officers_present),
      register_matches: Boolean(answers.register_matches),
      evidence_checked: Boolean(answers.evidence_checked),
      seized_items_secured: Boolean(answers.seized_items_secured),
      device_working: Boolean(answers.device_working),
    };

    onComplete?.(checklist, remarks.trim());
    navigate('/checking/scan');
  }

  return (
    <div className="space-y-4 p-4">
      <div className="rounded-lg border border-sky-200 bg-sky-50 p-3.5 text-xs leading-relaxed text-sky-950">
        <div className="flex items-start gap-2">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
          <p>
            <strong>Step 1 of 2 — Complete checklist first.</strong> Once all 5 checks are filled,
            you will advance to the QR scanner so you can submit immediately within the 60-second QR
            window.
          </p>
        </div>
      </div>

      <Card className="p-4">
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-slate-800" aria-hidden="true" />
            <div>
              <h1 className="text-lg font-bold text-slate-900">Supervisory Visit Checklist</h1>
              <p className="text-xs text-slate-600">
                {selectedPost
                  ? `Checkpost: ${selectedPost.checkpost_name}`
                  : 'Will be linked to the checkpost whose QR you scan'}
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-800">
            {completedCount}/5
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {error && (
            <div
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              role="alert"
            >
              {error}
            </div>
          )}

          {CHECKLIST_ITEMS.map((item) => {
            const val = answers[item.key];
            return (
              <div
                key={item.key}
                className="rounded-lg border border-slate-200 bg-slate-50/60 p-3"
              >
                <p className="text-sm font-semibold text-slate-900">{item.label}</p>
                <p className="mt-0.5 text-xs text-slate-600">{item.help}</p>
                <div className="mt-2.5 grid grid-cols-2 gap-2" role="group" aria-label={item.label}>
                  <button
                    type="button"
                    aria-pressed={val === true}
                    onClick={() => handleAnswer(item.key, true)}
                    className={`min-h-[44px] rounded-md border text-sm font-semibold transition-colors ${
                      val === true
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-emerald-50'
                    }`}
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    aria-pressed={val === false}
                    onClick={() => handleAnswer(item.key, false)}
                    className={`min-h-[44px] rounded-md border text-sm font-semibold transition-colors ${
                      val === false
                        ? 'border-red-700 bg-red-700 text-white'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-red-50'
                    }`}
                  >
                    No
                  </button>
                </div>
              </div>
            );
          })}

          <label className="block pt-1">
            <span className="text-sm font-semibold text-slate-900">Visit remarks (optional)</span>
            <textarea
              rows={3}
              maxLength={1000}
              placeholder="Note any deficiencies, follow-up instructions, or observations..."
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
            />
          </label>

          <Button
            type="submit"
            disabled={!allAnswered}
            className="min-h-[48px] w-full text-sm font-semibold"
          >
            Continue to QR Scan (Step 2 of 2)
          </Button>
        </form>
      </Card>
    </div>
  );
}

export default ChecklistForm;
