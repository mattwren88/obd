import { hasCode } from './scans.js';

// Did a repair hold? Looks only at scans the car answered after the repair.
// waiting: the code hasn't cleared yet. holding: gone and stayed gone.
// returned: it went away, then came back.
export function repairStatus(repair, scans) {
  const after = scans.filter((s) => s.stored && s.id > repair.t).sort((a, b) => a.id - b.id);
  const gone = after.findIndex((s) => !hasCode(s, repair.code));
  if (gone === -1) return { state: 'waiting' };
  const back = after.slice(gone).find((s) => hasCode(s, repair.code));
  return back ? { state: 'returned', t: back.id } : { state: 'holding', scans: after.length - gone };
}
