import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import Icon from '../../components/icons';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import { changeClientPassword } from '../../services/clientApi';
import {
  ConfirmPasswordStatus,
  evaluatePassword,
  PasswordInput,
  PasswordStrengthChecklist,
  PrimaryButton,
} from '../auth/PasswordFields';

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export default function ClientSettingsPage() {
  const { isDevPreview, clientUser, projects, handleLogout } = useOutletContext();
  const notify = useNotification();

  const [form, setForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);

  const pwStatus = evaluatePassword(form.newPassword);

  const validate = () => {
    const next = {};
    if (!form.currentPassword) next.currentPassword = 'Current password is required.';
    if (!form.newPassword) next.newPassword = 'New password is required.';
    else if (!pwStatus.maxBytes) next.newPassword = 'Password must not exceed 72 bytes.';
    else if (!pwStatus.isValid) next.newPassword = 'New password must satisfy all five requirements.';

    if (!form.confirmPassword) next.confirmPassword = 'Please confirm your new password.';
    else if (form.confirmPassword !== form.newPassword) next.confirmPassword = 'Passwords do not match.';

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    if (!validate()) return;

    if (isDevPreview) {
      setSaving(true);
      setTimeout(() => {
        setSaving(false);
        setForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
        setSubmitted(false);
        notify.info('Preview Mode', 'Password change API runs on authenticated Client accounts.');
      }, 350);
      return;
    }

    setSaving(true);
    try {
      await changeClientPassword({
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
        confirmPassword: form.confirmPassword,
      });
      setForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setSubmitted(false);
      notify.success('Password Updated', 'Your Client account password has been updated successfully.');
    } catch (err) {
      const normalized = normalizeApiError(err);
      notify.error('Password Update Failed', normalized.message);
      if (normalized.field) {
        setErrors((prev) => ({ ...prev, [normalized.field]: normalized.message }));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Client Profile Card */}
      <section className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm lg:col-span-5">
        <div className="mb-4 border-b border-stone-100 pb-3.5">
          <h2 className="text-sm font-bold text-brand-text">Client Profile</h2>
          <p className="mt-0.5 text-xs text-brand-muted">Your SpecPilot Client account details</p>
        </div>

        <dl className="divide-y divide-stone-100 text-sm">
          <div className="py-3">
            <dt className="text-xs font-medium text-brand-muted">Full Name</dt>
            <dd className="mt-0.5 font-semibold text-brand-text">{clientUser?.name}</dd>
          </div>
          <div className="py-3">
            <dt className="text-xs font-medium text-brand-muted">Email Address</dt>
            <dd className="mt-0.5 font-medium text-brand-text">{clientUser?.email}</dd>
          </div>
          <div className="py-3">
            <dt className="text-xs font-medium text-brand-muted">Portal Role</dt>
            <dd className="mt-0.5 font-medium text-brand-text">Client (Invitation-Only)</dd>
          </div>
          <div className="py-3">
            <dt className="text-xs font-medium text-brand-muted">Authorized Projects</dt>
            <dd className="mt-0.5 font-medium text-brand-text">{projects.length} assigned project(s)</dd>
          </div>
          <div className="py-3">
            <dt className="text-xs font-medium text-brand-muted">Account Activated</dt>
            <dd className="mt-0.5 font-medium text-brand-text">{formatDate(clientUser?.activatedAt)}</dd>
          </div>
        </dl>

        <div className="mt-5 border-t border-stone-100 pt-4">
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-4 text-xs font-semibold text-brand-text transition-colors hover:bg-brand-bg"
          >
            <Icon name="logout" className="h-3.5 w-3.5 text-brand-muted" />
            <span>Sign Out of Client Portal</span>
          </button>
        </div>
      </section>

      {/* Change Password Card */}
      <section className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm lg:col-span-7">
        <div className="mb-4 border-b border-stone-100 pb-3.5">
          <h2 className="text-sm font-bold text-brand-text">Change Password</h2>
          <p className="mt-0.5 text-xs text-brand-muted">
            Update your Client portal password using a strong combination of characters.
          </p>
        </div>

        <form onSubmit={handlePasswordChange} noValidate className="space-y-4">
          <PasswordInput
            id="client-current-pw"
            name="currentPassword"
            label="Current password"
            placeholder="Enter your current password"
            autoComplete="current-password"
            value={form.currentPassword}
            disabled={saving}
            error={errors.currentPassword}
            onChange={(e) => {
              setForm((f) => ({ ...f, currentPassword: e.target.value }));
              if (errors.currentPassword) setErrors((prev) => ({ ...prev, currentPassword: '' }));
            }}
          />

          <div>
            <PasswordInput
              id="client-new-pw"
              name="newPassword"
              label="New password"
              placeholder="Create a strong new password"
              autoComplete="new-password"
              value={form.newPassword}
              disabled={saving}
              error={errors.newPassword}
              onChange={(e) => {
                setForm((f) => ({ ...f, newPassword: e.target.value }));
                if (errors.newPassword) setErrors((prev) => ({ ...prev, newPassword: '' }));
              }}
            />
            <PasswordStrengthChecklist password={form.newPassword} showInvalid={submitted} />
          </div>

          <div>
            <PasswordInput
              id="client-confirm-pw"
              name="confirmPassword"
              label="Confirm new password"
              placeholder="Re-enter your new password"
              autoComplete="new-password"
              value={form.confirmPassword}
              disabled={saving}
              error={errors.confirmPassword}
              onChange={(e) => {
                setForm((f) => ({ ...f, confirmPassword: e.target.value }));
                if (errors.confirmPassword) setErrors((prev) => ({ ...prev, confirmPassword: '' }));
              }}
            />
            {!errors.confirmPassword && (
              <ConfirmPasswordStatus
                password={form.newPassword}
                confirmPassword={form.confirmPassword}
                submitted={submitted}
              />
            )}
          </div>

          <div className="pt-1 sm:max-w-[220px]">
            <PrimaryButton dashboard type="submit" loading={saving} loadingText="Updating password...">
              Update Password
            </PrimaryButton>
          </div>
        </form>
      </section>
    </div>
  );
}
