import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import * as store from '../../services/store';
import { Badge, Button, Card, EmptyState, Input, Modal, PageHeader, Textarea } from '../../components/ui';
import Icon from '../../components/icons';

export default function ProjectsPage() {
  const { user } = useAuth();
  const [projects, setProjects] = useState(null);
  const [creating, setCreating] = useState(false);
  const [inviteFor, setInviteFor] = useState(null);
  const isEngineer = user.role === 'Engineer';

  const refresh = () => store.listProjects(user).then(setProjects);
  useEffect(() => {
    refresh();
  }, []);

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <PageHeader
        title="Projects"
        description={isEngineer ? 'Create a project, then invite your client by email.' : 'Projects you have been invited to.'}
        actions={isEngineer && <Button icon="plus" onClick={() => setCreating(true)}>New project</Button>}
      />

      {projects === null ? (
        <p className="text-sm text-slate-500">Loading...</p>
      ) : projects.length === 0 ? (
        <Card>
          <EmptyState
            title="No projects yet"
            description={isEngineer ? 'Start by creating your first project.' : 'Ask your engineer to invite you.'}
            action={isEngineer && <Button icon="plus" onClick={() => setCreating(true)}>New project</Button>}
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {projects.map((p) => (
            <Card key={p.id} className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-xs text-slate-400">{p.id}</p>
                  <h3 className="mt-1 truncate font-medium text-slate-900">{p.name}</h3>
                </div>
                <Badge tone={p.ownerId === user.id ? 'blue' : 'violet'}>{p.ownerId === user.id ? 'Owner' : 'Client'}</Badge>
              </div>
              <p className="mt-2 line-clamp-2 text-sm text-slate-500">{p.description || 'No description'}</p>
              <div className="mt-4 flex items-center gap-1.5 text-xs text-slate-500">
                <Icon name="user" className="h-3.5 w-3.5" />
                {p.clients.length ? p.clients.join(', ') : 'No client invited'}
              </div>
              <div className="mt-5 flex items-center gap-2 border-t border-slate-100 pt-4">
                <Link to={`/projects/${p.id}`} className="flex-1">
                  <Button variant="primary" size="sm" className="w-full">
                    Open <Icon name="arrowRight" className="h-3.5 w-3.5" />
                  </Button>
                </Link>
                {p.ownerId === user.id && (
                  <Button variant="secondary" size="sm" icon="mail" onClick={() => setInviteFor(p)}>
                    Invite client
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <CreateProjectModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={() => {
          setCreating(false);
          refresh();
        }}
      />
      <InviteModal
        project={inviteFor}
        onClose={() => setInviteFor(null)}
        onInvited={() => {
          setInviteFor(null);
          refresh();
        }}
      />
    </div>
  );
}

function CreateProjectModal({ open, onClose, onCreated }) {
  const { user } = useAuth();
  const [form, setForm] = useState({ name: '', description: '' });
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    await store.createProject(user, form);
    setLoading(false);
    setForm({ name: '', description: '' });
    onCreated();
  };

  return (
    <Modal open={open} title="New project" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Project name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Textarea
          label="Short description"
          rows={3}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />
        <p className="text-xs text-slate-500">A unique project ID is generated automatically.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={loading}>{loading ? 'Creating...' : 'Create project'}</Button>
        </div>
      </form>
    </Modal>
  );
}

function InviteModal({ project, onClose, onInvited }) {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    await store.inviteClient(project.id, email);
    setLoading(false);
    setEmail('');
    onInvited();
  };

  return (
    <Modal open={!!project} title={`Invite client to ${project?.name || ''}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Client email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="client@company.com" />
        <p className="text-xs text-slate-500">The client receives an email with a link to join project {project?.id}.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" icon="send" disabled={loading}>{loading ? 'Sending...' : 'Send invite'}</Button>
        </div>
      </form>
    </Modal>
  );
}
