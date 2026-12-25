import SharedRequirementDialog from './SharedRequirementDialog';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import Icon from '../../components/icons';
import { useNotification } from '../../components/NotificationProvider';
import { normalizeApiError } from '../../api/client';
import {
  fetchClientSharedRequirements,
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
  const { isDevPreview, notifications, setNotifications, requirements } = useOutletContext();
  const notify = useNotification();
  const [filter, setFilter] = useState('all');

  const [selected, setSelected] = useState(null);
  const [opening, setOpening] = useState(null);

  async function openRequirement(item) {
    setOpening(item.id);
    try {
      const { requirements } = await fetchClientSharedRequirements(item.projectId);
      const req = requirements.find(r => r.id === item.requirementId);
      if (!req) {
        notify.error('Requirement unavailable', 'This requirement is no longer shared.');
        return;
      }
      setSelected(req);
      if (!item.read) markAsRead(item.id);
    } catch (err) {
      notify.error('Could not open requirement', normalizeApiError(err).message);
    } finally {
      setOpening(null);
    }
  }

  const unreadCount = notifications.filter((n) => !n.read).length;

  const visible = notifications.filter((n) => {
    if (filter === 'all') return true;
    if (filter === 'unread') return !n.read;
    return n.category === filter;
  });

  const [marking, setMarking] = useState(null);

  async function markAsRead(id = null) {
    if (marking || !unreadCount) return;
    const all = id === null;
    setMarking(all ? 'all' : id);
    try {
      if (!isDevPreview) {
        if (all) await markAllClientNotificationsRead();
        else await markClientNotificationRead(id);
      }
      setNotifications(prev => prev.map(n =>
        (all || n.id === id) && !n.read ? { ...n, read: true } : n
      ));
      if (all) notify.success('Notifications Updated', 'All notifications have been marked as read.');
    } catch (err) {
      notify.error('Update Failed', normalizeApiError(err).message);
    } finally {
      setMarking(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-5 py-4 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-brand-text">Notifications</h2>
          <p className="mt-0.5 text-xs text-brand-muted">
            Project invitations, shared requirement updates, consultation status, and file activity.
          </p>
        </div>
        <button
          type="button"
          disabled={unreadCount === 0 || !!marking}
          onClick={() => markAsRead()}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-semibold text-brand-primary transition-colors hover:bg-berry-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Icon name="check" className="h-3.5 w-3.5" />
          <span>{marking === 'all' ? 'Saving...' : 'Mark all as read'}</span>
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
                ? 'border-brand-primary bg-brand-primary text-white'
                : 'border-stone-200 bg-white text-brand-muted hover:border-stone-300 hover:text-brand-text'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Notification List */}
      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm">
        {visible.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-brand-bg text-brand-muted">
              <Icon name="bell" className="h-5 w-5" />
            </span>
            <p className="text-sm font-semibold text-brand-text">No notifications here</p>
            <p className="mt-1 text-xs text-brand-muted">You are all caught up for this category.</p>
          </div>
        ) : (
          <ul className="divide-y divide-stone-100">
            {visible.map((item) => {
              const linked = item.category === 'requirements' && item.requirementId && item.projectId && !isDevPreview;
              const current = linked && requirements.find(r => r.id === item.requirementId && r.projectId === item.projectId);
              const clarify = current?.questions?.length && !current.reply;
              const meta = CATEGORY_META[item.category] || { label: 'Update', icon: 'bell' };
              return (
                <li
                  onClick={linked ? () => !opening && openRequirement(item) : undefined}
                  key={item.id}
                  className={`${linked ? "cursor-pointer hover:bg-stone-50" : ""} flex flex-wrap items-start justify-between gap-3 px-5 py-4 transition-colors ${
                    item.read ? 'bg-white' : 'bg-berry-50/35'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-bg text-brand-primary ring-1 ring-stone-200/80">
                      <Icon name={meta.icon} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-brand-text">{linked ? (
                          <button type="button" disabled={!!opening} className="text-left text-berry-800 hover:underline">
                            {clarify ? 'Ambiguous requirement · Clarification needed' : item.title} · {opening === item.id ? 'Opening…' : 'Open requirement'}
                          </button>
                        ) : item.title}</p>
                        {!item.read && (
                          <span className="h-2 w-2 rounded-full bg-brand-primary" aria-label="Unread" />
                        )}
                        <span className="rounded bg-brand-bg px-1.5 py-0.5 text-[10px] font-semibold text-brand-muted">
                          {meta.label}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-brand-muted">{clarify ? `${current.id} · ${current.questions[0]} Please send your clarification to the manager.` : item.message}</p>
                      <p className="mt-1 text-[11px] text-stone-400">{formatDate(item.timestamp)}</p>
                    </div>
                  </div>

                  {!item.read && (
                    <button
                      type="button"
                      disabled={!!marking} onClick={e => { e.stopPropagation(); markAsRead(item.id); }}
                      className="rounded-md px-2.5 py-1 text-xs font-semibold text-brand-primary hover:bg-berry-50"
                    >
                      {marking === item.id ? 'Saving...' : 'Mark read'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {selected && <SharedRequirementDialog req={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
