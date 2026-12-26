// Replace with your Supabase Project URL and Anon Public Key
const SUPABASE_URL = " https://npwtdtomqcsyesnjlmfs.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_VC9rSlt237zn6CaYAs0CRA_2cwnTCpN";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Sections & Buttons
const loginSection = document.getElementById("loginSection");
const dashboardSection = document.getElementById("dashboardSection");
const logoutBtn = document.getElementById("logoutBtn");

// 1. Check Auth State on Load
async function checkSession() {
  const { data: { session } } = await db.auth.getSession();
  if (session) {
    loginSection.classList.add("hidden");
    dashboardSection.classList.remove("hidden");
    logoutBtn.classList.remove("hidden");
    loadLiveSettings();
    loadAdminSermons();
  } else {
    loginSection.classList.remove("hidden");
    dashboardSection.classList.add("hidden");
    logoutBtn.classList.add("hidden");
  }
}

// 2. Login Handler
document.getElementById("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("loginEmail").value;
  const password = document.getElementById("loginPassword").value;
  const statusEl = document.getElementById("loginStatus");

  statusEl.textContent = "Signing in...";
  const { error } = await db.auth.signInWithPassword({ email, password });

  if (error) {
    statusEl.textContent = error.message;
  } else {
    statusEl.textContent = "";
    checkSession();
  }
});

// 3. Logout Handler
logoutBtn.addEventListener("click", async () => {
  await db.auth.signOut();
  checkSession();
});

// 4. Load & Update Live Stream Settings
async function loadLiveSettings() {
  const { data } = await db.from("live_stream").select("*").eq("id", 1).single();
  if (data) {
    document.getElementById("liveIsActive").checked = data.is_live;
    document.getElementById("liveTitle").value = data.title || "";
    document.getElementById("liveSpeaker").value = data.speaker || "";
    document.getElementById("liveScripture").value = data.scripture || "";
    document.getElementById("liveUrl").value = data.stream_url || "";
  }
}

document.getElementById("liveForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const statusEl = document.getElementById("liveStatus");
  statusEl.textContent = "Updating live stream...";

  const { error } = await db
    .from("live_stream")
    .update({
      is_live: document.getElementById("liveIsActive").checked,
      title: document.getElementById("liveTitle").value,
      speaker: document.getElementById("liveSpeaker").value,
      scripture: document.getElementById("liveScripture").value,
      stream_url: document.getElementById("liveUrl").value
    })
    .eq("id", 1);

  if (error) {
    statusEl.style.color = "#ef4444";
    statusEl.textContent = "Error: " + error.message;
  } else {
    statusEl.style.color = "#38bdf8";
    statusEl.textContent = "Live stream settings saved!";
  }
});

// 5. Publish New Sermon
document.getElementById("sermonForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const statusEl = document.getElementById("sermonStatus");
  statusEl.textContent = "Publishing sermon...";

  const { error } = await db.from("sermons").insert([
    {
      title: document.getElementById("sermonTitle").value,
      speaker: document.getElementById("sermonSpeaker").value,
      scripture: document.getElementById("sermonScripture").value,
      category: document.getElementById("sermonCategory").value,
      duration: document.getElementById("sermonDuration").value || "40:00",
      stream_url: document.getElementById("sermonUrl").value,
      thumbnail_url: document.getElementById("sermonThumb").value || null,
      description: document.getElementById("sermonDesc").value,
      is_short: document.getElementById("sermonIsShort").checked
    }
  ]);

  if (error) {
    statusEl.style.color = "#ef4444";
    statusEl.textContent = "Error: " + error.message;
  } else {
    statusEl.style.color = "#38bdf8";
    statusEl.textContent = "Sermon published to library!";
    document.getElementById("sermonForm").reset();
    loadAdminSermons();
  }
});

// 6. List & Delete Sermons
async function loadAdminSermons() {
  const listEl = document.getElementById("adminSermonList");
  const { data } = await db
    .from("sermons")
    .select("id, title, speaker, sermon_date")
    .order("created_at", { ascending: false });

  if (!data || data.length === 0) {
    listEl.innerHTML = `<p style="color: var(--text-muted);">No sermons in library yet.</p>`;
    return;
  }

  listEl.innerHTML = "";
  data.forEach((item) => {
    const row = document.createElement("div");
    row.className = "manage-item";
    row.innerHTML = `
      <div>
        <strong>${item.title}</strong>
        <div style="font-size: 0.85rem; color: var(--text-muted);">${item.speaker} • ${item.sermon_date}</div>
      </div>
      <button class="btn-danger" data-id="${item.id}">Delete</button>
    `;
    row.querySelector("button").addEventListener("click", async () => {
      if (confirm(`Delete "${item.title}"?`)) {
        await db.from("sermons").delete().eq("id", item.id);
        loadAdminSermons();
      }
    });
    listEl.appendChild(row);
  });
}

checkSession();
loadAdminSermons();