// Customer order alerts: system notification (when allowed) + sound + vibration.
// Works while the tracking page is open — even if the customer switched to another app/tab.
export const canNotify = () => typeof window !== 'undefined' && 'Notification' in window;
export const notifyState = () => (canNotify() ? Notification.permission : 'unsupported');

export async function askNotifyPermission() {
  if (!canNotify()) return 'unsupported';
  try { return await Notification.requestPermission(); } catch { return Notification.permission; }
}

// One shared AudioContext. Browsers only allow sound after a tap/click, so we
// unlock it on the first interaction anywhere in the app and reuse it afterwards.
let ctx = null;
function getCtx() {
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch { /* no audio support */ }
  return ctx;
}
if (typeof window !== 'undefined') {
  const unlock = () => { getCtx(); };
  ['click', 'touchstart', 'keydown'].forEach(ev => window.addEventListener(ev, unlock, { passive: true }));
}

function tones(list, vol = 0.35) {
  const c = getCtx();
  if (!c) return;
  try {
    list.forEach(([f, d, len = 0.25]) => {
      const o = c.createOscillator(), g = c.createGain();
      o.connect(g); g.connect(c.destination); o.type = 'sine'; o.frequency.value = f;
      const t = c.currentTime + d;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
      o.start(t); o.stop(t + len + 0.02);
    });
  } catch { /* ignore */ }
}

// Soft "ding" for normal status changes, long happy chime when food is ready.
export const playStatusSound = (loud = false) =>
  loud ? tones([[660, 0], [880, 0.18], [1100, 0.36], [880, 0.7], [1100, 0.88], [1320, 1.06, 0.4]], 0.4)
       : tones([[880, 0], [1175, 0.15, 0.3]], 0.3);

// For the restaurant: a clear two-round alert so a busy kitchen notices a new order.
export const playNewOrderSound = () =>
  tones([[988, 0], [1319, 0.18], [988, 0.5], [1319, 0.68], [1568, 0.86, 0.4]], 0.45);

export function alertCustomer(title, body, { loud = false } = {}) {
  try { navigator.vibrate?.(loud ? [300, 120, 300, 120, 500] : [150]); } catch {}
  playStatusSound(loud);
  if (canNotify() && Notification.permission === 'granted') {
    try { new Notification(title, { body, icon: '/favicon.ico', tag: 'menuvia-order', renotify: true }); } catch {}
  }
}

