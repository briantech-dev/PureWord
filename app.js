// 1. Supabase Configuration
const SB_ID = "npwtdtomqcsyesnjlmfs";
const SUPABASE_URL = "https://" + SB_ID + ".supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_VC9rSlt237zn6CaYAs0CRA_2cwnTCpN";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const SVG_NS = "http://www." + "w3.org/2000/svg";
const DEFAULT_THUMB =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="${SVG_NS}" width="640" height="360">
      <rect width="100%" height="100%" fill="#0a1914"/>
      <circle cx="320" cy="180" r="36" fill="#f59e0b" fill-opacity="0.2"/>
      <polygon points="312,165 312,195 338,180" fill="#f59e0b"/>
    </svg>`
  );

let sermons = [];
let hlsInstance = null;
let isAudioOnly = false;
let activeCategory = "All";
let activeSpeaker = "All";
let currentSermonItem = null;
let sleepTimerTimeout = null;
let sleepMinutesRemaining = 0;

// Auth & Cloud Sync State
let currentUser = null;
let cloudSavedIds = [];
let cloudNotesMap = {};
let noteSyncTimeout = null;

// DOM Elements
const video = document.getElementById("sermonPlayer");
const sermonGrid = document.getElementById("sermonGrid");
const searchInput = document.getElementById("searchInput");
const speakerFilter = document.getElementById("speakerFilter");
const toggleAudioBtn = document.getElementById("toggleAudioBtn");
const audioOverlay = document.getElementById("audioOverlay");
const liveBanner = document.getElementById("liveBanner");
const watchLiveBtn = document.getElementById("watchLiveBtn");
const whatsappShareBtn = document.getElementById("whatsappShareBtn");
const sermonNotesInput = document.getElementById("sermonNotesInput");
const notesSavedStatus = document.getElementById("notesSavedStatus");
const copyNotesBtn = document.getElementById("copyNotesBtn");
const shareNotesWaBtn = document.getElementById("shareNotesWaBtn");
const currentScriptureEl = document.getElementById("currentScripture");

let saveSermonBtn = null;
let speedBtn = null;
let sleepBtn = null;
let scriptureBox = null;
let authTriggerBtn = null;

// Storage Helpers (Cloud when logged in, localStorage fallback when guest)
function getSavedIds() {
  if (currentUser) return cloudSavedIds;
  try {
    return JSON.parse(localStorage.getItem("pureword_saved_ids") || "[]");
  } catch {
    return [];
  }
}

async function toggleSavedId(id) {
  if (!id) return false;
  const strId = String(id);

  if (currentUser) {
    const exists = cloudSavedIds.includes(strId);
    if (exists) {
      cloudSavedIds = cloudSavedIds.filter((item) => item !== strId);
      await db.from("user_bookmarks").delete().eq("user_id", currentUser.id).eq("sermon_id", strId);
      return false;
    } else {
      cloudSavedIds.push(strId);
      await db.from("user_bookmarks").upsert({ user_id: currentUser.id, sermon_id: strId });
      return true;
    }
  }

  const saved = getSavedIds().map(String);
  const idx = saved.indexOf(strId);
  if (idx === -1) saved.push(strId);
  else saved.splice(idx, 1);
  localStorage.setItem("pureword_saved_ids", JSON.stringify(saved));
  return idx === -1;
}

function getProgressMap() {
  try {
    return JSON.parse(localStorage.getItem("pureword_progress") || "{}");
  } catch {
    return {};
  }
}

function saveProgress(id, seconds) {
  if (!id || !seconds || seconds < 5) return;
  const map = getProgressMap();
  map[id] = Math.floor(seconds);
  localStorage.setItem("pureword_progress", JSON.stringify(map));
}

function formatSeconds(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function getDirectSermonUrl(item) {
  const url = new URL(window.location.origin + window.location.pathname);
  if (item && item.id) {
    url.searchParams.set("sermon", item.id);
  }
  return url.toString();
}

// 2. Inject Header Auth Button, Login Modal & Church Partner Footer Link
function setupAuthAndPartnerUI() {
  const header = document.querySelector("header") || document.querySelector("nav");
  if (header && !document.getElementById("authTriggerBtn")) {
    header.style.display = "flex";
    header.style.justifyContent = "space-between";
    header.style.alignItems = "center";
    header.style.flexWrap = "wrap";
    header.style.gap = "10px";

    const headerActions = document.createElement("div");
    headerActions.style.cssText = "display:flex; gap:8px; align-items:center;";

    const partnerBtn = document.createElement("button");
    partnerBtn.type = "button";
    partnerBtn.textContent = "⛪ Host Your Church";
    partnerBtn.style.cssText =
      "padding:8px 12px; border-radius:8px; border:1px solid rgba(245,158,11,0.4); background:rgba(245,158,11,0.12); color:#f59e0b; font-size:0.85rem; font-weight:600; cursor:pointer;";

    authTriggerBtn = document.createElement("button");
    authTriggerBtn.id = "authTriggerBtn";
    authTriggerBtn.type = "button";
    authTriggerBtn.textContent = "👤 Sign In / Sync";
    authTriggerBtn.style.cssText =
      "padding:8px 14px; border-radius:8px; border:none; background:#10b981; color:#052e16; font-size:0.85rem; font-weight:700; cursor:pointer;";

    headerActions.appendChild(partnerBtn);
    headerActions.appendChild(authTriggerBtn);
    header.appendChild(headerActions);

    partnerBtn.addEventListener("click", () => {
      document.getElementById("partnerModal").classList.remove("hidden");
    });

    authTriggerBtn.addEventListener("click", () => {
      document.getElementById("authModal").classList.remove("hidden");
    });
  }

  // Inject Modals once
  if (!document.getElementById("authModal")) {
    const modalsWrap = document.createElement("div");
    modalsWrap.innerHTML = `
      <div id="authModal" class="hidden" style="position:fixed; inset:0; background:rgba(0,0,0,0.78); z-index:9999; display:flex; align-items:center; justify-content:center; padding:16px;">
        <div style="background:#0f261f; border:1px solid rgba(255,255,255,0.12); border-radius:14px; max-width:400px; width:100%; padding:22px; color:#f8fafc;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
            <h3 style="margin:0;">👤 Listener Account</h3>
            <button type="button" id="closeAuthModal" style="background:none; border:none; color:#94a3b8; font-size:1.2rem; cursor:pointer;">✕</button>
          </div>
          <p id="authSubtitle" style="font-size:0.88rem; color:#94a3b8; margin-top:0;">Sign in to sync your saved sermons and study notes across devices.</p>

          <div id="loggedInPanel" class="hidden">
            <p style="background:rgba(16,185,129,0.12); border:1px solid rgba(16,185,129,0.3); padding:10px; border-radius:8px; font-size:0.9rem;">
              Signed in as <strong id="userEmailDisplay"></strong>
            </p>
            <button type="button" id="userSignOutBtn" style="width:100%; padding:10px; border-radius:8px; border:none; background:#ef4444; color:#fff; font-weight:600; cursor:pointer; margin-top:8px;">Sign Out</button>
          </div>

          <form id="userAuthForm">
            <input type="email" id="userAuthEmail" placeholder="Email address" required style="width:100%; box-sizing:border-box; padding:10px; margin-bottom:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:#081612; color:#fff;" />
            <input type="password" id="userAuthPassword" placeholder="Password (min 6 chars)" minlength="6" required style="width:100%; box-sizing:border-box; padding:10px; margin-bottom:12px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:#081612; color:#fff;" />
            <div style="display:flex; gap:8px;">
              <button type="submit" id="userSignInSubmit" style="flex:1; padding:10px; border-radius:8px; border:none; background:#10b981; color:#052e16; font-weight:700; cursor:pointer;">Sign In</button>
              <button type="button" id="userSignUpBtn" style="flex:1; padding:10px; border-radius:8px; border:1px solid #f59e0b; background:transparent; color:#f59e0b; font-weight:700; cursor:pointer;">Create Account</button>
            </div>
            <p id="userAuthStatus" style="font-size:0.85rem; margin:10px 0 0; color:#f59e0b;"></p>
          </form>
        </div>
      </div>

      <div id="partnerModal" class="hidden" style="position:fixed; inset:0; background:rgba(0,0,0,0.78); z-index:9999; display:flex; align-items:center; justify-content:center; padding:16px;">
        <div style="background:#0f261f; border:1px solid rgba(255,255,255,0.12); border-radius:14px; max-width:420px; width:100%; padding:22px; color:#f8fafc;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <h3 style="margin:0;">⛪ Host Your Church on PureWord</h3>
            <button type="button" id="closePartnerModal" style="background:none; border:none; color:#94a3b8; font-size:1.2rem; cursor:pointer;">✕</button>
          </div>
          <p style="font-size:0.88rem; color:#cbd5e1; line-height:1.5;">
            Give your congregation a 100% ad-free home for Sunday services, sermon archives, and audio-only streaming—without YouTube distractions.
          </p>
          <input type="text" id="partnerChurchName" placeholder="Church or Ministry Name *" style="width:100%; box-sizing:border-box; padding:10px; margin-bottom:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:#081612; color:#fff;" />
          <input type="text" id="partnerContactName" placeholder="Pastor / Media Lead Name *" style="width:100%; box-sizing:border-box; padding:10px; margin-bottom:12px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:#081612; color:#fff;" />
          <button type="button" id="sendPartnerWaBtn" style="width:100%; padding:11px; border-radius:8px; border:none; background:#f59e0b; color:#0a1914; font-weight:700; cursor:pointer;">📲 Inquire via WhatsApp</button>
        </div>
      </div>
    `;
    document.body.appendChild(partnerModal);

    document.getElementById("closePartnerModal").onclick = () =>
      partnerModal.classList.add("hidden");

    document.getElementById("sendPartnerWaBtn").onclick = () => {
      const church = document.getElementById("partnerChurchName").value.trim();
      const contact = document.getElementById("partnerContactName").value.trim();
      if (!church) {
        alert("Please enter your church or ministry name.");
        return;
      }
      const msg =
        `Hello PureWord Team! I would like to host our sermons on PureWord.\n\n` +
        `Church / Ministry: ${church}\n` +
        `Contact Person: ${contact || "N/A"}`;
      window.open("https://wa.me" + encodeURIComponent(msg), "_blank");
    };
  }

  // 3. Inject Save, Speed, Sleep & Partner Buttons into Action Bar
  const actionBar = toggleAudioBtn ? toggleAudioBtn.parentElement : null;
  if (actionBar && !document.getElementById("saveSermonBtn")) {
    const baseClass = toggleAudioBtn.className.replace("active", "").trim();

    saveSermonBtn = document.createElement("button");
    saveSermonBtn.id = "saveSermonBtn";
    saveSermonBtn.type = "button";
    saveSermonBtn.className = baseClass;
    saveSermonBtn.textContent = "🤍 Save";

    speedBtn = document.createElement("button");
    speedBtn.id = "speedBtn";
    speedBtn.type = "button";
    speedBtn.className = baseClass;
    speedBtn.textContent = "⚡ 1x";

    sleepBtn = document.createElement("button");
    sleepBtn.id = "sleepBtn";
    sleepBtn.type = "button";
    sleepBtn.className = baseClass;
    sleepBtn.textContent = "🌙 Sleep: Off";

    const partnerBtn = document.createElement("button");
    partnerBtn.id = "openPartnerBtn";
    partnerBtn.type = "button";
    partnerBtn.className = baseClass;
    partnerBtn.textContent = "⛪ Host Church";

    actionBar.appendChild(saveSermonBtn);
    actionBar.appendChild(speedBtn);
    actionBar.appendChild(sleepBtn);
    actionBar.appendChild(partnerBtn);

    partnerBtn.addEventListener("click", () => {
      document.getElementById("partnerModal").classList.remove("hidden");
    });

    saveSermonBtn.addEventListener("click", async () => {
      if (!currentSermonItem || !currentSermonItem.id) return;
      const nowSaved = await toggleSavedId(currentSermonItem.id);
      updateSaveButtonUI();
      if (activeCategory === "Saved" || !nowSaved) renderSermons();
    });

    const speeds = [1, 1.25, 1.5, 2];
    speedBtn.addEventListener("click", () => {
      const nextRate = speeds[(speeds.indexOf(video.playbackRate) + 1) % speeds.length];
      video.playbackRate = nextRate;
      speedBtn.textContent = `⚡ ${nextRate}x`;
      speedBtn.classList.toggle("active", nextRate !== 1);
    });

    const timers = new Array(0, 15, 30, 60);
    sleepBtn.addEventListener("click", () => {
      const nextMins = timers[(timers.indexOf(sleepMinutesRemaining) + 1) % timers.length];
      sleepMinutesRemaining = nextMins;
      if (sleepTimerTimeout) clearTimeout(sleepTimerTimeout);

      if (nextMins === 0) {
        sleepBtn.textContent = "🌙 Sleep: Off";
        sleepBtn.classList.remove("active");
      } else {
        sleepBtn.textContent = `🌙 Sleep: ${nextMins}m`;
        sleepBtn.classList.add("active");
        sleepTimerTimeout = setTimeout(() => {
          video.pause();
          sleepMinutesRemaining = 0;
          sleepBtn.textContent = "🌙 Sleep: Off";
          sleepBtn.classList.remove("active");
        }, nextMins * 60 * 1000);
      }
    });
  }

  // 4. Interactive Scripture Reader Box
  if (currentScriptureEl && sermonNotesInput && !document.getElementById("scriptureReaderBox")) {
    currentScriptureEl.style.cursor = "pointer";
    currentScriptureEl.title = "Click to read scripture passage";

    scriptureBox = document.createElement("div");
    scriptureBox.id = "scriptureReaderBox";
    scriptureBox.className = "hidden";
    scriptureBox.style.cssText =
      "margin:12px 0; padding:12px 14px; border-radius:10px; background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.35); font-size:0.92rem; line-height:1.55;";

    const notesContainer = sermonNotesInput.parentElement;
    if (notesContainer) {
      notesContainer.parentElement.insertBefore(scriptureBox, notesContainer);
    }

    currentScriptureEl.addEventListener("click", async () => {
      const ref = (currentScriptureEl.dataset.rawRef || currentScriptureEl.textContent)
        .replace(/[•📖]/g, "")
        .trim();
      if (!ref) return;

      if (!scriptureBox.classList.contains("hidden") && scriptureBox.dataset.ref === ref) {
        scriptureBox.classList.add("hidden");
        return;
      }

      scriptureBox.classList.remove("hidden");
      scriptureBox.dataset.ref = ref;
      scriptureBox.innerHTML = `<strong>📖 ${ref}</strong><br><span style="opacity:0.8;">Loading passage...</span>`;

      try {
        const res = await fetch("https://bible-api.com" + encodeURIComponent(ref));
        const data = await res.json();
        if (data && data.text) {
          scriptureBox.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
              <strong style="color:#f59e0b;">📖 ${data.reference} (${data.translation_name || "WEB"})</strong>
              <button type="button" id="closeScriptureBtn" style="background:none; border:none; color:inherit; cursor:pointer; font-size:1rem;">✕</button>
            </div>
            <div>${data.text.trim().replace(/\n/g, " ")}</div>
          `;
          document.getElementById("closeScriptureBtn").onclick = () =>
            scriptureBox.classList.add("hidden");
        } else {
          scriptureBox.innerHTML = `<strong>📖 ${ref}</strong><br><span style="opacity:0.8;">Passage preview unavailable for this reference.</span>`;
        }
      } catch {
        scriptureBox.innerHTML = `<strong>📖 ${ref}</strong><br><span style="opacity:0.8;">Could not load passage offline.</span>`;
      }
    });
  }
}

