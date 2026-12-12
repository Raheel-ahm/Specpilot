import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import Icon from '../../components/icons';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import {
  markAllClientNotificationsRead,
  markClientNotificationRead,
} from '../../services/clientApi';

const CATEGORY_META = {
  invitation: { label: 'Invitation', icon: 'mail' },
  requirements: { label: 'Requirements', icon: 'file' },
  consultation: { label: 'Consultation', icon: 'chat' },
  files: { label: 'Files', icon: 'upload' },
  project: { label: 'Project', icon: 'briefcase' },
};

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ClientNotificationsPage() {
  const { isDevPreview, notifications, setNotifications } = useOutletContext();
  const notify = useNotification();
  const [filter, setFilter] = useState('all');

  const unreadCount = notifications.filter((n) => !n.read).length;

  const visible = notifications.filter((n) => {
    if (filter === 'all') return true;
    if (filter === 'unread') return !n.read;
    return n.category === filter;
  });

  const markAsRead = async (id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    if (!isDevPreview) {
      try {
        await markClientNotificationRead(id);
      } catch (err) {
        notify.error('Update Failed', normalizeApiError(err).message);
      }
    }
  };

  const markAllRead = async () => {
    if (unreadCount === 0) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    if (!isDevPreview) {
      try {
        await markAllClientNotificationsRead();
      } catch (err) {
        notify.error('Update Failed', normalizeApiError(err).message);
        return;
      }
    }
    notify.success('Notifications Updated', 'All notifications have been marked as read.');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-[#172B4D]">Notifications</h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Project invitations, shared requirement updates, consultation status, and file activity.
          </p>
        </div>
        <button
          type="button"
          disabled={unreadCount === 0}
          onClick={markAllRead}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-[#1E4F91] transition-colors hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Icon name="check" className="h-3.5 w-3.5" />
          <span>Mark all as read</span>
        </button>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {[
          ['all', `All (${notifications.length})`],
          ['unread', `Unread (${unreadCount})`],
          ['invitation', 'Invitations'],
          ['requirements', 'Requirements'],
          ['consultation', 'Consultation'],
          ['files', 'Files'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              filter === key
                ? 'border-[#1E4F91] bg-[#1E4F91] text-white'
                : 'border-slate-200 bg-white text-[#64748B] hover:border-slate-300 hover:text-[#172B4D]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Notification List */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {visible.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#F4F6F9] text-[#64748B]">
              <Icon name="bell" className="h-5 w-5" />
            </span>
            <p className="text-sm font-semibold text-[#172B4D]">No notifications here</p>
            <p className="mt-1 text-xs text-[#64748B]">You are all caught up for this category.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visible.map((item) => {
              const meta = CATEGORY_META[item.category] || { label: 'Update', icon: 'bell' };
              return (
                <li
                  key={item.id}
                  className={`flex flex-wrap items-start justify-between gap-3 px-5 py-4 transition-colors ${
                    item.read ? 'bg-white' : 'bg-blue-50/35'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F4F6F9] text-[#1E4F91] ring-1 ring-slate-200/80">
                      <Icon name={meta.icon} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-[#172B4D]">{item.title}</p>
                        {!item.read && (
                          <span className="h-2 w-2 rounded-full bg-[#1E4F91]" aria-label="Unread" />
                        )}
                        <span className="rounded bg-[#F4F6F9] px-1.5 py-0.5 text-[10px] font-semibold text-[#64748B]">
                          {meta.label}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#64748B]">{item.message}</p>
                      <p className="mt-1 text-[11px] text-slate-400">{formatDate(item.timestamp)}</p>
                    </div>
                  </div>

                  {!item.read && (
                    <button
                      type="button"
                      onClick={() => markAsRead(item.id)}
                      className="rounded-md px-2.5 py-1 text-xs font-semibold text-[#1E4F91] hover:bg-blue-50"
                    >
                      Mark read
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
