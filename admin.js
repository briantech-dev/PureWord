// 1. Supabase Configuration
const SB_ID = "npwtdtomqcsyesnjlmfs";
const SUPABASE_URL = "https://" + SB_ID + ".supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_VC9rSlt237zn6CaYAs0CRA_2cwnTCpN";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Locate the 3 main panels & forms directly from the DOM structure
const allForms = Array.from(document.querySelectorAll("form"));
const loginForm = document.getElementById("loginForm") || allForms[0] || null;
const liveForm = document.getElementById("liveForm") || allForms[1] || null;
const sermonForm = document.getElementById("sermonForm") || allForms[2] || null;

// Locate Login card & Dashboard container safely
const authSection =
  document.getElementById("authSection") ||
  document.getElementById("loginSection") ||
  (loginForm ? loginForm.closest("section, .card, .admin-card, div") : null);

const dashboardSection =
  document.getElementById("dashboardSection") ||
  document.getElementById("adminDashboard") ||
  (liveForm ? liveForm.parentElement : null);

const logoutBtn =
  document.getElementById("logoutBtn") ||
  Array.from(document.querySelectorAll("button, a")).find(
    (el) => el.textContent.trim().toLowerCase() === "logout"
  );

// Create/locate a visible login status message box inside loginForm
let loginError =
  document.getElementById("loginError") ||
  document.getElementById("authError");

if (!loginError && loginForm) {
  loginError = document.createElement("p");
  loginError.id = "loginError";
  loginError.style.cssText = "color: #ef4444; margin-top: 10px; font-size: 0.9rem;";
  loginForm.appendChild(loginError);
}

// Helper to toggle visibility whether your CSS uses .hidden or inline display
function setVisible(el, show) {
  if (!el) return;
  if (show) {
    el.classList.remove("hidden");
    el.style.display = "";
  } else {
    el.classList.add("hidden");
    el.style.display = "none";
  }
}

// 2. Check Auth State on Load
async function checkSession() {
  const { data } = await db.auth.getSession();
  if (data && data.session) {
    showDashboard();
  } else {
    setVisible(authSection, true);
    if (dashboardSection && dashboardSection !== authSection) {
      setVisible(dashboardSection, false);
    }
    if (logoutBtn) setVisible(logoutBtn, false);
  }
}

function showDashboard() {
  setVisible(authSection, false);
  if (dashboardSection && dashboardSection !== authSection) {
    setVisible(dashboardSection, true);
  }
  if (logoutBtn) setVisible(logoutBtn, true);
  loadLiveSettings();
  loadAdminSermons();
}

// 3. Admin Login & Logout
if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (loginError) {
      loginError.style.color = "#38bdf8";
      loginError.textContent = "Signing in...";
    }

    const emailInput =
      document.getElementById("adminEmail") ||
      loginForm.querySelector('input[type="email"], input[type="text"]');
    const passInput =
      document.getElementById("adminPassword") ||
      loginForm.querySelector('input[type="password"]');

    const email = emailInput ? emailInput.value.trim() : "";
    const password = passInput ? passInput.value : "";

    const { error } = await db.auth.signInWithPassword({ email, password });
    if (error) {
      if (loginError) {
        loginError.style.color = "#ef4444";
        loginError.textContent = error.message;
      } else {
        alert("Sign In Error: " + error.message);
      }
    } else {
      if (loginError) loginError.textContent = "";
      showDashboard();
    }
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", async (e) => {
    e.preventDefault();
    await db.auth.signOut();
    location.reload();
  });
}

// 4. Live Stream Management (Includes Speaker & Scripture fields)
function getLiveInputs() {
  if (!liveForm) return {};
  const textInputs = Array.from(
    liveForm.querySelectorAll('input[type="text"], input[type="url"], input:not([type])')
  );
  return {
    isLive: liveForm.querySelector('input[type="checkbox"]'),
    title: document.getElementById("liveTitleInput") || textInputs[0],
    speaker: document.getElementById("liveSpeakerInput") || textInputs[1],
    scripture: document.getElementById("liveScriptureInput") || textInputs[2],
    url: document.getElementById("liveUrlInput") || textInputs[3]
  };
}

async function loadLiveSettings() {
  const { data } = await db
    .from("live_stream")
    .select("*")
    .eq("id", 1)
    .single();
  if (data) {
    const inputs = getLiveInputs();
    if (inputs.isLive) inputs.isLive.checked = Boolean(data.is_live);
    if (inputs.title) inputs.title.value = data.title || "";
    if (inputs.speaker) inputs.speaker.value = data.speaker || "";
    if (inputs.scripture) inputs.scripture.value = data.scripture || "";
    if (inputs.url) inputs.url.value = data.stream_url || "";
  }
}

