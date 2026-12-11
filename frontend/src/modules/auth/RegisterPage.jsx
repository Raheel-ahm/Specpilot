import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Button, Input, cx } from '../../components/ui';
import Icon from '../../components/icons';
import AuthShell from './AuthShell';

const ROLES = [
  { value: 'Engineer', icon: 'cpu', text: 'Creates projects and manages requirements' },
  { value: 'Client', icon: 'user', text: 'Joins by invite and reviews requirements' },
];

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '', role: 'Engineer' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (form.password.length < 8) return setError('Password must be at least 8 characters');
    if (form.password !== form.confirm) return setError('Passwords do not match');
    setError('');
    setLoading(true);
    try {
      await register(form);
      navigate('/projects');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Create account"
      subtitle="Choose your role to get started."
      footer={
        <>
          Already registered? <Link to="/login" className="font-medium text-slate-900 hover:underline">Sign in</Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {ROLES.map((r) => (
            <button
              type="button"
              key={r.value}
              onClick={() => setForm({ ...form, role: r.value })}
              className={cx(
                'rounded-md border p-3 text-left transition',
                form.role === r.value ? 'border-slate-900 ring-1 ring-slate-900' : 'border-slate-200 hover:border-slate-300'
              )}
            >
              <Icon name={r.icon} className="h-4 w-4 text-slate-700" />
              <p className="mt-2 text-sm font-medium text-slate-900">{r.value}</p>
              <p className="mt-0.5 text-xs leading-snug text-slate-500">{r.text}</p>
            </button>
          ))}
        </div>
        <Input label="Full name" required value={form.name} onChange={set('name')} placeholder="Raheel Ahmad" />
        <Input label="Email" type="email" required value={form.email} onChange={set('email')} placeholder="you@example.com" />
        <Input label="Password" type="password" required value={form.password} onChange={set('password')} placeholder="At least 8 characters" />
        <Input label="Confirm password" type="password" required value={form.confirm} onChange={set('confirm')} />
        {error && (
          <p className="flex items-center gap-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            <Icon name="alert" /> {error}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? 'Creating account...' : 'Create account'}
        </Button>
      </form>
    </AuthShell>
  );
}
