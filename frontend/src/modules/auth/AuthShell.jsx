import Icon from '../../components/icons';

export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-slate-900 p-10 text-white lg:flex">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-white p-1.5 text-slate-900">
            <Icon name="logo" className="h-4 w-4" />
          </span>
          <span className="font-semibold tracking-tight">SpecPilot</span>
        </div>
        <div>
          <p className="max-w-md text-2xl font-medium leading-snug">
            From a raw client idea to a validated, IEEE 830 compliant requirements set.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-slate-300">
            {[
              ['chat', 'AI assisted client consultation'],
              ['upload', 'Requirements from PDF, DOCX, TXT and images'],
              ['cpu', 'NLP checks for vague and duplicate statements'],
              ['review', 'Side by side review before approval'],
            ].map(([icon, text]) => (
              <li key={text} className="flex items-center gap-3">
                <Icon name={icon} className="h-4 w-4 text-slate-400" />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-slate-500">COMSATS University Islamabad, Final Year Project</p>
      </div>
      <div className="flex items-center justify-center bg-white px-6 py-12">
        <div className="w-full max-w-sm">
          <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <div className="mt-6 text-center text-sm text-slate-500">{footer}</div>
        </div>
      </div>
    </div>
  );
}