function updateSaveButtonUI() {
  if (!saveSermonBtn || !currentSermonItem) return;
  const isSaved = getSavedIds().includes(currentSermonItem.id);
  saveSermonBtn.textContent = isSaved ? "❤️ Saved" : "🤍 Save";
  saveSermonBtn.classList.toggle("active", isSaved);
}

function getStreamUrlForMode(rawUrl, audioMode) {
  const clean = rawUrl.trim();
  if (!audioMode) return clean;
  if (clean.includes("b-cdn.net") && clean.endsWith("/playlist.m3u8")) {
    return clean.replace("/playlist.m3u8", "/audio/playlist.m3u8");
  }
  return clean;
}

function loadStream(url, autoPlay = false, resumeTime = 0) {
  if (!url) return;
  if (hlsInstance) {
    hlsInstance.destroy();
    hlsInstance = null;
  }

  const targetUrl = getStreamUrlForMode(url, isAudioOnly);
  const cleanUrl = targetUrl.toLowerCase();
  const isAudioFile = cleanUrl.endsWith(".mp3") || cleanUrl.endsWith(".m4a");
  audioOverlay.classList.toggle("hidden", !isAudioFile && !isAudioOnly);

  const onReady = () => {
    if (resumeTime > 0) video.currentTime = resumeTime;
    if (autoPlay) video.play().catch(() => {});
  };

  if (isAudioFile || cleanUrl.endsWith(".mp4")) {
    video.src = targetUrl;
    video.addEventListener("loadedmetadata", onReady, { once: true });
  } else if (typeof Hls !== "undefined" && Hls.isSupported()) {
    hlsInstance = new Hls({
      startLevel: isAudioOnly ? 0 : -1,
      capLevelToPlayerSize: !isAudioOnly
    });
    hlsInstance.loadSource(targetUrl);
    hlsInstance.attachMedia(video);

    hlsInstance.on(Hls.Events.ERROR, (event, data) => {
      if (data.fatal && targetUrl !== url.trim()) {
        hlsInstance.loadSource(url.trim());
      }
    });

    hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
      if (isAudioOnly && hlsInstance.levels && hlsInstance.levels.length > 0) {
        const audioLevelIndex = hlsInstance.levels.findIndex(
          (lvl) => !lvl.width || lvl.width === 0
        );
        hlsInstance.currentLevel = audioLevelIndex !== -1 ? audioLevelIndex : 0;
      }
      onReady();
    });
  } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
    video.src = targetUrl;
    video.addEventListener("loadedmetadata", onReady, { once: true });
  }
}

