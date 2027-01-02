// 1. Supabase Configuration
const SB_ID = "npwtdtomqcsyesnjlmfs";
const SUPABASE_URL = "https://" + SB_ID + ".supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_VC9rSlt237zn6CaYAs0CRA_2cwnTCpN";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const $ = (id) => document.getElementById(id);
const value = (id) => $(id).value.trim();

// Form field -> database column
const FIELDS = {
  sermonTitle: "title",
  sermonSpeaker: "speaker",
  sermonScripture: "scripture",
  sermonDuration: "duration",
  sermonUrl: "stream_url",
  sermonAudio: "audio_url",
  sermonThumb: "thumbnail_url",
  sermonDesc: "description",
  sermonSeries: "series_name",
  sermonPaybill: "mpesa_paybill",
  sermonAccount: "mpesa_account",
  sermonTill: "mpesa_till",
  sermonPastorWa: "pastor_whatsapp"
};
const NULLABLE = [
  "audio_url",
  "thumbnail_url",
  "series_name",
  "mpesa_paybill",
  "mpesa_account",
  "mpesa_till",
  "pastor_whatsapp"
];

let editingId = null;
let isAdmin = false;
let myChurch = null;

function esc(text) {
  return String(text ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

function showStatus(id, message, isError = false) {
  $(id).style.color = isError ? "#ef4444" : "#38bdf8";
  $(id).textContent = message;
}

// 2. Sign in / out
// The database enforces these roles. This only decides what to show.
async function showDashboard(user) {
  $("loginSection").classList.toggle("hidden", Boolean(user));
  $("logoutBtn").classList.toggle("hidden", !user);
  $("dashboardSection").classList.add("hidden");
  $("noAccess").classList.add("hidden");
  if (!user) return;

  isAdmin = (await db.rpc("is_admin")).data === true;
  if (!isAdmin) {
    const { data } = await db.from("churches").select("*").eq("owner_id", user.id).maybeSingle();
    myChurch = data?.status === "approved" ? data : null;
    if (!myChurch) return $("noAccess").classList.remove("hidden");
  }
  document.querySelectorAll(".admin-only").forEach((el) => el.classList.toggle("hidden", !isAdmin));
  document.querySelectorAll(".church-only").forEach((el) => el.classList.toggle("hidden", isAdmin));
  $("dashboardSection").classList.remove("hidden");
  if (isAdmin) {
    loadLiveSettings();
    loadChurches();
  } else {
    loadPrayers();
    fillChurchLive();
  }
  loadAdminSermons();
  loadOwn("events", "eventList");
  loadOwn("reading_plans", "planList");
}

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  showStatus("loginStatus", "Signing in...");
  const { data, error } = await db.auth.signInWithPassword({
    email: value("loginEmail"),
    password: $("loginPassword").value
  });
  if (error) return showStatus("loginStatus", error.message, true);
  showStatus("loginStatus", "");
  showDashboard(data.user);
});

$("logoutBtn").addEventListener("click", async () => {
  // Same sign-out as the listener page, so personal data leaves this device
  await PW.start(db);
  if (await PW.signOut()) location.reload();
});

// 3. Live stream + next service
function toLocalInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

async function loadLiveSettings() {
  const { data } = await db.from("live_stream").select("*").eq("id", 1).single();
  if (!data) return;
  $("liveIsActive").checked = Boolean(data.is_live);
  $("liveTitle").value = data.title || "";
  $("liveSpeaker").value = data.speaker || "";
  $("liveScripture").value = data.scripture || "";
  $("liveUrl").value = data.stream_url || "";
  $("liveNext").value = toLocalInput(data.next_service_at);
}

$("liveForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  showStatus("liveStatus", "Saving live settings...");
  const next = $("liveNext").value;
  const { data, error } = await db
    .from("live_stream")
    .update({
      is_live: $("liveIsActive").checked,
      title: value("liveTitle"),
      speaker: value("liveSpeaker"),
      scripture: value("liveScripture"),
      stream_url: value("liveUrl"),
      next_service_at: next ? new Date(next).toISOString() : null,
      updated_at: new Date().toISOString()
    })
    .eq("id", 1)
    .select("id");
  if (error) return showStatus("liveStatus", "Error: " + error.message, true);
  if (!data?.length) return showStatus("liveStatus", "Not saved. You do not have permission.", true);
  showStatus("liveStatus", "Live stream settings saved!");
});

