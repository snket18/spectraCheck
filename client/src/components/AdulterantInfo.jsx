import { Info } from 'lucide-react';
import { ADULTERANT_INFO, adulterantInfo, SCREENING_NOTE } from '../lib/adulterantInfo.js';

// Compact, read-only reference. No clutter; collapsible.
function AdulterantInfo({ adulterantKey = null }) {
  const items = adulterantKey ? [adulterantInfo(adulterantKey)].filter(Boolean) : ADULTERANT_INFO;

  if (!items.length) return null;

  return (
    <div className="space-y-2">
      {items.map((item) => (
        <details key={item.key} className="rounded-md border border-slate-800 bg-slate-950/40 px-3 py-2">
          <summary className="flex items-center gap-1.5 cursor-pointer text-xs font-medium text-slate-200">
            <Info size={13} className="text-emerald-400" /> {item.name}
            {item.prohibited && <span className="num text-[10px] text-amber-300">· prohibited</span>}
          </summary>
          <div className="mt-2 space-y-1.5 text-[11px] text-slate-400 leading-relaxed">
            <p><span className="text-slate-500">Spectral signature:</span> {item.spectralSignature}</p>
            <p><span className="text-slate-500">FSSAI:</span> {item.fssaiLegal}</p>
            <p><span className="text-slate-500">Health effects:</span> {item.healthEffects.join('; ')}.</p>
            <p><span className="text-slate-500">At-risk groups:</span> {item.atRisk.join(', ')}.</p>
            <p><span className="text-slate-500">Detection:</span> {item.detectionNote}</p>
            <p className="text-slate-500 pt-1 border-t border-slate-800">{SCREENING_NOTE}</p>
          </div>
        </details>
      ))}
    </div>
  );
}

export default AdulterantInfo;
