// FSSAI status badge. PASS = clean pure screening; FAIL = adulteration flagged.
function FssaiBadge({ status = 'PASS' }) {
  if (status === 'N/A') {
    return <span className="num text-[10px] text-slate-400 border border-slate-700 rounded-md px-1.5 py-0.5">FSSAI n/a</span>;
  }
  const pass = status === 'PASS';
  return (
    <span
      className={`num text-[10px] rounded-md px-1.5 py-0.5 border ${
        pass ? 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10' : 'text-amber-300 border-amber-500/30 bg-amber-500/10'
      }`}
    >
      FSSAI {pass ? 'PASS' : 'FAIL'}
    </span>
  );
}

export default FssaiBadge;
