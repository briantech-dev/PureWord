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

function getSavedIds() {
  try {
    return JSON.parse(localStorage.getItem("pureword_saved_ids") || "[]");
  } catch {
    return [];
  }
}

function toggleSavedId(id) {
  if (!id) return false;
  const saved = getSavedIds();
  const idx = saved.indexOf(id);
  if (idx === -1) saved.push(id);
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

function setupEnhancedControls() {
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

    actionBar.appendChild(saveSermonBtn);
    actionBar.appendChild(speedBtn);
    actionBar.appendChild(sleepBtn);

    saveSermonBtn.addEventListener("click", () => {
      if (!currentSermonItem || !currentSermonItem.id) return;
      const nowSaved = toggleSavedId(currentSermonItem.id);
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

    const timers =[0, 15, 30, 60];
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

  // Interactive Scripture Reader Box
  if (currentScriptureEl && sermonNotesInput && !document.getElementById("scriptureReaderBox")) {
    currentScriptureEl.style.cursor = "pointer";
    currentScriptureEl.title = "Click to read scripture passage";

    scriptureBox = document.createElement("div");
    scriptureBox.id = "scriptureReaderBox";
    scriptureBox.className = "hidden";
    scriptureBox.style.cssText =
      "margin: 12px 0; padding: 12px 14px; border-radius: 10px; background: rgba(245, 158, 11, 0.08); border: 1px solid rgba(245, 158, 11, 0.35); font-size: 0.92rem; line-height: 1.55;";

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
       const apiEndpoint = "https://bible-api.com/" + encodeURIComponent(ref);
        const res = await fetch(apiEndpoint);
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

function playSermon(item, autoPlay = true) {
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
    const noteKey = "pureword_notes_" + (item.id || "live");
    sermonNotesInput.value = localStorage.getItem(noteKey) || "";
    if (notesSavedStatus) {
      notesSavedStatus.textContent = sermonNotesInput.value ? "Saved on this device" : "Ready for notes";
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
  sermonNotesInput.addEventListener("input", () => {
    if (!currentSermonItem) return;
    const noteKey = "pureword_notes_" + (currentSermonItem.id || "live");
    localStorage.setItem(noteKey, sermonNotesInput.value);
    if (notesSavedStatus) notesSavedStatus.textContent = "✓ Saved automatically";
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

    const waUrl = "https://wa." + "me/?text=" + encodeURIComponent(shareText);
    window.open(waUrl, "_blank");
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

    const waUrl = "https://wa." + "me/?text=" + encodeURIComponent(notesMessage);
    window.open(waUrl, "_blank");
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
