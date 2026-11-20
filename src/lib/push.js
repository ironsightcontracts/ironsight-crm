function urlBase64ToUint8Array(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export function supportsPushNotifications() {
  return typeof window !== "undefined"
    && "serviceWorker" in navigator
    && "PushManager" in window
    && "Notification" in window;
}

async function getRegistration() {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (!existing) await navigator.serviceWorker.register("/sw.js");
  return navigator.serviceWorker.ready;
}

export async function subscribeToPush(publicKey) {
  if (!supportsPushNotifications()) throw new Error("This browser does not support device notifications.");
  if (!publicKey) throw new Error("Device notifications have not been configured yet.");

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Notifications are blocked for Ironsight. Allow them in this device’s settings, then try again.");
  }

  const registration = await getRegistration();
  const current = await registration.pushManager.getSubscription();
  if (current) return current.toJSON();

  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });
  return subscription.toJSON();
}

export async function removePushSubscription() {
  if (!supportsPushNotifications()) return null;
  const registration = await getRegistration();
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return null;
  const endpoint = subscription.endpoint;
  await subscription.unsubscribe();
  return endpoint;
}

export async function hasPushSubscription() {
  if (!supportsPushNotifications()) return false;
  const registration = await getRegistration();
  return Boolean(await registration.pushManager.getSubscription());
}
