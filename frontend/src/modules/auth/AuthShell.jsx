import { Link } from 'react-router-dom';
import Icon from '../../components/icons';

function RequirementsIllustration() {
  return (
    <svg
      viewBox="0 0 340 210"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="mx-auto w-full max-w-[300px]"
      aria-hidden="true"
    >
      {/* Subtle connector arrow from workflow node card to SRS document */}
      <path
        d="M92 104V72C92 67.5817 95.5817 64 100 64H116"
        stroke="rgba(255,255,255,0.65)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M111 59L117 64L111 69"
        stroke="rgba(255,255,255,0.65)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Left Workflow / Requirement Graph Card */}
      <rect
        x="22"
        y="96"
        width="82"
        height="72"
        rx="10"
        fill="rgba(255,255,255,0.08)"
        stroke="rgba(255,255,255,0.75)"
        strokeWidth="2"
      />
      <line x1="63" y1="120" x2="46" y2="146" stroke="rgba(255,255,255,0.85)" strokeWidth="2" />
      <line x1="63" y1="120" x2="80" y2="146" stroke="rgba(255,255,255,0.85)" strokeWidth="2" />
      <line x1="46" y1="146" x2="80" y2="146" stroke="rgba(255,255,255,0.65)" strokeWidth="1.75" />
      <circle cx="63" cy="118" r="5.5" fill="#FFFFFF" />
      <circle cx="46" cy="146" r="5" fill="#FFFFFF" />
      <circle cx="80" cy="146" r="5" fill="#FFFFFF" />

      {/* Center White SRS Document */}
      <path
        d="M126 30C126 24.4772 130.477 20 136 20H194L222 48V154C222 159.523 217.523 164 212 164H136C130.477 164 126 159.523 126 154V30Z"
        fill="#FFFFFF"
      />
      {/* Folded Document Corner */}
      <path d="M194 20V42C194 45.3137 196.686 48 200 48H222L194 20Z" fill="#2563eb" />
      {/* SRS Title inside Document */}
      <text
        x="141"
        y="62"
        fill="#2563eb"
        fontFamily="Inter, sans-serif"
        fontWeight="700"
        fontSize="22"
        letterSpacing="0.5"
      >
        SRS
      </text>
      {/* Document requirement lines */}
      <rect x="141" y="78" width="58" height="6" rx="3" fill="#2563eb" />
      <rect x="141" y="94" width="64" height="6" rx="3" fill="#2563eb" />
      <rect x="141" y="110" width="52" height="6" rx="3" fill="#2563eb" />
      <rect x="141" y="126" width="44" height="6" rx="3" fill="#dbeafe" />

      {/* Upper-Right Code / Specification Card */}
      <rect
        x="234"
        y="46"
        width="72"
        height="58"
        rx="10"
        fill="rgba(255,255,255,0.08)"
        stroke="rgba(255,255,255,0.75)"
        strokeWidth="2"
      />
      <path
        d="M258 68L250 75L258 82"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M282 68L290 75L282 82"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M273 65L267 85"
        stroke="rgba(255,255,255,0.85)"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* Lower-Right Validation / Checklist Window Card */}
      <rect
        x="194"
        y="114"
        width="124"
        height="76"
        rx="10"
        fill="#0f172a"
        stroke="rgba(255,255,255,0.85)"
        strokeWidth="2"
      />
      {/* Window Header Bar */}
      <line x1="195" y1="132" x2="317" y2="132" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" />
      <circle cx="207" cy="123" r="2.5" fill="rgba(255,255,255,0.85)" />
      <circle cx="216" cy="123" r="2.5" fill="rgba(255,255,255,0.6)" />
      <circle cx="225" cy="123" r="2.5" fill="rgba(255,255,255,0.4)" />

      {/* Check Item 1 */}
      <path
        d="M208 149L212 153L220 144"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="229" y="146" width="74" height="6" rx="3" fill="rgba(255,255,255,0.85)" />

      {/* Check Item 2 */}
      <path
        d="M208 169L212 173L220 164"
        stroke="#2563eb"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="229" y="166" width="56" height="6" rx="3" fill="rgba(255,255,255,0.55)" />
    </svg>
  );
}

