self.addEventListener("push", (event) => {
  let reminder = {};
  try {
    reminder = event.data ? event.data.json() : {};
  } catch {
    reminder = { body: event.data ? event.data.text() : "A CRM follow-up is due." };
  }

  const title = reminder.title || "Ironsight reminder";
  const options = {
    body: reminder.body || "A CRM follow-up is due.",
    icon: "/pwa-icon.svg",
    badge: "/pwa-icon.svg",
    tag: reminder.tag || undefined,
    data: { url: reminder.url || "/crm" },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destination = new URL(event.notification.data?.url || "/crm", self.location.origin).href;

  event.waitUntil((async () => {
    const openClients = await clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = openClients.find((client) => client.url === destination);
    if (existing) return existing.focus();
    return clients.openWindow(destination);
  })());
});
