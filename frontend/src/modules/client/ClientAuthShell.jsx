import Icon from '../../components/icons';

function ClientWorkspaceIllustration() {
  return (
    <svg
      viewBox="0 0 340 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="mx-auto w-full max-w-[290px]"
      aria-hidden="true"
    >
      {/* Left Client Document Card */}
      <rect
        x="24"
        y="46"
        width="102"
        height="112"
        rx="10"
        fill="#FFFFFF"
      />
      <rect x="38" y="64" width="44" height="7" rx="3.5" fill="#2563eb" />
      <rect x="38" y="81" width="72" height="5.5" rx="2.75" fill="#2563eb" />
      <rect x="38" y="95" width="62" height="5.5" rx="2.75" fill="#2563eb" />
      <rect x="38" y="109" width="68" height="5.5" rx="2.75" fill="#2563eb" />
      <rect x="38" y="128" width="46" height="16" rx="4" fill="#eff6ff" stroke="#2563eb" strokeWidth="1.2" />
      <text x="61" y="139" textAnchor="middle" fill="#2563eb" fontFamily="Inter, sans-serif" fontSize="8.5" fontWeight="700">
        SRS
      </text>

      {/* Connector Line */}
      <path d="M132 102H166" stroke="rgba(255,255,255,0.7)" strokeWidth="2" strokeLinecap="round" strokeDasharray="4 4" />
      <path d="M161 97L167 102L161 107" stroke="rgba(255,255,255,0.85)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

      {/* Right Client Portal Preview Card */}
      <rect
        x="174"
        y="34"
        width="142"
        height="134"
        rx="10"
        fill="#0f172a"
        stroke="rgba(255,255,255,0.75)"
        strokeWidth="2"
      />
      <line x1="175" y1="54" x2="315" y2="54" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" />
      <circle cx="188" cy="44" r="2.5" fill="rgba(255,255,255,0.85)" />
      <circle cx="197" cy="44" r="2.5" fill="rgba(255,255,255,0.55)" />
      <circle cx="206" cy="44" r="2.5" fill="rgba(255,255,255,0.35)" />

      {/* Shared requirement check rows */}
      <path d="M190 76L194 80L202 71" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="210" y="73" width="88" height="6" rx="3" fill="rgba(255,255,255,0.85)" />

      <path d="M190 100L194 104L202 95" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="210" y="97" width="74" height="6" rx="3" fill="rgba(255,255,255,0.65)" />

      <path d="M190 124L194 128L202 119" stroke="#2563eb" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="210" y="121" width="80" height="6" rx="3" fill="rgba(255,255,255,0.55)" />

      <rect x="190" y="143" width="110" height="12" rx="4" fill="rgba(255,255,255,0.12)" />
    </svg>
  );
}

export default function ClientAuthShell({ title, subtitle, badge = 'Client Portal', scrollableRight = false, children, footer }) {
  return (
    <div
      className={`auth-backdrop flex min-h-screen flex-col items-center justify-center bg-brand-bg px-4 py-6 sm:px-6 ${
        scrollableRight ? 'lg:h-screen lg:overflow-hidden lg:py-5' : 'sm:py-10'
      }`}
    >
      <div
        className={`auth-panel grid w-full max-w-[960px] overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-[0_12px_36px_rgba(36,35,32,0.08)] lg:grid-cols-12 ${
          scrollableRight ? 'lg:h-[min(648px,calc(100vh-40px))]' : ''
        }`}
      >
        {/* Left Enterprise Brand Panel (Stationary on desktop) */}
        <div
          className={`auth-brand relative flex flex-col justify-between overflow-hidden bg-brand-dark px-7 py-7 text-white lg:col-span-5 lg:px-8 ${
            scrollableRight ? 'lg:h-full lg:py-8' : 'sm:px-8 sm:py-9 lg:px-9 lg:py-10'
          }`}
        >
          <svg
            viewBox="0 0 400 120"
            preserveAspectRatio="none"
            className="pointer-events-none absolute bottom-0 left-0 h-24 w-full"
            aria-hidden="true"
          >
            <path d="M0 45 C 110 10, 220 95, 400 50 L 400 120 L 0 120 Z" fill="#2563eb" fillOpacity="0.16" />
            <path d="M0 78 C 140 35, 260 112, 400 68 L 400 120 L 0 120 Z" fill="#0f172a" fillOpacity="0.09" />
          </svg>

          <div className="relative z-10 text-center">
            <div className="inline-flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/25">
                <Icon name="logo" className="h-5 w-5 text-white" strokeWidth={2} />
              </span>
              <span className="text-xl font-bold tracking-tight text-white">SpecPilot</span>
            </div>

            <div className="mt-5">
              <span className="inline-flex items-center rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold tracking-wide text-white/85 ring-1 ring-white/20">
                {badge}
              </span>
            </div>

            <h2 className="mt-4 text-2xl font-bold tracking-tight text-white">Client Workspace</h2>
            <p className="mx-auto mt-2 max-w-[270px] text-sm leading-relaxed text-white/85">
              Share project documents, collaborate on requirements, and review approved specifications securely.
            </p>
          </div>

          <div className="relative z-10 my-5 hidden lg:flex lg:flex-1 lg:items-center lg:justify-center">
            <ClientWorkspaceIllustration />
          </div>

          <div className="relative z-10 hidden text-center lg:block">
            <p className="text-xs font-medium text-white/75">
              Invitation-Only Client Portal &bull; SpecPilot
            </p>
          </div>
        </div>

        {/* Right Clean White Surface */}
        <div
          className={`auth-form-surface flex flex-col bg-white px-6 py-7 sm:px-9 lg:col-span-7 ${
            scrollableRight
              ? 'lg:h-full lg:overflow-y-auto lg:overflow-x-hidden lg:py-7'
              : 'justify-center sm:py-9'
          }`}
        >
          <div className="mx-auto w-full max-w-[430px]">
            <div className={scrollableRight ? 'mb-4' : 'mb-5'}>
              <h1 className="text-[21px] font-bold tracking-tight text-brand-text">{title}</h1>
              {subtitle && <p className="mt-1 text-sm leading-relaxed text-brand-muted">{subtitle}</p>}
            </div>

            <div>{children}</div>

            {footer && <div className="mt-5 pb-1 text-center text-sm text-brand-muted">{footer}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