async function playSermon(item, autoPlay = true) {
  currentSermonItem = item;
  document.getElementById("currentCategory").textContent = item.category || "Sermon";
  document.getElementById("currentTitle").textContent = item.title;
  document.getElementById("currentSpeaker").textContent = item.speaker;

  if (currentScriptureEl) {
    currentScriptureEl.dataset.rawRef = item.scripture || "";
    currentScriptureEl.textContent = item.scripture ? `${item.scripture} 📖` : "";
  }

  document.getElementById("currentDate").textContent = item.sermon_date || "Live Broadcast";
  document.getElementById("currentDescription").textContent = item.description || "";

  if (item.id && window.history && window.history.replaceState) {
    window.history.replaceState({}, "", getDirectSermonUrl(item));
  }

  if (scriptureBox) scriptureBox.classList.add("hidden");
  updateSaveButtonUI();

  if (sermonNotesInput) {
    const sermonId = item.id || "live";
    const localNote = localStorage.getItem("pureword_notes_" + sermonId) || "";
    sermonNotesInput.value = localNote;
    if (notesSavedStatus) {
      notesSavedStatus.textContent = localNote ? "Saved on device" : "Ready for notes";
    }

    if (currentUser && item.id) {
      const { data: cloudNote } = await db
        .from("user_notes")
        .select("content")
        .eq("user_id", currentUser.id)
        .eq("sermon_id", item.id)
        .maybeSingle();

      if (cloudNote && cloudNote.content) {
        sermonNotesInput.value = cloudNote.content;
        localStorage.setItem("pureword_notes_" + sermonId, cloudNote.content);
        if (notesSavedStatus) notesSavedStatus.textContent = "☁️ Synced to cloud";
      }
    }
  }

  const savedMap = getProgressMap();
  const resumeAt = item.id && savedMap[item.id] ? savedMap[item.id] : 0;

  loadStream(item.stream_url, autoPlay, resumeAt);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

if (video) {
  let lastSavedTick = 0;
  video.addEventListener("timeupdate", () => {
    if (!currentSermonItem || !currentSermonItem.id) return;
    const now = Math.floor(video.currentTime);
    if (now - lastSavedTick >= 5) {
      lastSavedTick = now;
      saveProgress(currentSermonItem.id, now);
    }
  });
}

function populateSpeakers() {
  if (!speakerFilter) return;
  const speakers = [...new Set(sermons.map((s) => s.speaker).filter(Boolean))].sort();
  speakerFilter.innerHTML = `<option value="All">All Ministers (${speakers.length})</option>`;
  speakers.forEach((sp) => {
    const opt = document.createElement("option");
    opt.value = sp;
    opt.textContent = sp;
    speakerFilter.appendChild(opt);
  });
}

function bindCategoryButtons() {
  const filterContainer =
    document.querySelector(".filter-buttons") || document.querySelector(".category-filters");
  const existingBtns = document.querySelectorAll(".filter-btn");

  if (filterContainer && existingBtns.length > 0) {
    const existingCats = new Set([...existingBtns].map((b) => b.dataset.category));

    if (!existingCats.has("Saved")) {
      const savedTab = document.createElement("button");
      savedTab.className = "filter-btn";
      savedTab.dataset.category = "Saved";
      savedTab.textContent = "❤️ Saved";
      existingBtns[0].insertAdjacentElement("afterend", savedTab);
      existingCats.add("Saved");
    }

    const dbCats = [...new Set(sermons.map((s) => s.category).filter(Boolean))];
    dbCats.forEach((cat) => {
      if (!existingCats.has(cat)) {
        const btn = document.createElement("button");
        btn.className = "filter-btn";
        btn.dataset.category = cat;
        btn.textContent = cat;
        filterContainer.appendChild(btn);
      }
    });
  }

  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeCategory = btn.dataset.category;
      renderSermons();
    };
  });
}

