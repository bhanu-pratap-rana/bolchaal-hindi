// One icon set for the whole app: 24 px grid, round 2.4 px strokes; play, pause and stop are solid.
// play = hear this; replay = the scene's "again"; repeat = keeps repeating; check and cross always come with a word.
const SOLID = new Set(['play', 'pause', 'stop']);
export const ICON = {
  play: '<path d="M7 4.2c0-1 1-1.6 1.9-1.1l11 7.1c.8.5.8 1.6 0 2.1l-11 7.1c-.9.5-1.9-.1-1.9-1.1z"/>',
  pause: '<rect x="5.5" y="4.5" width="4.6" height="15" rx="1.4"/><rect x="13.9" y="4.5" width="4.6" height="15" rx="1.4"/>',
  stop: '<rect x="5.5" y="5.5" width="13" height="13" rx="2.4"/>',
  prev: '<path d="M14.5 5 7.5 12l7 7"/>', next: '<path d="m9.5 5 7 7-7 7"/>',
  replay: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/>',
  repeat: '<path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H20"/><path d="m17 3 3 3-3 3"/><path d="M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H4"/><path d="m7 21-3-3 3-3"/>',
  slow: '<path d="M4 17a8 8 0 1 1 16 0M12 17 8 11"/>',
  flag: '<path d="M5 21V4M5 4h13l-2.5 4L18 12H5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', cross: '<path d="m6 6 12 12M18 6 6 18"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  list: '<path d="M4 6.5h16M4 12h16M4 17.5h10"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
  save: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>',
  hand: '<path d="M12 4v13M7.5 12.5 12 17l4.5-4.5"/><path d="M5 4h14"/>',
};
export function svg(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', SOLID.has(name) ? `i i-${name} solid` : `i i-${name}`);
  s.innerHTML = ICON[name];
  return s;
}
