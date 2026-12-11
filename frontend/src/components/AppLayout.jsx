import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Icon from './icons';

export default function AppLayout() {
  const { user, logout } = useAuth();
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
        <div className="flex h-14 items-center justify-between px-5">
          <Link to="/projects" className="flex items-center gap-2 text-slate-900">
            <span className="rounded-md bg-slate-900 p-1.5 text-white">
              <Icon name="logo" className="h-4 w-4" />
            </span>
            <span className="font-semibold tracking-tight">SpecPilot</span>
          </Link>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium leading-tight text-slate-900">{user.name}</p>
              <p className="text-xs leading-tight text-slate-500">{user.role}</p>
            </div>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
              {user.name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
            </div>
            <button
              onClick={logout}
              title="Sign out"
              className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <Icon name="logout" />
            </button>
          </div>
        </div>
      </header>
      <Outlet />
    </div>
  );
}