function renderSermons() {
  const query = searchInput ? searchInput.value.toLowerCase() : "";
  const savedIds = getSavedIds();
  const progressMap = getProgressMap();
  sermonGrid.innerHTML = "";

  const filtered = sermons.filter((sermon) => {
    if (sermon.is_short) return false;
    const matchesCategory =
      activeCategory === "All" ||
      (activeCategory === "Saved" && savedIds.includes(sermon.id)) ||
      sermon.category === activeCategory;
    const matchesSpeaker = activeSpeaker === "All" || sermon.speaker === activeSpeaker;
    const matchesSearch =
      sermon.title.toLowerCase().includes(query) ||
      sermon.speaker.toLowerCase().includes(query) ||
      (sermon.scripture && sermon.scripture.toLowerCase().includes(query));
    return matchesCategory && matchesSpeaker && matchesSearch;
  });

  if (filtered.length === 0) {
    sermonGrid.innerHTML =
      activeCategory === "Saved"
        ? `<p style="color: var(--text-muted);">No saved sermons yet. Tap "🤍 Save" under any sermon to bookmark it here.</p>`
        : `<p style="color: var(--text-muted);">No sermons matched your filter.</p>`;
    return;
  }

  filtered.forEach((sermon) => {
    const card = document.createElement("div");
    card.className = "sermon-card";
    const thumb = sermon.thumbnail_url || DEFAULT_THUMB;
    const watchedSec = progressMap[sermon.id] || 0;
    const resumeBadge =
      watchedSec > 10
        ? `<span style="display:inline-block; margin-top:6px; font-size:0.75rem; color:#f59e0b;">▶ Resume at ${formatSeconds(watchedSec)}</span>`
        : "";

    card.innerHTML = `
      <div class="card-thumb">
        <img src="${thumb}" alt="${sermon.title}" loading="lazy" />
        <span class="duration">${sermon.duration || ""}</span>
      </div>
      <div class="card-body">
        <span class="tag">${sermon.category}${savedIds.includes(sermon.id) ? " • ❤️" : ""}</span>
        <h3>${sermon.title}</h3>
        <p class="card-speaker">${sermon.speaker} ${sermon.scripture ? "• " + sermon.scripture : ""}</p>
        ${resumeBadge}
      </div>
    `;
    card.addEventListener("click", () => playSermon(sermon, true));
    sermonGrid.appendChild(card);
  });
}

