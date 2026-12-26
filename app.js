// 1. Supabase Configuration
const SUPABASE_URL = "https://supabase.co";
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
let chatSubscription = null;

// DOM Elements
const video = document.getElementById("sermonPlayer");
const sermonGrid = document.getElementById("sermonGrid");
const shortsSection = document.getElementById("shortsSection");
const shortsGrid = document.getElementById("shortsGrid");
const searchInput = document.getElementById("searchInput");
const speakerFilter = document.getElementById("speakerFilter");
const filterBtns = document.querySelectorAll(".filter-btn");
const toggleAudioBtn = document.getElementById("toggleAudioBtn");
const audioOverlay = document.getElementById("audioOverlay");
const liveBanner = document.getElementById("liveBanner");
const watchLiveBtn = document.getElementById("watchLiveBtn");

// Engagement & Notes Elements
const likeSermonBtn = document.getElementById("likeSermonBtn");
const likeCountEl = document.getElementById("likeCount");
const whatsappShareBtn = document.getElementById("whatsappShareBtn");
const sermonNotesInput = document.getElementById("sermonNotesInput");
const notesSavedStatus = document.getElementById("notesSavedStatus");
const copyNotesBtn = document.getElementById("copyNotesBtn");
const shareNotesWaBtn = document.getElementById("shareNotesWaBtn");
const liveChatBox = document.getElementById("liveChatBox");
const chatMessages = document.getElementById("chatMessages");
const commentsBox = document.getElementById("commentsBox");
const commentsList = document.getElementById("commentsList");
const commentCountEl = document.getElementById("commentCount");

