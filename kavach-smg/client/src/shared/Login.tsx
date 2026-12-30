import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { ApiError } from './api';
import { useAuth } from './auth';

export function Login() {
  const { login, authNotice, clearAuthNotice } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    clearAuthNotice();
    setSubmitting(true);
    try {
      const user = await login(email.trim().toLowerCase(), password);
      navigate(`/${user.role}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reach server');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6">
        <div className="border-b border-slate-200 pb-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Shivamogga District
          </p>
          <h1 className="mt-1 text-xl font-bold text-slate-900">CheckMitra</h1>
          <p className="mt-0.5 text-xs text-slate-600">Election Check Post GIS Monitoring</p>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {(error || authNotice) && (
            <div
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
              role="alert"
            >
              {error ?? authNotice}
            </div>
          )}

          <label className="block">
            <span className="text-xs font-semibold text-slate-700">Official Email</span>
            <Input
              type="email"
              required
              autoComplete="email"
              placeholder="e.g. sp.command@smgpolice.gov.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 font-mono text-xs"
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-slate-700">Password</span>
            <Input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 text-xs"
            />
          </label>

          <Button type="submit" disabled={submitting} className="w-full bg-slate-900 hover:bg-slate-800">
            {submitting ? 'Signing in...' : 'Sign in'}
          </Button>
        </form>
      </div>
    </div>
  );
}
