export type DesktopPushPermission = 'default' | 'granted' | 'denied' | 'unsupported';

const BRAND_NOTIF_ICON = '/raja-rasa-icon.svg';
let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = (async () => {
      try {
        const existing = await navigator.serviceWorker.getRegistration('/');
        if (existing) return existing;
      } catch {
        // ignore lookup errors
      }
      try {
        const reg = await Promise.race<ServiceWorkerRegistration | null>([
          navigator.serviceWorker.ready,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
        ]);
        return reg;
      } catch {
        return null;
      }
    })();
  }
  return swRegistrationPromise;
}

export function getDesktopNotificationPermission(): DesktopPushPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestDesktopNotificationPermission(): Promise<DesktopPushPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  await registerNotificationServiceWorker();
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission;
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

let sharedAudioCtx: AudioContext | null = null;

export function playWhatsAppStyleChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioContextCtor();
    }
    const ctx = sharedAudioCtx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const playTone = (freq: number, startOffset: number, duration: number, peakGain: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    // Soft double-chime similar to desktop messaging notifications
    playTone(880, 0, 0.14, 0.07);
    playTone(1174.66, 0.09, 0.2, 0.08);
  } catch {
    // Ignore audio context restrictions before user interaction
  }
}

export async function triggerDesktopPushNotification(params: {
  title: string;
  body: string;
  tag: string;
  expenseId?: string;
  playSound?: boolean;
  onClick?: () => void;
}): Promise<boolean> {
  const { title, body, tag, expenseId, playSound = true, onClick } = params;
  if (playSound) {
    playWhatsAppStyleChime();
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  // Primary path: Chrome/OS Service Worker notification (renders in Windows Action Center & over Excel/other apps)
  try {
    const reg = await registerNotificationServiceWorker();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(title, {
        body,
        icon: BRAND_NOTIF_ICON,
        badge: BRAND_NOTIF_ICON,
        tag,
        renotify: true,
        requireInteraction: false,
        silent: false,
        data: { expenseId }
      } as NotificationOptions);
      return true;
    }
  } catch {
    // Fallback to standard Window Notification below
  }

  // Fallback path: Window Notification API
  try {
    const n = new Notification(title, {
      body,
      icon: BRAND_NOTIF_ICON,
      badge: BRAND_NOTIF_ICON,
      tag,
      requireInteraction: false
    });
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus restriction
      }
      if (onClick) onClick();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}
