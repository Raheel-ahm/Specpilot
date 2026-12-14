import Icon from './icons';

export default function WorkspaceLoader({ label = 'Loading projects', compact = false, session = false }) {
  return (
    <div role="status" className={session ? 'auth-backdrop grid min-h-dvh place-items-center p-6' : 'space-y-4'}>
      <div className={session ? 'w-full max-w-xs text-center' : 'flex items-center gap-3 px-1 py-2'}>
        <span className={`auth-brand grid shrink-0 place-items-center rounded-xl text-white shadow-sm ${session ? 'mx-auto mb-4 h-14 w-14' : 'h-10 w-10'}`}>
          <Icon name="logo" className={session ? 'h-7 w-7' : 'h-5 w-5'} />
        </span>
        <div className="flex-1">
          <p className={session ? 'text-xl font-bold tracking-tight' : 'text-sm font-semibold'}>{session ? 'SpecPilot' : label}</p>
          {session && <p className="mt-1 text-sm text-brand-muted">{label}</p>}
          <div aria-hidden="true" className={`workspace-progress ${session ? 'mx-auto mt-5' : 'mt-2'}`} />
        </div>
      </div>
      {!session && (
        <div aria-hidden="true" className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white motion-safe:animate-pulse">
          {Array.from({length: compact ? 2 : 3}, (_, i) => (
            <div key={i} className="flex items-center gap-4 p-5">
              <div className="h-10 w-10 rounded-xl bg-berry-50" />
              <div className="flex-1 space-y-2">
                <div className="h-3 rounded bg-stone-200" style={{width: ['40%', '55%', '32%'][i]}} />
                <div className="h-2 w-3/4 rounded bg-stone-100" />
              </div>
              <div className="hidden h-7 w-20 rounded-lg bg-stone-100 sm:block" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
