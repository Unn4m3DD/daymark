self.addEventListener("install", (e) => e.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  const p = e.data.json();
  if (p.test) {
    e.waitUntil(
      self.registration.showNotification(p.title, {
        body: p.message,
        tag: p.tag,
        data: p,
        icon: "/192.png",
      }),
    );
    return;
  }
  if (p.close) {
    e.waitUntil(
      self.registration
        .getNotifications({ tag: p.close })
        .then((list) => list.forEach((n) => n.close())),
    );
    return;
  }
  const options = p.check
    ? [
        ["confirm", "Confirm"],
        ["skip", "Skip"],
      ]
    : [
        ["snooze", "Snooze 5m"],
        ["skip", "Skip"],
        ...(p.extend ? [["extend", "Extend previous 10m"]] : []),
      ];
  e.waitUntil(
    self.registration.showNotification(p.title, {
      body: p.message,
      tag: p.tag,
      data: p,
      icon: "/192.png",
      actions: options.map(([action, title]) => ({ action, title })),
    }),
  );
});
async function answer(n, action) {
  if (n.data.test) return;
  const response = await fetch("/api/action", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: n.data.token, action }),
  });
  if (!response.ok) throw Error("Action failed");
}
self.addEventListener("notificationclose", (e) =>
  e.waitUntil(answer(e.notification, "dismiss")),
);
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    (async () => {
      try {
        await answer(e.notification, e.action || "dismiss");
        if (e.action) return;
      } catch {}
      const tabs = await self.clients.matchAll({ type: "window" });
      if (tabs.length) {
        tabs[0].postMessage(e.notification.data);
        return tabs[0].focus();
      }
      return self.clients.openWindow("/");
    })(),
  );
});
