/** A decorative, fictional campus. No university affiliation is implied. */
export function Campus() {
  return <svg aria-hidden="true" viewBox="0 0 560 255" className="block h-auto w-full" fill="none">
    <circle cx="365" cy="121" r="100" fill="#ffba84"/>
    <path d="M0 129Q60 110 145 163T346 155Q485 78 560 106V255H0Z" fill="#74b69a"/>
    <path d="M0 188Q77 115 220 178T560 132V255H0Z" fill="#387e68"/>
    <g stroke="#144b40" strokeWidth="2.2" strokeLinecap="round">
      <path d="M99 52q10 1 13 7 5-7 14-8m13 24q6 1 10 6 4-6 11-7m281-42q9 0 13 7 4-7 13-7"/>
      <path d="M276 49V13"/><path d="M277 13h27l-9 7 9 7h-27" fill="#ff905c"/>
    </g>
    <path d="M230 101a46 56 0 0 1 92 0Z" fill="#145646"/>
    <path d="M258 101q0-54 18-56 17 3 17 56" stroke="#91ceb2" strokeWidth="2"/>
    <path fill="#fff4dc" d="M230 99h92v44h-92zM89 159h374v70H89z"/>
    <path fill="#113f37" d="M221 95h110v8H221zM63 162l33-20h360l35 20z"/>
    {Array.from({length: 6}, (_, i) => <path key={i} d={`M${101+i*29+(i>2?190:0)} 214v-35a8 8 0 0 1 16 0v35z`} fill="#226551"/>)}
    <path fill="#ffcea8" d="M177 145h199v84H177z"/>
    <path d="M156 147l120-44 120 44z" fill="#fff6df" stroke="#164a3f" strokeWidth="6"/>
    <circle cx="276" cy="129" r="8" fill="#e28859"/>
    <path d="M252 223v-42a24 24 0 0 1 48 0v42z" fill="#174d41"/>
    {[191,217,317,343].map(x => <path key={x} d={`M${x} 155h18v6h-3v49h3v7h-18v-7h3v-49h-3z`} fill="#fff8e9"/>)}
    <path d="M158 218h236v10H158z" fill="#fff8e9"/>
    <path d="M0 200Q125 229 286 226T560 190V255H0Z" fill="#163e35"/>
    <path d="M253 226h46l35 29H212z" fill="#f6b98b"/>
    {[16,64,134,425,488,544].map((x,i) => <g key={x}>
      <ellipse cx={x} cy={171} rx={i%2?24:32} ry={i%2?69:49} fill={i%2?'#2a6953':'#123e33'}/>
      <path d={`M${x} 230v-89m0 39 12-17m-12 29-12-16`} stroke="#91c9a6" strokeWidth="2"/>
    </g>)}
  </svg>;
}
