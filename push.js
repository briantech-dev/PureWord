// Turning phone notifications on and off (used on the account page)
const Push = {
  supported: () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,

  async current() {
    if (!Push.supported()) return null;
    const reg = await navigator.serviceWorker.getRegistration();
    return reg ? reg.pushManager.getSubscription() : null;
  },

  async enable(db) {
    const res = await fetch("/api/notify");
    if (!res.ok) throw new Error("Notifications are not set up yet.");
    const { publicKey } = await res.json();
    if ((await Notification.requestPermission()) !== "granted") {
      throw new Error("Notifications are blocked. Allow them in your browser settings.");
    }
    await navigator.serviceWorker.register("/sw.js");
    const reg = await navigator.serviceWorker.ready;
    const raw = atob(publicKey.replace(/-/g, "+").replace(/_/g, "/"));
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0))
    });
    const { endpoint, keys } = sub.toJSON();
    const { error } = await db.from("push_subscriptions")
      .upsert({ endpoint, p256dh: keys.p256dh, auth: keys.auth });
    if (error) {
      await sub.unsubscribe();
      throw new Error(error.message);
    }
  },

  async disable(db) {
    const sub = await Push.current();
    if (!sub) return;
    await db.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe();
  }
};
