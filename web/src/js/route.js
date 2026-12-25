// Navigation sequence number: async views check it after every await and stop if the user has moved on.
let seq = 0;
export const nextRoute = () => ++seq;
export const currentRoute = () => seq;

// Where focus should land after the next navigation ('play': the Start button opens a scene with Play focused, plan 4.2)
let landing = null;
export const setLanding = (x) => { landing = x; };
export const takeLanding = () => { const x = landing; landing = null; return x; };

// What a view must undo when it leaves the screen (listeners, audio). The router runs these before it draws the next view.
let undo = [];
export const onLeave = (fn) => { undo.push(fn); };
export function leaveView() { const all = undo; undo = []; for (const fn of all) fn(); }
