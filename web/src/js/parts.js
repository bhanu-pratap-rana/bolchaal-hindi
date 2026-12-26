// The course in four parts, each printed on its own colour. The names are proposals: the owner has not approved them yet.
export const PARTS = [
  { id: 'move', en: 'On the move', from: 1, to: 5 },
  { id: 'city', en: 'Eat, sleep, shop', from: 6, to: 9 },
  { id: 'help', en: 'When you need help', from: 10, to: 12 },
  { id: 'folk', en: 'With people', from: 13, to: 99 }];

/** The part of a day: takes 7, 'd07' or 'd07s3' */
export function partOf(day) {
  const n = typeof day === 'number' ? day : Number(/^d(\d+)/.exec(day || '')?.[1]);
  return PARTS.find((p) => n >= p.from && n <= p.to) || PARTS[0];
}
/** Colour of the page under the masthead (sets --stock on <body>); null for neutral paper. The router clears it on every route. */
export function setPart(day) {
  if (day) document.body.dataset.part = partOf(day).id; else delete document.body.dataset.part;
}
