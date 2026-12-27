// The app's icons: 24 px grid, round 2 px strokes. The shared ones come from js/icons.js.
import { ICON } from '../js/icons.js';
const MORE = {
  route: '<circle cx="6" cy="18" r="2.4"/><circle cx="18" cy="6" r="2.4"/><path d="M8.4 18H14a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h5.6"/>',
  word: '<path d="M4 5h16v11H11l-4 4v-4H4z"/><path d="M8 9h8M8 12h5"/>',
  bars: '<path d="M5 20v-6M12 20V4M19 20v-9"/>',
  ear: '<path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>',
  gear: ICON.settings,
};
const SOLID = new Set(['play', 'pause', 'stop']);
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', SOLID.has(name) ? 'i solid' : 'i');
  s.innerHTML = MORE[name] || ICON[name];
  return s;
}
