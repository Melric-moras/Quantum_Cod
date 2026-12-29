import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { ApiError } from './api';
import { useAuth } from './auth';

export function Login() {
  const { login, authNotice, clearAuthNotice } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [badgeNo, setBadgeNo] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    clearAuthNotice();
    setSubmitting(true);
    try {
      const user = await login(fullName.trim(), badgeNo.trim(), password);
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
      <Card className="w-full max-w-sm p-6">
        <div className="border-b border-slate-100 pb-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Shivamogga District
          </p>
          <h1 className="mt-1 text-xl font-bold text-slate-900">KAVACH-SMG</h1>
          <p className="mt-0.5 text-sm text-slate-600">Election Check Post GIS Monitoring</p>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {(error || authNotice) && (
            <div
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              role="alert"
            >
              {error ?? authNotice}
            </div>
          )}

          <label className="block">
            <span className="text-sm font-medium text-slate-700">Full Name</span>
            <Input
              type="text"
              required
              autoComplete="name"
              placeholder="e.g. Test SP"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-700">Badge No. (or Admin ID)</span>
            <Input
              type="text"
              required
              autoComplete="username"
              placeholder="e.g. SMG-204 or admin_sp"
              value={badgeNo}
              onChange={(e) => setBadgeNo(e.target.value)}
              className="mt-1 font-mono"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-700">Password</span>
            <Input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1"
            />
          </label>

          <Button type="submit" disabled={submitting} className="w-full">
            {submitting ? 'Signing in...' : 'Sign in'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
