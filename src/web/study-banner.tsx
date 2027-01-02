import Link from 'next/link';

const destinations = [
  ['/workspace', 'Matches'],
  ['/programs', 'Programs and funding'],
  ['/discovery', 'Find professors'],
] as const;

export function StudyBanner({ title, detail, section, count }: {
  title: string; detail: string; section: 'matches' | 'saved' | 'applications' | 'programs' | 'discovery'; count?: number;
}) {
  const planner = section === 'saved' || section === 'applications';
  return <header className="mb-5 mt-5 overflow-hidden rounded-[1.65rem] bg-[#def2e8] text-[#103b31]">
    <div className="relative isolate sm:min-h-48">
      <div className="relative z-10 p-5 pb-0 sm:w-[62%] sm:p-7 xl:p-9">
        <p className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-wide">
          <span className="size-2 rounded-full bg-[#117254]" aria-hidden="true"/>
          {planner ? 'Application planner' : 'Explore universities'}
          {count !== undefined && <span className="rounded-full bg-[#fff9ed] px-2.5 py-1">{count} {section === 'saved' ? 'saved' : 'tracked'}</span>}
        </p>
        <h1 className="font-display text-[clamp(1.8rem,3.2vw,3rem)] font-semibold leading-[1.05] tracking-[-.045em] text-balance">{title}</h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-[#355b50]">{detail}</p>
      </div>
      <Campus/>
    </div>
    {!planner && <nav aria-label="Explore opportunities" className="grid grid-cols-3 sm:flex gap-1 border-t border-[#bad9cd] bg-[#f4fcf8] p-2">
      {destinations.map(([href,label]) => {
        const active = href === (section === 'matches' ? '/workspace' : '/' + section);
        return <Link key={href} href={href} aria-current={active ? 'page' : undefined}
          className="inline-flex min-h-11 flex-auto items-center justify-center rounded-full px-0 text-center text-[12px] font-semibold text-[#24483f] hover:bg-[#e0f2e9] aria-[current=page]:bg-[#103b31] aria-[current=page]:text-white sm:flex-none sm:px-5 sm:text-sm">
          <span className="sm:hidden">{href === "/programs" ? "Programs" : href === "/discovery" ? "Professors" : label}</span>
          <span className="hidden sm:inline">{label}</span>
        </Link>;
      })}
    </nav>}
  </header>;
}

// A fictional campus. The illustration never represents a university in the results.
function Campus() {
  return <svg viewBox="0 0 530 264" preserveAspectRatio="xMaxYMax meet" aria-hidden="true"
    className="ml-auto block h-20 w-full sm:absolute sm:inset-y-0 sm:right-0 sm:h-full sm:w-[49%]">
    <circle cx="350" cy="121" r="94" fill="#ffbe89"/>
    <path d="M150 87q19-25 38-3 27-41 56 0h25v5H150M403 70q21-41 45-11 14-10 29 11" fill="#fffdf1"/>
    <path d="M270 44q9-2 15 6 5-9 15-9m-54 17q8-1 12 5 5-7 12-7" fill="none" stroke="#295947" strokeWidth="2.5" strokeLinecap="round"/>
    <path fill="#9dcfc1" d="M35 248Q115 130 225 166T530 94V264H35"/>
    <path fill="#6caa94" d="M79 245Q218 138 336 185T530 143V264H79"/>
    <g fill="#f9e4ba">
      <path d="M153 158h305v80H153z"/>
      <path d="M353 91h50v128h-50z"/>
    </g>
    <path fill="#29584f" d="M138 161l29-29h274l33 29zM342 95l36-60 36 60z"/>
    <path d="M378 37V13h25l-8 6 8 6h-24" stroke="#ae573e" strokeWidth="2" fill="#ed8355"/>
    <circle cx="378" cy="112" r="12" fill="#fff8e8" stroke="#bf8655" strokeWidth="3"/>
    <path d="M378 104v8l6 2" stroke="#234c41" strokeWidth="2" fill="none"/>
    {[167,193,219,361,387,413,439].map(x =>
      <path key={x} fill="#397267" d={`M${x} 189v-14a5 5 0 0110 0v14zm0 27v-14a5 5 0 0110 0v14z`}/>)}
    <path fill="#fffbeb" d="M227 231v-81l64-40 65 40v81z"/>
    <path fill="#22594f" d="M214 154l77-50 78 50h-11l-67-41-66 41zM238 161h106v69H238z"/>
    <circle cx="291" cy="139" r="8" fill="#e4a263"/>
    {[230,252,274,296,318,340].map(x =>
      <path key={x} fill="#ffefd2" d={`M${x} 158h13v8h-2v53h2v8h-13v-8h2v-53h-2z`}/>)}
    <path fill="#c0855d" d="M219 227h144v8H219zm-9 9h162v6H210z"/>
    {[125,152,196,438,486,520].map((x,i) => <g key={x} transform={`translate(${x},240) scale(${i%2 ? 1 : .76})`}>
      <ellipse cy="-64" rx="20" ry="57" fill={i%2 ? '#1c6754' : '#40896a'}/>
      <path d="M0 0v-87m0 52-12-19m12-8 9-11" stroke="#0b493a" strokeWidth="3" fill="none"/>
    </g>)}
    <path d="M0 264q92-54 249-20l-34 20zm355 0q77-42 175-43v43z" fill="#194f42"/>
    <path fill="#fff3d5" d="M210 243h160l30 21H161z"/>
  </svg>;
}
