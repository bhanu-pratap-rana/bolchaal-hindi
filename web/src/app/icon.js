// The app's icons: 24 px grid, round strokes. The shared ones come from js/icons.js.
import { ICON } from '../js/icons.js';
const MORE = {
  route: '<circle cx="6" cy="18" r="2.4"/><circle cx="18" cy="6" r="2.4"/><path d="M8.4 18H14a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h5.6"/>',
  word: '<path d="M4 5h16v11H11l-4 4v-4H4z"/><path d="M8 9h8M8 12h5"/>',
  bars: '<path d="M5 20v-6M12 20V4M19 20v-9"/>',
  ear: '<path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>',
  gear: ICON.settings,
  // what a lesson is about
  talk: '<path d="M4 5h12v8H9l-3 3v-3H4z"/><path d="M19 9h1v8h-2v3l-3-3h-4"/>',
  eye: '<path d="M3 12s3.4-6 9-6 9 6 9 6-3.4 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.6"/>',
  pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  bag: '<rect x="5" y="8" width="14" height="12" rx="2.4"/><path d="M9 8V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V8M9 12v4M15 12v4"/>',
  money: '<circle cx="12" cy="12" r="8.5"/><path d="M9 8h6M9 11h6M9.5 8c5.5 0 5.5 5.5 0 5.5L14 17.5"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2.4"/><path d="M11 18h2"/>',
  ticket: '<path d="M4 7h16v3.5a1.5 1.5 0 0 0 0 3V17H4v-3.5a1.5 1.5 0 0 0 0-3z"/><path d="M14 7.5v9" stroke-dasharray="1.5 2.5"/>',
  seat: '<path d="M8 4v9h8M8 13v7M17 13v7M8 16.5h9"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  plane: '<path d="M3 13.5 21 6l-6 14-3.5-6z"/><path d="M11.5 14 21 6"/>',
  shield: '<path d="M12 3.5 19 6v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="m9 12 2.2 2.2L15 10.5"/>',
  heart: '<path d="M12 20S4 15.2 4 9.5A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 8 1.9C20 15.2 12 20 12 20z"/>',
  cross2: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>',
  train: '<rect x="6" y="3.5" width="12" height="13" rx="3"/><path d="M6 11h12M9 20l1.5-3.5M15 20l-1.5-3.5M9.5 14h.01M14.5 14h.01"/>',
  bus: '<rect x="4.5" y="4.5" width="15" height="12.5" rx="2.5"/><path d="M4.5 11h15M8 17v2.5M16 17v2.5M8 14h.01M16 14h.01"/>',
  car: '<path d="M4 16.5v-4l2-5.5h12l2 5.5v4zM4 12.5h16"/><path d="M6.5 16.5V19M17.5 16.5V19"/>',
  auto: '<path d="M4 17V9a4 4 0 0 1 4-4h6l5 7v5h-2"/><path d="M4 12h15M12 5v7M9 17h4"/><circle cx="6.5" cy="17.5" r="2"/><circle cx="15.5" cy="17.5" r="2"/>',
  meter: '<path d="M4 16a8 8 0 1 1 16 0z"/><path d="m12 16 3.5-5M7 13h.01M12 9.5h.01"/>',
  bed: '<path d="M3.5 19V6M3.5 15h17V19M20.5 15v-2.5a2.5 2.5 0 0 0-2.5-2.5h-7v5"/><circle cx="7.2" cy="11.5" r="1.7"/>',
  key: '<circle cx="8" cy="12" r="3.8"/><path d="M11.8 12H20.5v3M17 12v2.5"/>',
  food: '<path d="M7 3.5v6.5M4.5 3.5V8A2.5 2.5 0 0 0 9.5 8V3.5M7 10.5v10M17 20.5v-7h-2.5c0-6 1.5-9 2.5-10z"/>',
  menu: '<path d="M6 3.5h12v17H6z"/><path d="M9 8h6M9 12h6M9 16h3.5"/>',
  leaf: '<path d="M5 19C5 9 10 5 20 4.5 20 15 15 19 8 17.5"/><path d="M5 20c1-4 4-7.5 8.5-9.5"/>',
  chilli: '<path d="M15 7c1 7-4 12.5-11 13 4-2 6-5.5 6.5-11A2.6 2.6 0 0 1 15 7z"/><path d="M13 6.5c.5-2 2-3 4-3"/>',
  cup: '<path d="M6 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM17 10h1.5a2 2 0 0 1 0 4H17M9 5V3.5M13 5V3.5"/>',
  cart: '<path d="M3.5 5H6l2 10h9.5l2-7H7"/><circle cx="9" cy="19" r="1.4"/><circle cx="16.5" cy="19" r="1.4"/>',
  shirt: '<path d="m8.5 4-5 3.5 2 4L7.5 10.5V20h9v-9.5l2 1 2-4-5-3.5a3.5 3.5 0 0 1-7 0z"/>',
  gift: '<path d="M4.5 11h15v9h-15zM3.5 7.5h17V11h-17zM12 7.5V20M12 7.5C7 7.5 7 3 9.5 3.5S12 7.5 12 7.5s0-3.5 2.5-4 2.5 4-2.5 4"/>',
  swap: '<path d="M4 9h14l-3.5-3.5M20 15H6l3.5 3.5"/>',
  lift: '<rect x="4.5" y="3.5" width="15" height="17" rx="2"/><path d="m9 10 3-3 3 3M9 14l3 3 3-3"/>',
  people: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M15 5.8a3 3 0 0 1 0 5.4M17 14a5.5 5.5 0 0 1 3.5 5"/>',
  home: '<path d="M4 11.5 12 4.5l8 7V20H4z"/><path d="M10 20v-5h4v5"/>',
  warn: '<path d="M12 4 21 19.5H3z"/><path d="M12 10v4M12 16.8h.01"/>',
  lamp: '<path d="M4 13h16c0 4-3.5 6.5-8 6.5S4 17 4 13z"/><path d="M12 10.5c-2-1.8-1.4-4.2 0-6.5 1.4 2.3 2 4.7 0 6.5z"/>',
  city: '<path d="M4 20V10h5v10M9 20V5h6v15M15 20v-8h5v8M3 20h18M12 8.5h.01M12 12h.01"/>',
  drop: '<path d="M12 3.5S6 10 6 14.5a6 6 0 0 0 12 0C18 10 12 3.5 12 3.5z"/>',
};
const SOLID = new Set(['play', 'pause', 'stop']);
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', SOLID.has(name) ? 'i solid' : 'i');
  s.innerHTML = MORE[name] || ICON[name];
  return s;
}

