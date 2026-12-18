/* ESSAIM — toucher une notification ramène dans l'appli. */
self.addEventListener("notificationclick", (e) => {
  const tag = e.notification.tag || "";
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if ("focus" in c) {
        // L'appli ouvre la bonne conversation (fil du groupe, chat de l'événement, MEDIC…).
        c.postMessage({ essaimOpen: tag });
        return c.focus();
      }
      return self.clients.openWindow("/?ouvrir=" + encodeURIComponent(tag));
    }),
  );
});

/* Notification « appli fermée » envoyée par le serveur ESSAIM (contenu générique, chiffré en route). */
self.addEventListener("push", (e) => {
  let d = { t: "ESSAIM", b: "Nouvelle activité dans un de tes groupes.", tag: "groupe" };
  try {
    if (e.data) d = Object.assign(d, e.data.json());
  } catch (err) {
    /* contenu illisible : on garde le texte générique */
  }
  e.waitUntil(
    self.registration.showNotification(d.t, {
      body: d.b,
      tag: "essaim-" + d.tag,
      renotify: true,
      icon: "/icon-192.png",
      badge: "/favicon.svg",
      requireInteraction: d.tag === "medic" || d.tag === "ping",
      vibrate: d.tag === "medic" || d.tag === "ping" ? [400, 120, 400, 120, 400, 120, 400] : [120, 60, 120],
      data: { url: "/" },
    }),
  );
});