async function initApp() {
  setupEnhancedControls();
  await initAuth();
  sermonGrid.innerHTML = `<p style="color: var(--text-muted);">Loading sermons...</p>`;

  const { data: liveData } = await db
    .from("live_stream")
    .select("*")
    .eq("id", 1)
    .single();

  if (liveData && liveData.is_live && liveData.stream_url) {
    liveBanner.classList.remove("hidden");
    document.getElementById("liveTitle").textContent = liveData.title;
    watchLiveBtn.addEventListener("click", () => playSermon(liveData, true));
  }

  const { data: sermonList, error } = await db
    .from("sermons")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Supabase fetch error:", error);
    sermonGrid.innerHTML = `<p style="color: #ef4444;">Failed to load sermons. Check your Supabase keys.</p>`;
    return;
  }

  sermons = Array.isArray(sermonList) ? sermonList : [];
  populateSpeakers();
  bindCategoryButtons();
  renderShorts();
  renderSermons();

  const sharedSermonId = new URLSearchParams(window.location.search).get("sermon");
  const sharedMatch = sharedSermonId
    ? sermons.find((s) => String(s.id) === String(sharedSermonId))
    : null;

  const initialSermon = sharedMatch || sermons.find((s) => !s.is_short) || sermons.at(0);
  if (initialSermon) {
    playSermon(initialSermon, Boolean(sharedMatch));
  }
}

