// Customer order alerts: system notification (when allowed) + sound + vibration.
// Works while the tracking page is open — even if the customer switched to another app/tab.
export const canNotify = () => typeof window !== 'undefined' && 'Notification' in window;
export const notifyState = () => (canNotify() ? Notification.permission : 'unsupported');

export async function askNotifyPermission() {
  if (!canNotify()) return 'unsupported';
  try { return await Notification.requestPermission(); } catch { return Notification.permission; }
}

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [[660, 0], [880, 0.18], [1100, 0.36]].forEach(([f, d]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination); o.type = 'sine'; o.frequency.value = f;
      const t = ctx.currentTime + d;
      g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      o.start(t); o.stop(t + 0.25);
    });
  } catch {}
}

export function alertCustomer(title, body, { loud = false } = {}) {
  try { navigator.vibrate?.(loud ? [300, 120, 300, 120, 500] : [150]); } catch {}
  if (loud) beep();
  if (canNotify() && Notification.permission === 'granted') {
    try { new Notification(title, { body, icon: '/favicon.ico', tag: 'menuvia-order', renotify: true }); } catch {}
  }
}