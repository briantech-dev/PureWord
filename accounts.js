// Listener accounts on the main page: sync, follows and private prayer requests.
(() => {
  const OWNER = "pureword_owner";
  const BASE = "pureword_synced";
  const managed = (k) =>
    k === "pureword_saved_ids" || k === "pureword_progress" || k === "pureword_recent" ||
    k.startsWith("pureword_notes_") || k.startsWith("pureword_plan_");

  const parse = (text, fallback) => {
    try {
      return JSON.parse(text) ?? fallback;
    } catch {
      return fallback;
    }
  };

  function snapshot() {
    const out = {};
    Object.keys(localStorage).filter(managed).sort()
      .forEach((k) => (out[k] = localStorage.getItem(k)));
    return out;
  }

  function clearDevice() {
    Object.keys(localStorage).filter(managed).forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem(OWNER);
    localStorage.removeItem(BASE);
  }

  // Three-way merge: what changed on this device wins, otherwise keep the account's copy
  function mergeMap(base, local, cloud) {
    const out = {};
    new Set([...Object.keys(local), ...Object.keys(cloud)]).forEach((id) => {
      const v = local[id] !== base[id] ? local[id] : cloud[id];
      if (v !== undefined) out[id] = v;
    });
    return out;
  }
  const asSet = (text) => Object.fromEntries(parse(text, []).map((id) => [JSON.stringify(id), true]));
  const fromSet = (map) => JSON.stringify(Object.keys(map).map((k) => JSON.parse(k)));

  function merge(base, local, cloud, firstTime) {
    const out = {};
    const keys = new Set([...Object.keys(local), ...Object.keys(cloud)]);
    keys.forEach((k) => {
      const b = base[k], l = local[k], c = cloud[k];
      let v;
      if (k === "pureword_saved_ids") {
        v = fromSet(mergeMap(asSet(b), asSet(l), asSet(c)));
      } else if (k === "pureword_progress") {
        v = JSON.stringify(mergeMap(parse(b, {}), parse(l, {}), parse(c, {})));
      } else if (k === "pureword_recent") {
        const first = l !== b ? parse(l, []) : parse(c, []);
        const second = l !== b ? parse(c, []) : parse(l, []);
        v = JSON.stringify([...new Set([...first, ...second])].slice(0, 20));
      } else if (k.startsWith("pureword_plan_")) {
        v = fromSet(mergeMap(asSet(b), asSet(l), asSet(c)));
      } else if (firstTime && l && c && l !== c) {
        v = c + "\n" + l; // keep both sets of notes
      } else {
        v = l !== b ? l : c;
      }
      if (v !== undefined) out[k] = v;
    });
    return out;
  }

  const PW = (window.PW = { user: null, churches: new Map(), following: new Set() });
  let busy = false;

  PW.sync = async function () {
    if (!PW.user || busy) return false;
    busy = true;
    try {
      const uid = PW.user.id;
      const owner = localStorage.getItem(OWNER);
      if (owner && owner !== uid) clearDevice(); // someone else used this device
      const { data: row, error } = await db
        .from("user_data").select("data").eq("user_id", uid).maybeSingle();
      if (error) return false; // offline: never overwrite the account copy
      const base = parse(localStorage.getItem(BASE), {});
      const cloud = row?.data || {};
      const merged = merge(base, snapshot(), cloud, owner !== uid);
      const changed = JSON.stringify(merged) !== JSON.stringify(cloud);
      if (changed || !row) {
        const res = await db.from("user_data")
          .upsert({ user_id: uid, data: merged, updated_at: new Date().toISOString() });
        if (res.error) return false;
      }
      Object.entries(merged).forEach(([k, v]) => localStorage.setItem(k, v));
      localStorage.setItem(OWNER, uid);
      localStorage.setItem(BASE, JSON.stringify(merged));
      return true;
    } finally {
      busy = false;
    }
  };

  PW.signOut = async function () {
    while (busy) await new Promise((done) => setTimeout(done, 100));
    const saved = await PW.sync();
    if (!saved && !confirm("Your latest changes could not be saved to your account. Sign out anyway?")) return false;
    if (window.Push) await Push.disable(db).catch(() => {});
    PW.user = null; // stops any further sync writing the data back
    await db.auth.signOut();
    clearDevice(); // so the next person on this phone does not see your notes
    return true;
  };

  async function load() {
    const { data } = await db.auth.getSession();
    PW.user = data?.session?.user || null;
    const { data: churches } = await db.from("churches").select("*").eq("status", "approved");
    (churches || []).forEach((c) => PW.churches.set(c.id, c));
    if (!PW.user) return;
    const { data: follows } = await db.from("follows").select("church_id").eq("user_id", PW.user.id);
    (follows || []).forEach((f) => PW.following.add(f.church_id));
    await PW.sync();
  }

  PW.toggleFollow = async function (churchId) {
    if (!PW.user) {
      location.href = "account.html";
      return;
    }
    const isOn = PW.following.has(churchId);
    const { error } = isOn
      ? await db.from("follows").delete().eq("user_id", PW.user.id).eq("church_id", churchId)
      : await db.from("follows").insert([{ user_id: PW.user.id, church_id: churchId }]);
    if (error) return alert("Could not update. Check your connection and try again.");
    isOn ? PW.following.delete(churchId) : PW.following.add(churchId);
  };

  PW.sendPrayer = async function (item, message) {
    if (!PW.user) {
      location.href = "account.html";
      return false;
    }
    const { error } = await db.from("prayer_requests").insert([{
      church_id: item.church_id,
      name: PW.user.user_metadata?.name || null,
      sermon_title: item.title,
      message
    }]);
    if (error) alert("Not sent: " + error.message);
    return !error;
  };

  PW.start = function (db_) {
    db = db_;
    if (PW.started) return (PW.ready = load()); // refresh after signing in
    PW.started = true;
    PW.ready = load().catch((err) => console.warn("Account features unavailable:", err));
    setInterval(() => {
      if (PW.user && JSON.stringify(snapshot()) !== localStorage.getItem(BASE)) PW.sync();
    }, 30000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") PW.sync();
    });
    return PW.ready;
  };
  let db;
})();
