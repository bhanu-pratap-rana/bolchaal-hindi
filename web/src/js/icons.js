// One icon set for the whole app: 24 px grid, 2 px stroke, drawn at 20 px (docs/redesign-plan.md 3.3).
// play = hear this line or word; replay = the player's "again"; check and cross always come with a word.
export const ICON = {
  play: '<path d="M8 5v14l11-7z"/>', pause: '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>',
  prev: '<path d="M6 6v12M18 6l-9 6 9 6z"/>', next: '<path d="M18 6v12M6 6l9 6-9 6z"/>',
  replay: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/>', flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', cross: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
};
export function svg(name, fill = false) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  if (fill) s.style.cssText = 'fill:currentColor;stroke:none';
  s.innerHTML = ICON[name];
  return s;
}
