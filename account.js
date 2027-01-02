// 1. Supabase Configuration
const SB_ID = "npwtdtomqcsyesnjlmfs";
const SUPABASE_URL = "https://" + SB_ID + ".supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_VC9rSlt237zn6CaYAs0CRA_2cwnTCpN";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const $ = (id) => document.getElementById(id);
const FIELDS = ["name", "location", "description", "pastor_whatsapp", "mpesa_till", "mpesa_paybill", "mpesa_account"];
const show = (id, on) => $(id).classList.toggle("hidden", !on);
const say = (text, isError = false) => {
  $("message").style.color = isError ? "#ef4444" : "#34d399";
  $("message").textContent = text;
  if (text) $("message").scrollIntoView({ block: "nearest" });
};

let signingUp = false;
let church = null;
let recovering = location.hash.includes("type=recovery");

$("switchMode").addEventListener("click", () => {
  signingUp = !signingUp;
  $("authTitle").textContent = $("authSubmit").textContent = signingUp ? "Create account" : "Sign in";
  $("switchMode").textContent = signingUp ? "I already have an account" : "Create an account";
  $("password").autocomplete = signingUp ? "new-password" : "current-password";
  show("nameGroup", signingUp);
  say("");
});

$("authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  say("Please wait...");
  const email = $("email").value.trim();
  const password = $("password").value;
  const { data, error } = signingUp
    ? await db.auth.signUp({
        email,
        password,
        options: { data: { name: $("name").value.trim() }, emailRedirectTo: location.origin + "/account.html" }
      })
    : await db.auth.signInWithPassword({ email, password });
  if (error) return say(error.message, true);
  if (!data.session) return say("Check your email and tap the link to finish creating your account.");
  say("");
  render();
});

$("forgot").addEventListener("click", async () => {
  const email = $("email").value.trim();
  if (!email) return say("Type your email first, then tap Forgot password.", true);
  const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: location.origin + "/account.html" });
  say(error ? error.message : "If that email has an account, a reset link is on its way.", Boolean(error));
});

db.auth.onAuthStateChange((event) => {
  if (event !== "PASSWORD_RECOVERY") return;
  recovering = true;
  setTimeout(render, 0);
});

$("newPasswordForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { error } = await db.auth.updateUser({ password: $("newPassword").value });
  if (error) return say(error.message, true);
  recovering = false;
  say("Password changed.");
  render();
});

$("signOut").addEventListener("click", async () => {
  if (await PW.signOut()) location.reload();
});

function renderFollows() {
  const box = $("followList");
  const followed = [...PW.following].map((id) => PW.churches.get(id)).filter(Boolean);
  box.innerHTML = `<p class="note">${followed.length ? "Churches you follow:" : "You are not following any churches yet."}</p>`;
  followed.forEach((c) => {
    const row = document.createElement("div");
    row.className = "admin-item";
    const name = document.createElement("span");
    name.textContent = c.name;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-secondary";
    btn.textContent = "Unfollow";
    btn.onclick = async () => {
      await PW.toggleFollow(c.id);
      renderFollows();
    };
    row.append(name, btn);
    box.appendChild(row);
  });
}

function renderChurch() {
  FIELDS.forEach((f) => ($("c_" + f).value = church?.[f] || ""));
  const approved = church?.status === "approved";
  $("churchTitle").textContent = church ? "My church" : "Register your church";
  $("churchStatus").textContent = !church
    ? "Churches are reviewed before they can publish."
    : approved
      ? "Approved. You can publish sermons from your dashboard."
      : church.status === "pending"
        ? "Waiting for approval."
        : "This church is suspended. Please contact PureWord.";
  $("churchSubmit").textContent = church ? "Save church details" : "Send for approval";
  $("c_name").readOnly = Boolean(church) && church.status !== "pending";
  show("dashboardLink", approved);
}

$("churchForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const row = Object.fromEntries(FIELDS.map((f) => [f, $("c_" + f).value.trim() || null]));
  const query = church ? db.from("churches").update(row).eq("id", church.id) : db.from("churches").insert([row]);
  const { data, error } = await query.select("*").single();
  if (error) {
    return say(error.code === "23505" ? "A church with that name is already registered." : error.message, true);
  }
  church = data;
  renderChurch();
  say("Saved.");
});

let pushOn = false;
async function renderNotify() {
  pushOn = Boolean(await Push.current());
  show("notifyBtn", Push.supported());
  $("notifyBtn").textContent = pushOn ? "🔕 Turn off notifications" : "🔔 Turn on notifications";
}
$("notifyBtn").addEventListener("click", async () => {
  $("notifyBtn").disabled = true;
  try {
    pushOn ? await Push.disable(db) : await Push.enable(db);
    say("");
  } catch (err) {
    say(err.message, true);
  }
  $("notifyBtn").disabled = false;
  renderNotify();
});

async function render() {
  await PW.start(db);
  show("newPasswordSection", recovering);
  show("authSection", !recovering && !PW.user);
  show("accountSection", !recovering && Boolean(PW.user));
  if (recovering || !PW.user) return;
  $("hello").textContent = `Hello ${PW.user.user_metadata?.name || PW.user.email}`;
  const { data } = await db.from("churches").select("*").eq("owner_id", PW.user.id).maybeSingle();
  church = data;
  renderFollows();
  renderChurch();
  renderNotify();
}

render();
