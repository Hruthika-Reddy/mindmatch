// Safari on iPhone has no Notification in normal tabs, and Chrome on Android
// refuses `new Notification`. The in-app messages still appear in both.

export function askToNotify() {
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
}

export function showNotification(title: string, body: string) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body });
  } catch {
    // Not supported on this device
  }
}
