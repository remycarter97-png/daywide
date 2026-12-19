const svg = (body, fill) => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'}>${body}</svg>`;
const CLOUD = '<path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 11.1 3.5 3.5 0 0 0 7 18Z"/>';
const CLOUD_UP = '<path d="M7 14.5h10a3.6 3.6 0 0 0 .5-7.15A5.5 5.5 0 0 0 7 8.1a3.2 3.2 0 0 0 0 6.4Z"/>';
export const icon = {
  agenda: svg('<path d="M4 6h3M4 12h3M4 18h3M11 6h9M11 12h9M11 18h6"/>'),
  day: svg('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M8 13h8"/>'),
  week: svg('<path d="M5 5v14M12 5v8M19 5v11"/>'),
  month: svg('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16"/>'),
  settings: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  prev: svg('<path d="m14.5 6-6 6 6 6"/>'),
  next: svg('<path d="m9.5 6 6 6-6 6"/>'),
  close: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
  list: svg('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'),
  blocks: svg('<path d="M5 4v7M5 15v5M12 4v3M12 11v9M19 8v8"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>'),
  moon: svg('<path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7Z"/>'),
  search: svg('<circle cx="11" cy="11" r="6.2"/><path d="m15.7 15.7 4.3 4.3"/>'),
  pin: svg('<path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 0 0-13 0c0 5.4 6.5 11 6.5 11Z"/><circle cx="12" cy="10" r="2.2"/>'),
  down: svg('<path d="m6 9.5 6 6 6-6"/>'),
  partly: svg('<path d="M9 5.2A4 4 0 0 1 15.4 8M8 2.5v.8M3.2 7.3H4M4.6 3.9l.6.6"/><path d="M8 19h9a3.5 3.5 0 0 0 .5-6.95A5 5 0 0 0 8 12.6 3.2 3.2 0 0 0 8 19Z"/>'),
  cloud: svg(CLOUD),
  fog: svg(`${CLOUD_UP}<path d="M5 18h14M8 21h8"/>`),
  rain: svg(`${CLOUD_UP}<path d="m8.5 17.5-1 2.5M12.5 17.5l-1 2.5M16.5 17.5l-1 2.5"/>`),
  snow: svg(`${CLOUD_UP}<path d="M8 18.2h.01M12 18.2h.01M16 18.2h.01M10 21h.01M14 21h.01" stroke-width="2.4"/>`),
  storm: svg(`${CLOUD_UP}<path d="m13 13-3 4.5h3.5L11.5 22"/>`),
};