// 2. Universal Stream & Media Loader (.m3u8, .mp4, .mp3)
function loadStream(url, autoPlay = false) {
  if (!url) return;

  if (hlsInstance) {
    hlsInstance.destroy();
    hlsInstance = null;
  }

  video.pause();
  video.removeAttribute("src");
  video.load();

  const cleanUrl = url.trim().toLowerCase();
  const isAudioFile = cleanUrl.endsWith(".mp3") || cleanUrl.endsWith(".m4a");
  const isDirectVideo = cleanUrl.endsWith(".mp4") || cleanUrl.endsWith(".webm");

  if (audioOverlay) {
    audioOverlay.classList.toggle("hidden", !isAudioFile && !isAudioOnly);
  }

  if (isAudioFile || isDirectVideo) {
    video.src = url.trim();
    video.load();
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

// 3. Play Sermon or Live Stream & Load Notes/Engagement
function playSermon(item, autoPlay = true) {
  currentSermonItem = item;
  const isLiveBroadcast = !item.id || item.isLiveItem;

  document.getElementById("currentCategory").textContent =
    item.category || (isLiveBroadcast ? "Live Broadcast" : "Sermon");
  document.getElementById("currentTitle").textContent = item.title;
  document.getElementById("currentSpeaker").textContent = item.speaker;
  document.getElementById("currentScripture").textContent = item.scripture || "";
  document.getElementById("currentDate").textContent = isLiveBroadcast
    ? "🔴 Live Now"
    : item.sermon_date || "";
  document.getElementById("currentDescription").textContent = item.description || "";

  // Update Likes UI
  if (likeCountEl) likeCountEl.textContent = item.likes || 0;
  if (likeSermonBtn) {
    const alreadyLiked = !isLiveBroadcast && localStorage.getItem("pureword_liked_" + item.id);
    likeSermonBtn.classList.toggle("active", Boolean(alreadyLiked));
    likeSermonBtn.style.display = isLiveBroadcast ? "none" : "inline-block";
  }

  // Load Personal Study Notes
  if (sermonNotesInput) {
    const noteKey = "pureword_notes_" + (isLiveBroadcast ? "live" : item.id);
    sermonNotesInput.value = localStorage.getItem(noteKey) || "";
    if (notesSavedStatus) {
      notesSavedStatus.textContent = sermonNotesInput.value
        ? "Saved on this device"
        : "Ready for notes";
    }
  }

  // Switch between Live Chat (for live service) and Comments (for archived sermons)
  if (isLiveBroadcast) {
    if (commentsBox) commentsBox.classList.add("hidden");
    if (liveChatBox) startLiveChat();
  } else {
    if (liveChatBox) liveChatBox.classList.add("hidden");
    if (commentsBox) {
      commentsBox.classList.remove("hidden");
      loadComments(item.id);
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

// 5. Render Vertical Sermon Shorts
function renderShorts() {
  if (!shortsSection || !shortsGrid) return;
  const shortsList = sermons.filter((s) => s.is_short);

  if (shortsList.length === 0) {
    shortsSection.classList.add("hidden");
    return;
  }

  shortsSection.classList.remove("hidden");
  shortsGrid.innerHTML = "";
  shortsList.forEach((shortItem) => {
    const card = document.createElement("div");
    card.className = "short-card";
    card.innerHTML = `
      <div class="short-thumb">
        <img src="${shortItem.thumbnail_url || DEFAULT_THUMB}" alt="${shortItem.title}" loading="lazy" />
        <span class="duration">${shortItem.duration || "0:59"}</span>
      </div>
      <div class="short-info">
        <h4>${shortItem.title}</h4>
        <span>${shortItem.speaker}</span>
      </div>
    `;
    card.addEventListener("click", () => playSermon(shortItem, true));
    shortsGrid.appendChild(card);
  });
}

// 6. Render Main Full-Length Sermon Library
function renderSermons() {
  const query = searchInput ? searchInput.value.toLowerCase() : "";
  sermonGrid.innerHTML = "";

  const filtered = sermons.filter((sermon) => {
    if (sermon.is_short) return false;
    const matchesCategory = activeCategory === "All" || sermon.category === activeCategory;
    const matchesSpeaker = activeSpeaker === "All" || sermon.speaker === activeSpeaker;
    const matchesSearch =
      sermon.title.toLowerCase().includes(query) ||
      sermon.speaker.toLowerCase().includes(query) ||
      (sermon.scripture && sermon.scripture.toLowerCase().includes(query));
    return matchesCategory && matchesSpeaker && matchesSearch;
  });

  if (filtered.length === 0) {
    sermonGrid.innerHTML = `<p style="color: var(--text-muted);">No sermons matched your filter.</p>`;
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

// 7. Likes, Comments & Live Chat Handlers
if (likeSermonBtn) {
  likeSermonBtn.addEventListener("click", async () => {
    if (!currentSermonItem || !currentSermonItem.id) return;
    const likedKey = "pureword_liked_" + currentSermonItem.id;
    if (localStorage.getItem(likedKey)) return;

    localStorage.setItem(likedKey, "1");
    currentSermonItem.likes = (currentSermonItem.likes || 0) + 1;
    if (likeCountEl) likeCountEl.textContent = currentSermonItem.likes;
    likeSermonBtn.classList.add("active");

    await db.rpc("increment_likes", { row_id: currentSermonItem.id });
  });
}

async function loadComments(sermonId) {
  if (!commentsList) return;
  const { data } = await db
    .from("comments")
    .select("*")
    .eq("sermon_id", sermonId)
    .order("created_at", { ascending: false });

  const list = data || [];
  if (commentCountEl) commentCountEl.textContent = list.length;
  commentsList.innerHTML = list.length
    ? list
        .map((c) => `<div class="comment-item"><strong>${c.author_name}</strong>${c.content}</div>`)
        .join("")
    : `<p style="color: var(--text-muted); font-size: 0.85rem;">Be the first to share a reflection on this sermon.</p>`;
}

const commentForm = document.getElementById("commentForm");
if (commentForm) {
  commentForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!currentSermonItem || !currentSermonItem.id) return;

    const author_name = document.getElementById("commentName").value.trim();
      sermons = sermonList || [];
  populateSpeakers();
  renderShorts();
  renderSermons();

  if (sermons.length > 0) {
    playSermon(sermons[0], false);
  }