toggleAudioBtn.addEventListener("click", () => {
  isAudioOnly = !isAudioOnly;
  toggleAudioBtn.classList.toggle("active", isAudioOnly);
  audioOverlay.classList.toggle("hidden", !isAudioOnly);

  if (currentSermonItem && currentSermonItem.stream_url) {
    const savedPosition = video.currentTime || 0;
    const wasPlaying = !video.paused;
    loadStream(currentSermonItem.stream_url, wasPlaying, savedPosition);
  }
});

searchInput.addEventListener("input", renderSermons);

if (speakerFilter) {
  speakerFilter.addEventListener("change", () => {
    activeSpeaker = speakerFilter.value;
    renderSermons();
  });
}

if (sermonNotesInput) {
  let noteSyncTimer = null;
  sermonNotesInput.addEventListener("input", () => {
    if (!currentSermonItem) return;
    const sermonId = currentSermonItem.id || "live";
    const text = sermonNotesInput.value;
    localStorage.setItem("pureword_notes_" + sermonId, text);

    if (!currentUser || !currentSermonItem.id) {
      if (notesSavedStatus) notesSavedStatus.textContent = "✓ Saved on device";
      return;
    }

    if (notesSavedStatus) notesSavedStatus.textContent = "Syncing...";
    clearTimeout(noteSyncTimer);
    noteSyncTimer = setTimeout(async () => {
      await db.from("user_notes").upsert(
        {
          user_id: currentUser.id,
          sermon_id: currentSermonItem.id,
          content: text,
          updated_at: new Date().toISOString()
        },
        { onConflict: "user_id,sermon_id" }
      );
      if (notesSavedStatus) notesSavedStatus.textContent = "☁️ Synced to cloud";
    }, 800);
  });
}

