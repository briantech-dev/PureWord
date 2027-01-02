// Sends phone notifications to a church's followers.
// Secrets come from Vercel > Settings > Environment Variables. Never put them in code.
const webpush = require("web-push");

const SUPABASE_URL = "https://npwtdtomqcsyesnjlmfs.supabase.co";
const ANON = "sb_publishable_VC9rSlt237zn6CaYAs0CRA_2cwnTCpN"; // public key
const PUSH_HOST = /^https:\/\/(fcm\.googleapis\.com|web\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)\//;

module.exports = async (req, res) => {
  const reply = (code, body) => {
    res.statusCode = code;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(body));
  };
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, SUPABASE_SERVICE_ROLE_KEY: SERVICE } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !SERVICE) return reply(503, { error: "Notifications are not set up yet." });
  if (req.method === "GET") return reply(200, { publicKey: VAPID_PUBLIC_KEY });
  if (req.method !== "POST") return reply(405, { error: "Not allowed" });

  const token = (req.headers.authorization || "").replace(/^Bearer /, "");
  const call = async (path, key, bearer, options = {}) => {
    const headers = { apikey: key, "Content-Type": "application/json", ...options.headers };
    // New style secret keys (sb_...) go in apikey only
    if (bearer && !bearer.startsWith("sb_")) headers.Authorization = `Bearer ${bearer}`;
    const r = await fetch(SUPABASE_URL + path, { ...options, headers });
    const text = await r.text();
    return { ok: r.ok, status: r.status, data: text ? JSON.parse(text) : null };
  };

  try {
    if (!token) return reply(401, { error: "Please sign in." });
    const user = await call("/auth/v1/user", ANON, token);
    if (!user.ok) return reply(401, { error: "Please sign in." });

    // The caller must own an approved church
    const mine = await call(`/rest/v1/churches?owner_id=eq.${user.data.id}&status=eq.approved&select=*`, ANON, token);
    const church = mine.data?.[0];
    if (!church) return reply(403, { error: "Only approved churches can send notifications." });

    // The message is built from the database, not from whatever the browser sends
    const { type, sermonId } = req.body || {};
    let message, ref;
    if (type === "live" && church.is_live) {
      // one live alert every 3 hours at most
      ref = "live-" + Math.floor(Date.now() / (3 * 3600 * 1000));
      message = { title: `🔴 ${church.name} is live`, body: church.live_title || "Join the service now.", url: "/" };
    } else if (type === "sermon" && /^[\w-]{1,64}$/.test(String(sermonId))) {
      const found = await call(`/rest/v1/sermons?id=eq.${sermonId}&church_id=eq.${church.id}&select=title,speaker`, SERVICE, SERVICE);
      const sermon = found.data?.[0];
      if (!sermon) return reply(404, { error: "Sermon not found." });
      ref = "sermon-" + sermonId;
      message = { title: `New from ${church.name}`, body: `${sermon.title} (${sermon.speaker})`, url: `/?sermon=${sermonId}` };
    } else {
      return reply(400, { error: "Nothing to announce." });
    }

    const logged = await call("/rest/v1/notify_log", SERVICE, SERVICE, {
      method: "POST",
      body: JSON.stringify({ church_id: church.id, ref })
    });
    if (logged.status === 409) return reply(200, { sent: 0, note: "Already announced." });
    if (!logged.ok) return reply(500, { error: "Could not send." });

    const subs = await call("/rest/v1/rpc/follower_subscriptions", SERVICE, SERVICE, {
      method: "POST",
      body: JSON.stringify({ cid: church.id })
    });
    if (!subs.ok) return reply(500, { error: "Could not send." });

    webpush.setVapidDetails("https://pureword.vercel.app", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    const list = subs.data.filter((s) => PUSH_HOST.test(s.endpoint));
    let sent = 0;
    for (let i = 0; i < list.length; i += 50) {
      await Promise.all(list.slice(i, i + 50).map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify(message),
            { TTL: type === "live" ? 3600 : 86400, timeout: 5000 }
          );
          sent++;
        } catch (err) {
          if (err.statusCode === 404 || err.statusCode === 410) {
            await call(`/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(s.endpoint)}`, SERVICE, SERVICE, { method: "DELETE" });
          }
        }
      }));
    }
    reply(200, { sent });
  } catch (err) {
    console.error(err);
    reply(500, { error: "Could not send." });
  }
};