if (liveForm) {
  let liveStatus = document.getElementById("liveStatus");
  if (!liveStatus) {
    liveStatus = document.createElement("p");
    liveStatus.id = "liveStatus";
    liveStatus.style.cssText = "margin-top: 8px; font-size: 0.9rem;";
    liveForm.appendChild(liveStatus);
  }

  liveForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    liveStatus.style.color = "#38bdf8";
    liveStatus.textContent = "Saving live settings...";

    const inputs = getLiveInputs();
    const payload = {
      is_live: Boolean(inputs.isLive?.checked),
      title: (inputs.title?.value || "").trim(),
      stream_url: (inputs.url?.value || "").trim(),
      updated_at: new Date().toISOString()
    };
    if (inputs.speaker) payload.speaker = inputs.speaker.value.trim();
    if (inputs.scripture) payload.scripture = inputs.scripture.value.trim();

    const { error } = await db.from("live_stream").update(payload).eq("id", 1);

    if (error) {
      liveStatus.style.color = "#ef4444";
      liveStatus.textContent = "Error: " + error.message;
    } else {
      liveStatus.style.color = "#38bdf8";
      liveStatus.textContent = "Live stream status updated!";
    }
  });
}

// 5. Publish New Sermon + Sermon Series Support
if (sermonForm) {
  const sermonCategorySelect =
    document.getElementById("sermonCategory") || sermonForm.querySelector("select");
  const sermonDescEl =
    document.getElementById("sermonDesc") || sermonForm.querySelector("textarea");

  // Handle your existing "Specify Category *" input when "Other" is selected
  const allSermonTextInputs = Array.from(
    sermonForm.querySelectorAll('input[type="text"], input[type="url"], input:not([type])')
  );
  const customCategoryInput =
    document.getElementById("customCategory") ||
    document.getElementById("customCategoryInput") ||
    allSermonTextInputs.find((inp) =>
      (inp.placeholder || "").toLowerCase().includes("specify")
    );

  if (sermonCategorySelect && customCategoryInput) {
    const customContainer = customCategoryInput.parentElement;
    const toggleCustom = () => {
      const isOther = sermonCategorySelect.value === "Other";
      setVisible(customContainer, isOther);
    };
    toggleCustom();
    sermonCategorySelect.addEventListener("change", toggleCustom);
  }

  // Inject Sermon Series & Part # fields above Summary / Notes
  if (sermonDescEl && !document.getElementById("sermonSeries")) {
    const seriesWrapper = document.createElement("div");
    seriesWrapper.style.cssText =
      "display: grid; grid-template-columns: 2fr 1fr; gap: 10px; margin: 12px 0;";
    seriesWrapper.innerHTML = `
      <div>
        <label for="sermonSeries" style="display:block; margin-bottom:4px; font-size:0.9rem;">Sermon Series (Optional)</label>
        <input type="text" id="sermonSeries" list="existingSeriesList" placeholder="e.g. Walking in Wisdom" style="width:100%;" />
        <datalist id="existingSeriesList"></datalist>
      </div>
      <div>
        <label for="sermonSeriesPart" style="display:block; margin-bottom:4px; font-size:0.9rem;">Part #</label>
        <input type="number" id="sermonSeriesPart" min="1" placeholder="e.g. 1" style="width:100%;" />
      </div>
    `;
    const descContainer = sermonDescEl.parentElement || sermonDescEl;
    sermonForm.insertBefore(seriesWrapper, descContainer);
  }

    // Inject Ministry Giving & Prayer Contact fields
  if (sermonDescEl && !document.getElementById("sermonPaybill")) {
    const ministryWrapper = document.createElement("div");
    ministryWrapper.style.cssText =
      "display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 12px 0; padding: 12px; border-radius: 10px; background: rgba(16, 185, 129, 0.06); border: 1px solid rgba(16, 185, 129, 0.25);";
    ministryWrapper.innerHTML = `
      <div>
        <label for="sermonPaybill" style="display:block; margin-bottom:4px; font-size:0.85rem;">M-Pesa Paybill (Optional)</label>
        <input type="text" id="sermonPaybill" placeholder="e.g. 247247" style="width:100%;" />
      </div>
      <div>
        <label for="sermonAccount" style="display:block; margin-bottom:4px; font-size:0.85rem;">Account Name/No.</label>
        <input type="text" id="sermonAccount" placeholder="e.g. Tithe / Offering" style="width:100%;" />
      </div>
      <div>
        <label for="sermonTill" style="display:block; margin-bottom:4px; font-size:0.85rem;">Or M-Pesa Till No.</label>
        <input type="text" id="sermonTill" placeholder="e.g. 543210" style="width:100%;" />
      </div>
      <div>
        <label for="sermonPastorWa" style="display:block; margin-bottom:4px; font-size:0.85rem;">Prayer WhatsApp (254...)</label>
        <input type="text" id="sermonPastorWa" placeholder="e.g. 254712345678" style="width:100%;" />
      </div>
    `;
    const descContainer = sermonDescEl.parentElement || sermonDescEl;
    sermonForm.insertBefore(ministryWrapper, descContainer);
  }


  let sermonStatus = document.getElementById("sermonStatus");
  if (!sermonStatus) {
    sermonStatus = document.createElement("p");
    sermonStatus.id = "sermonStatus";
    sermonStatus.style.cssText = "margin-top: 8px; font-size: 0.9rem;";
    sermonForm.appendChild(sermonStatus);
  }

  sermonForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    let finalCategory = sermonCategorySelect ? sermonCategorySelect.value : "General";
    if (finalCategory === "Other") {
      const typed = customCategoryInput ? customCategoryInput.value.trim() : "";
      if (!typed) {
        sermonStatus.style.color = "#ef4444";
        sermonStatus.textContent = "Please specify a custom category name.";
        return;
      }
      finalCategory = typed;
    }

    const seriesName = document.getElementById("sermonSeries")?.value.trim() || null;
    const partRaw = document.getElementById("sermonSeriesPart")?.value;
    const seriesPart = seriesName && partRaw ? parseInt(partRaw, 10) : null;

    sermonStatus.style.color = "#38bdf8";
    sermonStatus.textContent = "Publishing sermon...";

    // Match fields by ID or position in your Publish New Sermon form
    const titleEl = document.getElementById("sermonTitle") || allSermonTextInputs[0];
    const speakerEl = document.getElementById("sermonSpeaker") || allSermonTextInputs[1];
    const scriptureEl = document.getElementById("sermonScripture") || allSermonTextInputs[2];
    const remainingInputs = allSermonTextInputs.filter(
      (i) => i !== titleEl && i !== speakerEl && i !== scriptureEl && i !== customCategoryInput
    );
    const durationEl = document.getElementById("sermonDuration") || remainingInputs[0];
    const urlEl = document.getElementById("sermonUrl") || remainingInputs[1];
    const thumbEl = document.getElementById("sermonThumb") || remainingInputs[2];
    const isShortEl =
      document.getElementById("sermonIsShort") ||
      sermonForm.querySelector('input[type="checkbox"]');

    const { error } = await db.from("sermons").insert([
      {
        title: (titleEl?.value || "").trim(),
        speaker: (speakerEl?.value || "").trim(),
        scripture: (scriptureEl?.value || "").trim(),
        category: finalCategory,
        series_name: seriesName,
        series_part: seriesPart,
        duration: (durationEl?.value || "").trim() || "40:00",
        stream_url: (urlEl?.value || "").trim(),
        thumbnail_url: (thumbEl?.value || "").trim() || null,
        description: (sermonDescEl?.value || "").trim(),
        is_short: Boolean(isShortEl?.checked),
        mpesa_paybill: document.getElementById("sermonPaybill")?.value.trim() || null,
        mpesa_account: document.getElementById("sermonAccount")?.value.trim() || null,
        mpesa_till: document.getElementById("sermonTill")?.value.trim() || null,
        pastor_whatsapp: document.getElementById("sermonPastorWa")?.value.trim() || null

      }
    ]);

    if (error) {
      sermonStatus.style.color = "#ef4444";
      sermonStatus.textContent = "Error: " + error.message;
    } else {
      sermonStatus.style.color = "#38bdf8";
      sermonStatus.textContent = "Sermon published to library!";
      sermonForm.reset();
      if (customCategoryInput) setVisible(customCategoryInput.parentElement, false);
      loadAdminSermons();
    }
  });
}