// The first rule that fits the English title gives the picture on the lesson's step
const TOPIC = [
  [/sim |phone/i, 'phone'], [/auto-rickshaw/, 'auto'], [/meter/, 'meter'], [/taxi|cab|car |driver|breaks/, 'car'], [/metro card|card/, 'ticket'], [/wheelchair|lift/, 'lift'],
  [/unwell|falling ill|doctor/i, 'heart'], [/hospital|pharmacy|accident/, 'cross2'], [/security|police|embassy|visa|immigration|theft|followed/, 'shield'], [/bag|luggage|porter/, 'bag'],
  [/bill|money|pay|fare|rate|price|bargain|too much|bank/i, 'money'], [/boarding|check-in|departure|trip/i, 'plane'], [/time|delay|hurry|one more night|rush/, 'clock'], [/seat|table/, 'seat'],
  [/ticket|token|reservation/, 'ticket'], [/train|coach|platform|station/, 'train'], [/bus|conductor|stop on|jaipur/i, 'bus'], [/vegetarian/, 'leaf'], [/spicy/, 'chilli'], [/menu/, 'menu'],
  [/towel|water|everyday/i, 'drop'], [/food|room service/, 'food'], [/bed|room/, 'bed'], [/hotel|facilities/, 'key'], [/clothing/, 'shirt'], [/fruit|supermarket|market/, 'cart'], [/souvenir|invitation|thanking/i, 'gift'], [/exchang|return/i, 'swap'],
  [/festival|customs|cultur/i, 'lamp'], [/way|address|directions|distance|place|terminal/, 'pin'], [/city/, 'city'], [/home/, 'home'], [/problem|cancelled|emergency|leaving|getting off/i, 'warn'], [/local|yourself|someone|tourist/, 'people'], [/quiet|ending/i, 'cup'],
];
export const topicIcon = (title) => TOPIC.find(([re]) => re.test(title))?.[1] || 'talk';
