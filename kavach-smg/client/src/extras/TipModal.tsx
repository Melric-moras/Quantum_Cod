// Stub for Stage 0 — Member 4 implements full TipModal in Stage 2
export function TipModal({ checkpost_id, onClose }: { checkpost_id?: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-lg bg-white p-4 shadow">
        <h2 className="text-lg font-semibold">Report Privately</h2>
        <p className="mt-2 text-sm text-slate-600">
          Tip submission stub{checkpost_id ? ` (Checkpost: ${checkpost_id})` : ''}.
        </p>
        <button
          type="button"
          onClick={onClose}
          className="mt-4 rounded bg-slate-900 px-3 py-1.5 text-sm text-white"
        >
          Close
        </button>
      </div>
    </div>
  );
}

export default TipModal;