if (whatsappShareBtn) {
  whatsappShareBtn.addEventListener("click", () => {
    if (!currentSermonItem) return;
    const directLink = getDirectSermonUrl(currentSermonItem);
    const shareText =
      `Watch "${currentSermonItem.title}" by ${currentSermonItem.speaker}` +
      (currentSermonItem.scripture ? ` (${currentSermonItem.scripture})` : "") +
      ` — 100% ad-free on PureWord:\n` +
      directLink;

    window.open("https://wa.me" + encodeURIComponent(shareText), "_blank");
  });
}

if (copyNotesBtn) {
  copyNotesBtn.addEventListener("click", () => {
    if (!sermonNotesInput || !sermonNotesInput.value.trim()) return;
    navigator.clipboard.writeText(sermonNotesInput.value);
    copyNotesBtn.textContent = "✓ Copied!";
    setTimeout(() => (copyNotesBtn.textContent = "📋 Copy Notes"), 2000);
  });
}

if (shareNotesWaBtn) {
  shareNotesWaBtn.addEventListener("click", () => {
    if (!currentSermonItem || !sermonNotesInput || !sermonNotesInput.value.trim()) {
      alert("Write some notes first before sharing.");
      return;
    }
    const directLink = getDirectSermonUrl(currentSermonItem);
    const notesMessage =
      `*Sermon Notes: ${currentSermonItem.title}*\n` +
      `Speaker: ${currentSermonItem.speaker}\n\n` +
      `${sermonNotesInput.value}\n\n` +
      `Watched ad-free on PureWord: ${directLink}`;

    window.open("https://wa.me" + encodeURIComponent(notesMessage), "_blank");
  });
}

function renderShorts() {
  const shortsSection = document.getElementById("shortsSection");
  const shortsGrid = document.getElementById("shortsGrid");
  const shortsList = sermons.filter((s) => s.is_short);
  if (!shortsSection || shortsList.length === 0) {
    if (shortsSection) shortsSection.classList.add("hidden");
    return;
  }
  shortsSection.classList.remove("hidden");
  shortsGrid.innerHTML = "";
  shortsList.forEach((item) => {
    const card = document.createElement("div");
    card.className = "short-card";
    card.innerHTML = `
      <div class="short-thumb">
        <img src="${item.thumbnail_url || DEFAULT_THUMB}" alt="${item.title}" loading="lazy" />
        <span class="duration">${item.duration || "0:59"}</span>
      </div>
      <div class="short-info">
        <h4>${item.title}</h4>
        <span>${item.speaker}</span>
      </div>
    `;
    card.addEventListener("click", () => playSermon(item, true));
    shortsGrid.appendChild(card);
  });
}

// Start App
initApp();