// Church's own live stream
function fillChurchLive() {
  $("chIsLive").checked = Boolean(myChurch.is_live);
  $("chTitle").value = myChurch.live_title || "";
  $("chUrl").value = myChurch.live_url || "";
  $("chNext").value = toLocalInput(myChurch.next_service_at);
}

$("churchLiveForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const url = value("chUrl");
  const isLive = $("chIsLive").checked;
  if (isLive && !url) return showStatus("chStatus", "Add the stream link before going live.", true);
  if (url && !url.startsWith("https://")) return showStatus("chStatus", "The link must start with https://", true);
  const next = $("chNext").value;
  const { data, error } = await db.from("churches").update({
    is_live: isLive,
    live_title: value("chTitle") || null,
    live_url: url || null,
    next_service_at: next ? new Date(next).toISOString() : null
  }).eq("id", myChurch.id).select("*").single();
  if (error) return showStatus("chStatus", "Error: " + error.message, true);
  myChurch = data;
  showStatus("chStatus", isLive ? "You are live on PureWord." : "Saved.");
  if (isLive) showStatus("chStatus", "You are live on PureWord. " + (await announce({ type: "live" })));
});

// 4. Publish and edit sermons
function toggleOtherCategory() {
  const isOther = $("sermonCategory").value === "Other";
  $("otherCategoryGroup").style.display = isOther ? "block" : "none";
  $("otherCategoryInput").required = isOther;
  if (!isOther) $("otherCategoryInput").value = "";
}
$("sermonCategory").addEventListener("change", toggleOtherCategory);

// Selects a value, adding it as an option if the list does not have it
function selectValue(select, wanted) {
  if (![...select.options].some((o) => o.value === wanted)) {
    select.add(new Option(wanted, wanted));
  }
  select.value = wanted;
}

function resetSermonForm() {
  editingId = null;
  $("sermonForm").reset();
  toggleOtherCategory();
  $("sermonFormTitle").textContent = "➕ Publish New Sermon";
  $("sermonSubmitBtn").textContent = "Publish to Library";
  $("cancelEditBtn").classList.add("hidden");
}

function startEdit(item) {
  resetSermonForm();
  editingId = item.id;
  Object.entries(FIELDS).forEach(([id, column]) => ($(id).value = item[column] ?? ""));
  $("sermonSeriesPart").value = item.series_part ?? "";
  $("sermonIsShort").checked = Boolean(item.is_short);
  selectValue($("sermonLanguage"), item.language || "English");
  if (item.category) selectValue($("sermonCategory"), item.category);
  toggleOtherCategory();
  $("sermonFormTitle").textContent = "✏️ Edit Sermon";
  $("sermonSubmitBtn").textContent = "Save Changes";
  $("cancelEditBtn").classList.remove("hidden");
  showStatus("sermonStatus", "");
  $("sermonForm").scrollIntoView({ behavior: "smooth" });
}

$("cancelEditBtn").addEventListener("click", resetSermonForm);

$("sermonForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  let category = $("sermonCategory").value;
  if (category === "Other") category = value("otherCategoryInput");
  if (!category) return showStatus("sermonStatus", "Please choose a category.", true);

  const row = { category, language: $("sermonLanguage").value };
  Object.entries(FIELDS).forEach(([id, column]) => {
    const text = value(id);
    row[column] = NULLABLE.includes(column) ? text || null : text;
  });
  row.duration = row.duration || "40:00";
  const part = value("sermonSeriesPart");
  row.series_part = row.series_name && part ? parseInt(part, 10) : null;
  row.is_short = $("sermonIsShort").checked;

  const wasEditing = editingId !== null;
  showStatus("sermonStatus", wasEditing ? "Saving changes..." : "Publishing sermon...");
  if (!wasEditing && myChurch) row.church_id = myChurch.id;
  const query = wasEditing
    ? db.from("sermons").update(row).eq("id", editingId)
    : db.from("sermons").insert([row]);
  const { data, error } = await query.select("id");

  if (error) return showStatus("sermonStatus", "Error: " + error.message, true);
  if (!data?.length) return showStatus("sermonStatus", "Not saved. You do not have permission.", true);
  resetSermonForm();
  showStatus("sermonStatus", wasEditing ? "Changes saved!" : "Sermon published to library!");
  loadAdminSermons();
  if (!wasEditing && myChurch) {
    const note = await announce({ type: "sermon", sermonId: data[0].id });
    showStatus("sermonStatus", "Sermon published to library! " + note);
  }
});