export default function AuthShell({
  title,
  subtitle,
  activeTab = null,
  scrollableRight = false,
  children,
  footer,
}) {
  return (
    <div
      className={`auth-backdrop flex min-h-screen flex-col items-center justify-center bg-brand-bg px-4 py-6 sm:px-6 ${
        scrollableRight ? 'lg:h-screen lg:overflow-hidden lg:py-5' : 'sm:py-10'
      }`}
    >
      <div
        className={`auth-panel grid w-full max-w-[940px] overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-[0_12px_36px_rgba(36,35,32,0.08)] lg:grid-cols-12 ${
          scrollableRight ? 'lg:h-[min(648px,calc(100vh-40px))]' : ''
        }`}
      >
        {/* Left Enterprise Brand Panel (Stationary on desktop) */}
        <div
          className={`auth-brand relative flex flex-col justify-between overflow-hidden bg-brand-dark px-7 py-7 text-white lg:col-span-5 lg:px-8 ${
            scrollableRight ? 'lg:h-full lg:py-8' : 'sm:px-8 sm:py-9 lg:px-9 lg:py-10'
          }`}
        >
          {/* Subtle bottom waves matching reference */}
          <svg
            viewBox="0 0 400 120"
            preserveAspectRatio="none"
            className="pointer-events-none absolute bottom-0 left-0 h-24 w-full"
            aria-hidden="true"
          >
            <path
              d="M0 45 C 110 10, 220 95, 400 50 L 400 120 L 0 120 Z"
              fill="#2563eb"
              fillOpacity="0.16"
            />
            <path
              d="M0 78 C 140 35, 260 112, 400 68 L 400 120 L 0 120 Z"
              fill="#0f172a"
              fillOpacity="0.09"
            />
          </svg>

          {/* Brand Header */}
          <div className="relative z-10 text-center">
            <div className="inline-flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/25">
                <Icon name="logo" className="h-5 w-5 text-white" strokeWidth={2} />
              </span>
              <span className="text-xl font-bold tracking-tight text-white">SpecPilot</span>
            </div>

            <h2 className="mt-7 text-2xl font-bold tracking-tight text-white sm:text-[26px]">
              Welcome to SpecPilot
            </h2>
            <p className="mx-auto mt-2.5 max-w-[270px] text-sm leading-relaxed text-white/85">
              AI-Driven Software Requirements Management Platform
            </p>
          </div>

          {/* Minimal Requirements Engineering Illustration */}
          <div className="relative z-10 my-5 hidden lg:flex lg:flex-1 lg:items-center lg:justify-center">
            <RequirementsIllustration />
          </div>

          {/* Concise Footer Metadata */}
          <div className="relative z-10 hidden text-center lg:block">
            <p className="text-xs font-medium text-white/75">
              Manager Portal &bull; IEEE 830 Requirements Engineering
            </p>
          </div>
        </div>

        {/* Right Clean White Form Panel (Independent vertical scroll when scrollableRight is true) */}
        <div
          className={`auth-form-surface flex flex-col bg-white px-6 py-7 sm:px-9 lg:col-span-7 ${
            scrollableRight
              ? 'lg:h-full lg:overflow-y-auto lg:overflow-x-hidden lg:py-7'
              : 'justify-center sm:py-9'
          }`}
        >
          <div className="mx-auto w-full max-w-[408px]">
            {activeTab && (
              <div
                className={`${scrollableRight ? 'mb-5' : 'mb-6'} grid grid-cols-2 border-b border-stone-200`}
                role="tablist"
                aria-label="Authentication mode"
              >
                <Link
                  to="/login"
                  role="tab"
                  aria-selected={activeTab === 'login'}
                  className={`-mb-px border-b-2 pb-2.5 text-center text-sm font-semibold transition-colors ${
                    activeTab === 'login'
                      ? 'border-brand-primary text-brand-primary'
                      : 'border-transparent text-brand-muted hover:text-brand-text'
                  }`}
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  role="tab"
                  aria-selected={activeTab === 'register'}
                  className={`-mb-px border-b-2 pb-2.5 text-center text-sm font-semibold transition-colors ${
                    activeTab === 'register'
                      ? 'border-brand-primary text-brand-primary'
                      : 'border-transparent text-brand-muted hover:text-brand-text'
                  }`}
                >
                  Sign Up
                </Link>
              </div>
            )}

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
