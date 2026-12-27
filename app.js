// 1. Supabase Configuration
const SB_ID = "npwtdtomqcsyesnjlmfs";
const SUPABASE_URL = "https://" + SB_ID + ".supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_VC9rSlt237zn6CaYAs0CRA_2cwnTCpN";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Built-in SVG thumbnail fallback
const SVG_NS = "http://www." + "w3.org/2000/svg";
const DEFAULT_THUMB =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="${SVG_NS}" width="640" height="360">
      <rect width="100%" height="100%" fill="#1e293b"/>
      <circle cx="320" cy="180" r="36" fill="#38bdf8" fill-opacity="0.2"/>
      <polygon points="312,165 312,195 338,180" fill="#38bdf8"/>
    </svg>`
  );

let sermons = [];
let hlsInstance = null;
let isAudioOnly = false;
let activeCategory = "All";
let activeSpeaker = "All";
let currentSermonItem = null;

// DOM Elements
const video = document.getElementById("sermonPlayer");
const sermonGrid = document.getElementById("sermonGrid");
const searchInput = document.getElementById("searchInput");
const speakerFilter = document.getElementById("speakerFilter");
const filterBtns = document.querySelectorAll(".filter-btn");
const toggleAudioBtn = document.getElementById("toggleAudioBtn");
const audioOverlay = document.getElementById("audioOverlay");
const liveBanner = document.getElementById("liveBanner");
const watchLiveBtn = document.getElementById("watchLiveBtn");
const whatsappShareBtn = document.getElementById("whatsappShareBtn");
const sermonNotesInput = document.getElementById("sermonNotesInput");
const notesSavedStatus = document.getElementById("notesSavedStatus");
const copyNotesBtn = document.getElementById("copyNotesBtn");
const shareNotesWaBtn = document.getElementById("shareNotesWaBtn");

// 2. Universal Stream & Media Loader (.m3u8, .mp4, .mp3)
function loadStream(url, autoPlay = false) {
  if (!url) return;
  if (hlsInstance) {
    hlsInstance.destroy();
    hlsInstance = null;
  }

  const cleanUrl = url.trim().toLowerCase();
  const isAudioFile = cleanUrl.endsWith(".mp3") || cleanUrl.endsWith(".m4a");
  audioOverlay.classList.toggle("hidden", !isAudioFile && !isAudioOnly);

  if (isAudioFile || cleanUrl.endsWith(".mp4")) {
    video.src = url.trim();
    if (autoPlay) video.play().catch(() => {});
  } else if (typeof Hls !== "undefined" && Hls.isSupported()) {
    hlsInstance = new Hls({ startLevel: -1 });
    hlsInstance.loadSource(url.trim());
    hlsInstance.attachMedia(video);
    hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
      if (autoPlay) video.play().catch(() => {});
    });
  } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
    video.src = url.trim();
    if (autoPlay) video.play();
  }
}

// 3. Update Player Metadata & Load Personal Notes
function playSermon(item, autoPlay = true) {
  currentSermonItem = item;
  document.getElementById("currentCategory").textContent = item.category || "Sermon";
  document.getElementById("currentTitle").textContent = item.title;
  document.getElementById("currentSpeaker").textContent = item.speaker;
  document.getElementById("currentScripture").textContent = item.scripture || "";
  document.getElementById("currentDate").textContent = item.sermon_date || "Live Broadcast";
  document.getElementById("currentDescription").textContent = item.description || "";

  if (sermonNotesInput) {
    const noteKey = "pureword_notes_" + (item.id || "live");
    sermonNotesInput.value = localStorage.getItem(noteKey) || "";
    if (notesSavedStatus) {
      notesSavedStatus.textContent = sermonNotesInput.value ? "Saved on this device" : "Ready for notes";
    }
  }

  loadStream(item.stream_url, autoPlay);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// 4. Populate Minister / Speaker Dropdown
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

// 5. Render Sermon Cards
function renderSermons() {
    const filtered = sermons.filter((sermon) => {
    if (sermon.is_short) return false; // <-- Keeps Shorts out of the main library
    const matchesCategory = activeCategory === "All" || sermon.category === activeCategory;
    const matchesSpeaker = activeSpeaker === "All" || sermon.speaker === activeSpeaker;

  const query = searchInput ? searchInput.value.toLowerCase() : "";
  sermonGrid.innerHTML = "";

  const filtered = sermons.filter((sermon) => {
    const matchesCategory = activeCategory === "All" || sermon.category === activeCategory;
    const matchesSpeaker = activeSpeaker === "All" || sermon.speaker === activeSpeaker;
    const matchesSearch =
      sermon.title.toLowerCase().includes(query) ||
      sermon.speaker.toLowerCase().includes(query) ||
      (sermon.scripture && sermon.scripture.toLowerCase().includes(query));
    return matchesCategory && matchesSpeaker && matchesSearch;
  });
});
  if (filtered.length === 0) {
    sermonGrid.innerHTML = `<p style="color: var(--text-muted);">No sermons found.</p>`;
    return;
  }

  filtered.forEach((sermon) => {
    const card = document.createElement("div");
    card.className = "sermon-card";
    const thumb = sermon.thumbnail_url || DEFAULT_THUMB;

    card.innerHTML = `
      <div class="card-thumb">
        <img src="${thumb}" alt="${sermon.title}" loading="lazy" />
        <span class="duration">${sermon.duration || ""}</span>
      </div>
      <div class="card-body">
        <span class="tag">${sermon.category}</span>
        <h3>${sermon.title}</h3>
        <p class="card-speaker">${sermon.speaker} ${sermon.scripture ? "• " + sermon.scripture : ""}</p>
      </div>
    `;
    card.addEventListener("click", () => playSermon(sermon, true));
    sermonGrid.appendChild(card);
  });
    }
// 6. Fetch Sermons & Live Stream Status from Supabase
async function initApp() {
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
  renderSermons();

  if (sermons.length > 0) {
    playSermon(sermons.at(0), false);
  }
}

// 7. Audio-Only, Search, Filter & Notes Listeners
toggleAudioBtn.addEventListener("click", () => {
  isAudioOnly = !isAudioOnly;
  toggleAudioBtn.classList.toggle("active", isAudioOnly);
  audioOverlay.classList.toggle("hidden", !isAudioOnly);

  if (hlsInstance) {
    hlsInstance.currentLevel = isAudioOnly ? 0 : -1;
  }
});

searchInput.addEventListener("input", renderSermons);

if (speakerFilter) {
  speakerFilter.addEventListener("change", () => {
    activeSpeaker = speakerFilter.value;
    renderSermons();
  });
}

filterBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    filterBtns.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    activeCategory = btn.dataset.category;
    renderSermons();
  });
});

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
    const shareText =
      `Watch "${currentSermonItem.title}" by ${currentSermonItem.speaker}` +
      (currentSermonItem.scripture ? ` (${currentSermonItem.scripture})` : "") +
      ` — 100% ad-free on PureWord:\n` +
      window.location.origin;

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
    const notesMessage =
      `*Sermon Notes: ${currentSermonItem.title}*\n` +
      `Speaker: ${currentSermonItem.speaker}\n\n` +
      `${sermonNotesInput.value}\n\n` +
      `Watched ad-free on PureWord: ${window.location.origin}`;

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
      </div>`;
    card.addEventListener("click", () => playSermon(item, true));
    shortsGrid.appendChild(card);
  });
}


// Start App
initApp();