// 5. List, play counts, edit and delete
async function loadAdminSermons() {
  const listEl = $("adminSermonList");
  let request = db.from("sermons").select("*");
  if (myChurch) request = request.eq("church_id", myChurch.id);
  const { data, error } = await request.order("created_at", { ascending: false });

  if (error) {
    listEl.innerHTML = `<p style="color:#ef4444;">Could not load: ${esc(error.message)}</p>`;
    return;
  }

  const series = [...new Set(data.map((s) => s.series_name).filter(Boolean))];
  $("existingSeriesList").innerHTML = series.map((n) => `<option value="${esc(n)}">`).join("");

  if (data.length === 0) {
    listEl.innerHTML = `<p style="color: var(--text-muted);">No sermons in library yet.</p>`;
    return;
  }

  const total = data.reduce((sum, s) => sum + (s.plays || 0), 0);
  listEl.innerHTML = `<p style="color: var(--text-muted);">${data.length} sermons • ${total} total plays</p>`;

  data.forEach((item) => {
    const row = document.createElement("div");
    row.className = "manage-item";
    const meta = [
      item.speaker,
      item.series_name &&
        `📚 ${item.series_name}${item.series_part ? ` (Pt. ${item.series_part})` : ""}`,
      item.category,
      item.language,
      item.sermon_date,
      `▶ ${item.plays || 0} plays`
    ]
      .filter(Boolean)
      .join(" • ");

    row.innerHTML = `
      <div>
        <strong>${esc(item.title)}</strong>
        <div style="font-size: 0.85rem; color: var(--text-muted);">${esc(meta)}</div>
      </div>
      <div style="display:flex; gap:6px;">
        <button type="button" class="btn-secondary edit-btn">Edit</button>
        <button type="button" class="btn-danger">Delete</button>
      </div>
    `;
    row.querySelector(".edit-btn").addEventListener("click", () => startEdit(item));
    row.querySelector(".btn-danger").addEventListener("click", async () => {
      if (!confirm(`Delete "${item.title}"?`)) return;
      const res = await db.from("sermons").delete().eq("id", item.id).select("id");
      if (res.error || !res.data?.length) {
        alert("Not deleted: " + (res.error?.message || "you do not have permission."));
      }
      if (editingId === item.id) resetSermonForm();
      loadAdminSermons();
    });
    listEl.appendChild(row);
  });
}

// 6. Church approvals (platform admin)
async function loadChurches() {
  const box = $("churchList");
  const { data, error } = await db.from("churches").select("*").order("created_at", { ascending: false });
  if (error) return (box.textContent = "Could not load: " + error.message);
  const contacts = (await db.rpc("church_contacts")).data || [];
  box.innerHTML = data.length ? "" : `<p style="color: var(--text-muted);">No churches have registered yet.</p>`;
  data.forEach((church) => {
    const email = contacts.find((c) => c.church_id === church.id)?.email;
    const giving = church.mpesa_till
      ? `Till ${church.mpesa_till}`
      : church.mpesa_paybill && `Paybill ${church.mpesa_paybill}`;
    const meta = [church.status.toUpperCase(), church.location, email, giving, church.pastor_whatsapp]
      .filter(Boolean).join(" • ");
    const next = church.status === "approved" ? "suspended" : "approved";
    const row = document.createElement("div");
    row.className = "manage-item";
    row.innerHTML = `<div><strong>${esc(church.name)}</strong>
        <div style="font-size:0.85rem; color:var(--text-muted);">${esc(meta)}</div>
        <div style="font-size:0.85rem;">${esc(church.description)}</div></div>
      <button type="button" class="${next === "approved" ? "btn-secondary" : "btn-danger"}">${next === "approved" ? "Approve" : "Suspend"}</button>`;
    row.querySelector("button").addEventListener("click", async () => {
      if (!confirm(`${next === "approved" ? "Approve" : "Suspend"} "${church.name}"?`)) return;
      const res = await db.from("churches").update({ status: next }).eq("id", church.id).select("id");
      if (res.error || !res.data?.length) alert("Not saved: " + (res.error?.message || "no permission."));
      loadChurches();
    });
    box.appendChild(row);
  });
}

