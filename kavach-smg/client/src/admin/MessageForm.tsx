import type { CheckpostView } from '@shared/types';
import { CheckCircle2, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { ApiError, api } from '../shared/api';

export interface MessageFormProps {
  posts: CheckpostView[];
  onSent: () => void;
}

export function MessageForm({ posts, onSent }: MessageFormProps) {
  const [messageText, setMessageText] = useState('');
  const [selectedPosts, setSelectedPosts] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function togglePost(id: string) {
    setSelectedPosts((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!messageText.trim()) {
      setError('Message text is required.');
      return;
    }
    if (selectedPosts.length === 0) {
      setError('Select at least one target checkpost.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/api/alerts', {
        kind: 'message',
        message_text: messageText.trim(),
        target_posts: selectedPosts,
      });
      setMessageText('');
      setSelectedPosts([]);
      setSuccess('Operational message sent (delivered via 30s polling).');
      onSent();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send message');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="p-5">
      <div className="border-b border-dashed border-[#DCE5E9] pb-3">
        <h2 className="text-base font-semibold text-[#162B3A]">Send Operational Message</h2>
        <p className="text-xs text-[#5B7080]">
          Direct advisory broadcast to target checkposts (no real-time toast; polled every 30s).
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        {error && (
          <div
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            role="alert"
          >
            {error}
          </div>
        )}
        {success && (
          <div
            className="flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
            role="status"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {success}
          </div>
        )}

        <label className="block">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-semibold text-slate-700">Message text *</span>
            <span className="text-[11px] tabular-nums text-slate-500">
              {messageText.trim().length}/1000
            </span>
          </div>
          <textarea
            required
            rows={3}
            maxLength={1000}
            placeholder="e.g. Intensify checking of goods vehicles entering NH-69 until 20:00 IST."
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            className="mt-1.5 w-full rounded-2xl border border-transparent bg-[#EEF3F5] px-4 py-2.5 text-sm text-[#162B3A] placeholder:text-[#7C909E] focus:border-[#C99A2E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C99A2E]/30"
          />
        </label>

        <fieldset>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <legend className="text-xs font-semibold text-slate-700">
              Target checkposts ({selectedPosts.length}) *
            </legend>
            <div className="flex gap-2 text-[11px]">
              <button
                type="button"
                onClick={() =>
                  setSelectedPosts(
                    posts.filter((p) => p.status === 'active').map((p) => p.checkpost_id)
                  )
                }
                className="font-semibold text-slate-700 hover:underline"
              >
                Active only
              </button>
              <button
                type="button"
                onClick={() => setSelectedPosts(posts.map((p) => p.checkpost_id))}
                className="font-semibold text-slate-700 hover:underline"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={() => setSelectedPosts([])}
                className="font-semibold text-slate-500 hover:underline"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="mt-2 grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto rounded-2xl bg-[#F4F8F9] p-2.5 sm:grid-cols-2">
            {posts.map((p) => (
              <label
                key={p.checkpost_id}
                className="flex cursor-pointer items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs text-[#162B3A] shadow-xs"
              >
                <input
                  type="checkbox"
                  checked={selectedPosts.includes(p.checkpost_id)}
                  onChange={() => togglePost(p.checkpost_id)}
                  className="rounded border-slate-300"
                />
                <span className="truncate font-medium">{p.checkpost_name}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <Button
          type="submit"
          disabled={submitting || !messageText.trim() || selectedPosts.length === 0}
          className="w-full text-xs"
        >
          <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          {submitting ? 'Sending...' : 'Send Operational Message'}
        </Button>
      </form>
    </Card>
  );
}

export default MessageForm;
