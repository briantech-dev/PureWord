// 1. Supabase Configuration
const SB_ID = "npwtdtomqcsyesnjlmfs";
const SUPABASE_URL = "https://" + SB_ID + ".supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_VC9rSlt237zn6CaYAs0CRA_2cwnTCpN";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const list = document.getElementById("list");
const isPlans = location.pathname.includes("plans");

const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text; // textContent keeps database text harmless
  return node;
};
const empty = (text) => list.replaceChildren(el("p", "note", text));

async function churchNames() {
  const { data } = await db.from("churches").select("id,name").eq("status", "approved");
  return new Map((data || []).map((c) => [c.id, c.name]));
}

async function showEvents() {
  const since = new Date(Date.now() - 6 * 3600 * 1000).toISOString();
  const [{ data, error }, names] = await Promise.all([
    db.from("events").select("*").gte("starts_at", since).order("starts_at", { ascending: true }),
    churchNames()
  ]);
  if (error) return empty("Could not load. Check your connection.");
  if (!data.length) return empty("No upcoming events yet.");
  list.replaceChildren();
  data.forEach((ev) => {
    const card = el("article", "admin-card user-content");
    const when = new Date(ev.starts_at).toLocaleString([], {
      weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit"
    });
    card.append(el("span", "tag", ev.kind), el("h3", "", ev.title), el("p", "", "🗓 " + when));
    if (ev.location) card.append(el("p", "", "📍 " + ev.location));
    card.append(el("p", "note", names.get(ev.church_id) || "PureWord"));
    if (ev.details) card.append(el("p", "", ev.details));
    const share = el("a", "btn-secondary", "📲 WhatsApp");
    share.href = "https://wa.me/?text=" + encodeURIComponent(`${ev.title}\n${when}\n${ev.location || ""}\n${location.origin}/events.html`);
    share.target = "_blank";
    share.rel = "noopener";
    card.append(share);
    list.append(card);
  });
}

const doneKey = (id) => "pureword_plan_" + id;
const readDone = (id) => {
  try {
    return new Set(JSON.parse(localStorage.getItem(doneKey(id))) || []);
  } catch {
    return new Set();
  }
};

async function showPassage(ref, box) {
  box.textContent = "Loading...";
  try {
    const res = await fetch("https://bible-api.com/" + encodeURIComponent(ref) + "?translation=web");
    const data = await res.json();
    box.textContent = data.text ? `${data.text.trim()}\n— ${data.reference} (WEB)` : "Passage preview unavailable.";
  } catch {
    box.textContent = "Could not load the passage. Check your connection.";
  }
}

function showPlan(plan, plans, names) {
  const done = readDone(plan.id);
  const back = el("button", "btn-secondary", "← All plans");
  back.onclick = () => showPlanList(plans, names);
  const count = el("p", "note");
  const update = () => (count.textContent = `✓ ${done.size} / ${plan.days.length}`);
  list.replaceChildren(back, el("h3", "user-content", plan.title), count);
  update();
  plan.days.forEach((day, i) => {
    const card = el("div", "admin-card user-content");
    const label = el("label", "checkbox-row");
    const check = el("input");
    check.type = "checkbox";
    check.checked = done.has(i);
    check.onchange = () => {
      check.checked ? done.add(i) : done.delete(i);
      localStorage.setItem(doneKey(plan.id), JSON.stringify([...done]));
      update();
    };
    label.append(check, el("strong", "", `${i + 1}. ${day.ref}`));
    card.append(label);
    if (day.note) card.append(el("p", "", day.note));
    const passage = el("p", "passage");
    const read = el("button", "btn-secondary", "Read passage");
    read.onclick = () => showPassage(day.ref, passage);
    card.append(read);
    if (day.sermon) {
      const watch = el("a", "btn-secondary", "Watch sermon");
      watch.href = "/?sermon=" + encodeURIComponent(day.sermon);
      card.append(watch);
    }
    card.append(passage);
    list.append(card);
  });
}

function showPlanList(plans, names) {
  if (!plans.length) return empty("No reading plans yet.");
  list.replaceChildren();
  plans.forEach((plan) => {
    const card = el("button", "admin-card plan-card user-content");
    card.type = "button";
    card.append(
      el("h3", "", plan.title),
      el("p", "", plan.description || ""),
      el("p", "note", `${names.get(plan.church_id) || "PureWord"} • ✓ ${readDone(plan.id).size} / ${plan.days.length}`)
    );
    card.onclick = () => showPlan(plan, plans, names);
    list.append(card);
  });
}

async function showPlans() {
  // Signed-in listeners get their progress from their account first
  await PW.start(db);
  const [{ data, error }, names] = await Promise.all([
    db.from("reading_plans").select("*").order("created_at", { ascending: false }),
    churchNames()
  ]);
  if (error) return empty("Could not load. Check your connection.");
  showPlanList(data, names);
}

isPlans ? showPlans() : showEvents();
