export function allCodes(scan) {
  const kinds = [['stored', 'Active'], ['pending', 'Pending'], ['permanent', 'Permanent']];
  const out = new Map();
  kinds.forEach(([kind, label]) => (scan[kind] || []).forEach((code) => {
    if (!out.has(code)) out.set(code, label);
  }));
  return [...out].map(([code, kind]) => ({ code, kind }));
}

export const hasCode = (scan, code) => allCodes(scan).some((c) => c.code === code);

// Walks back through scans to find when each current code first showed up without a break.
export function firstSeen(scan, earlier) {
  const newest = earlier.filter((s) => s.stored).sort((a, b) => b.id - a.id);
  const seen = {};
  allCodes(scan).forEach(({ code }) => {
    seen[code] = null;
    for (const old of newest) {
      if (!hasCode(old, code)) break;
      seen[code] = old.id;
    }
  });
  return seen;
}
