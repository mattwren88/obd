export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (value === undefined || value === null || value === false) return;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else el.setAttribute(key, value === true ? '' : value);
  });
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
  el.append(...children.filter(Boolean));
  return el;
}

const ICONS = {
  stop: 'M8 2h8l6 6v8l-6 6H8l-6-6V8zM12 7v6M12 16.5v.5',
  soon: 'M12 3 2 20h20zM12 10v4M12 16.8v.4',
  watch: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 11v6M12 7v.5',
  ok: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M7.5 12.5l3 3 6-6.5',
  wait: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M7.5 12h.01M12 12h.01M16.5 12h.01',
  check: 'M6 3h9l4 4v14H6zM9 12l2 2 4-4',
  upkeep: 'M14.500 6.500a4 4 0 0 0-5.300 5L3.500 17.200a1.800 1.800 0 0 0 0 2.600l.7.700a1.800 1.800 0 0 0 2.600 0l5.700-5.700a4 4 0 0 0 5-5.300l-2.600 2.600-2.400-.6-.600-2.400z',
  live: 'M4 18a9 9 0 1 1 16 0M12 14l4-5',
  history: 'M12 3a9 9 0 1 1-8.5 6M3 4v5h5M12 8v5l3 2',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  back: 'M15 5l-7 7 7 7',
};

export function icon(name) {
  return s('svg', { viewBox: '0 0 24 24', class: `icon icon-${name}`, 'aria-hidden': 'true' }, s('path', { d: ICONS[name] }));
}

export function dialog(title, ...body) {
  const close = h('button', { class: 'button quiet', type: 'button', onclick: () => el.close() }, 'Close');
  const el = h('dialog', { 'aria-label': title },
    h('header', { class: 'dialog-head' }, h('h2', {}, title), close),
    h('div', { class: 'dialog-body' }, ...body.filter(Boolean)));
  el.addEventListener('click', (e) => { if (e.target === el) el.close(); });
  el.addEventListener('close', () => el.remove());
  document.body.append(el);
  el.showModal();
  return el;
}
