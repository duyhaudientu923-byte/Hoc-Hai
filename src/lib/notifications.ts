export type NotifPermission = 'granted' | 'denied' | 'default' | 'unsupported';

export function getNotificationPermission(): NotifPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotifPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

export async function showSystemNotification(payload: {
  title: string;
  body: string;
  tag: string;
}): Promise<void> {
  if (getNotificationPermission() !== 'granted') return;

  const options: NotificationOptions = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag,
    requireInteraction: payload.tag.startsWith('alert-'),
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(payload.title, options);
        return;
      }
    }
  } catch {
    // Fallback to standard Notification constructor below
  }

  try {
    new Notification(payload.title, options);
  } catch {
    // Browser may suppress notifications inside restricted frames
  }
}