// 7. Prayer inbox (church accounts)
async function loadPrayers() {
  const box = $("prayerList");
  const { data, error } = await db.from("prayer_requests").select("*")
    .eq("church_id", myChurch.id).order("created_at", { ascending: false });
  if (error) return (box.textContent = "Could not load: " + error.message);
  box.innerHTML = data.length ? "" : `<p style="color: var(--text-muted);">No prayer requests yet.</p>`;
  data.forEach((p) => {
    const row = document.createElement("div");
    row.className = "manage-item";
    const meta = [p.name || "A listener", p.sermon_title, new Date(p.created_at).toLocaleDateString()]
      .filter(Boolean).join(" • ");
    row.innerHTML = `<div style="${p.prayed ? "opacity:0.6;" : ""}">${esc(p.message)}
        <div style="font-size:0.85rem; color:var(--text-muted);">${esc(meta)}</div></div>
      <div style="display:flex; gap:6px;">
        <button type="button" class="btn-secondary">${p.prayed ? "✓ Prayed" : "Mark prayed"}</button>
        <button type="button" class="btn-danger">Delete</button>
      </div>`;
    row.querySelector(".btn-secondary").addEventListener("click", async () => {
      await db.from("prayer_requests").update({ prayed: !p.prayed }).eq("id", p.id);
      loadPrayers();
    });
    row.querySelector(".btn-danger").addEventListener("click", async () => {
      if (!confirm("Delete this request?")) return;
      await db.from("prayer_requests").delete().eq("id", p.id);
      loadPrayers();
    });
    box.appendChild(row);
  });
}

// 8. Notifications, events and reading plans
async function announce(body) {
  try {
    const { data } = await db.auth.getSession();
    const res = await fetch("/api/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + data.session.access_token },
      body: JSON.stringify(body)
    });
    const out = await res.json();
    if (!res.ok) return "Notifications not sent: " + out.error;
    return out.note || `Notifications sent: ${out.sent}.`;
  } catch {
    return "Notifications not sent.";
  }
}

async function loadOwn(table, boxId) {
  const box = $(boxId);
  let request = db.from(table).select("*");
  if (myChurch) request = request.eq("church_id", myChurch.id);
  const { data, error } = await request.order("created_at", { ascending: false });
  if (error) return (box.textContent = "Could not load: " + error.message);
  box.innerHTML = "";
  data.forEach((item) => {
    const row = document.createElement("div");
    row.className = "manage-item";
    const when = item.starts_at ? new Date(item.starts_at).toLocaleString() : `${item.days.length} days`;
    row.innerHTML = `<div><strong>${esc(item.title)}</strong>
        <div style="font-size:0.85rem; color:var(--text-muted);">${esc(when)}</div></div>
      <button type="button" class="btn-danger">Delete</button>`;
    row.querySelector("button").addEventListener("click", async () => {
      if (!confirm(`Delete "${item.title}"?`)) return;
      const res = await db.from(table).delete().eq("id", item.id).select("id");
      if (res.error || !res.data?.length) alert("Not deleted.");
      loadOwn(table, boxId);
    });
    box.appendChild(row);
  });
}

async function addOwn(form, table, row, statusId, boxId) {
  if (myChurch) row.church_id = myChurch.id;
  const { error } = await db.from(table).insert([row]);
  if (error) return showStatus(statusId, "Error: " + error.message, true);
  form.reset();
  showStatus(statusId, "Added!");
  loadOwn(table, boxId);
}

$("eventForm").addEventListener("submit", (e) => {
  e.preventDefault();
  addOwn(e.target, "events", {
    title: value("evTitle"),
    kind: $("evKind").value,
    starts_at: new Date($("evStart").value).toISOString(),
    location: value("evPlace") || null,
    details: value("evDetails") || null
  }, "evStatus", "eventList");
});

$("planForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const days = value("planDays").split("\n").map((line) => {
    const [ref, note, link] = line.split("|").map((part) => part.trim());
    const sermon = link?.match(/(?:\/s\/|sermon=)([\w-]+)/)?.[1];
    return ref ? { ref, note: note || "", sermon: sermon || null } : null;
  }).filter(Boolean);
  if (!days.length) return showStatus("planStatus", "Add at least one passage.", true);
  addOwn(e.target, "reading_plans", {
    title: value("planTitle"), description: value("planDesc") || null, days
  }, "planStatus", "planList");
});

// Start
db.auth.getSession().then(({ data }) => showDashboard(data?.session?.user));