// 6. List, Autocomplete Series & Delete Sermons
async function loadAdminSermons() {
  const listEl =
    document.getElementById("adminSermonList") ||
    Array.from(document.querySelectorAll("div, section")).find((el) =>
      el.textContent.includes("Loading library...")
    );
  if (!listEl) return;

  const { data } = await db
    .from("sermons")
    .select("id, title, speaker, category, series_name, series_part, sermon_date")
    .order("created_at", { ascending: false });

  // Populate series autocomplete suggestions
  const datalist = document.getElementById("existingSeriesList");
  if (datalist && data) {
    const uniqueSeries = [...new Set(data.map((s) => s.series_name).filter(Boolean))];
    datalist.innerHTML = uniqueSeries.map((name) => `<option value="${name}">`).join("");
  }

  if (!data || data.length === 0) {
    listEl.innerHTML = `<p style="color: var(--text-muted);">No sermons in library yet.</p>`;
    return;
  }

  listEl.innerHTML = "";
  data.forEach((item) => {
    const row = document.createElement("div");
    row.className = "manage-item";
    const seriesTag = item.series_name
      ? `📚 ${item.series_name}${item.series_part ? ` (Pt. ${item.series_part})` : ""}`
      : null;
    const metaText = [item.speaker, seriesTag, item.category, item.sermon_date]
      .filter(Boolean)
      .join(" • ");

    row.innerHTML = `
      <div>
        <strong>${item.title}</strong>
        <div style="font-size: 0.85rem; color: var(--text-muted);">${metaText}</div>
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

// Start
checkSession();
