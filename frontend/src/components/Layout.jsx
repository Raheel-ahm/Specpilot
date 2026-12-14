import { NavLink, Outlet } from 'react-router-dom';

const links = [
  ['/auth', '7.1 Authentication'],
  ['/consultation', '7.2 AI Consultation'],
  ['/acquisition', '7.3 Requirement Acquisition'],
  ['/nlp', '7.4 NLP Engine'],
  ['/validation', '7.5 Validation & Classification'],
  ['/review', '7.6 Review'],
  ['/srs', '7.7 SRS & RTM'],
  ['/uml', '7.8 UML Studio'],
  ['/stories', '7.9 Agile Stories'],
  ['/testcases', '7.10 Test Cases'],
  ['/versions', '7.11 Version Control'],
];

export default function Layout() {
  return (
    <div className="flex min-h-screen">
      <aside className="workspace-nav w-64 bg-stone-900 text-white p-4 space-y-1">
        <h1 className="text-xl font-bold mb-4">SpecPilot</h1>
        {links.map(([to, label]) => (
          <NavLink key={to} to={to} className={({ isActive }) => 'block px-2 py-1 rounded ' + (isActive ? 'nav-selected' : 'hover:bg-slate-800')}>{label}</NavLink>
        ))}
      </aside>
      <main className="flex-1 p-6"><Outlet /></main>
    </div>
  );
}
