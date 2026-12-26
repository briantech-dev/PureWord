const { useSyncExternalStore } = require("react");

// 1. Replace with your actual Supabase Project URL and Anon Key
const SUPABASE_URL = "https://npwtdtomqcsyesnjlmfs.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_VC9rSlt237zn6CaYAs0CRA_2cwnTCpN";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Clean built-in SVG thumbnail fallback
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
const speakerFilter = document.getElementById("speakerFilter");
let activeSpeaker = "All";


// DOM Elements
const video = document.getElementById("sermonPlayer");
const sermonGrid = document.getElementById("sermonGrid");
const searchInput = document.getElementById("searchInput");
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

let currentSermonItem = null;
// 1. Like Button Logic (Prevents duplicate likes on the same device)
const likeSermonBtn = document.getElementById("likeSermonBtn");
const likeCountEl = document.getElementById("likeCount");

likeSermonBtn.addEventListener("click", async () => {
  if (!currentSermonItem || !currentSermonItem.id) return;
  const likedKey = "pureword_liked_" + currentSermonItem.id;
  if (localStorage.getItem(likedKey)) return;

  localStorage.setItem(likedKey, "1");
  currentSermonItem.likes = (currentSermonItem.likes || 0) + 1;
  likeCountEl.textContent = currentSermonItem.likes;
  likeSermonBtn.classList.add("active");

  await db.rpc("increment_likes", { row_id: currentSermonItem.id });
});

// 2. Load & Post Comments for Active Sermon
const commentsList = document.getElementById("commentsList");
const commentCountEl = document.getElementById("commentCount");

async function loadComments(sermonId) {
  if (!sermonId) {
    commentsList.innerHTML = "";
    commentCountEl.textContent = "0";
    return;
  }
  const { data } = await db
    .from("comments")
    .select("*")
    .eq("sermon_id", sermonId)
    .order("created_at", { ascending: false });

  const list = data || [];
  commentCountEl.textContent = list.length;
  commentsList.innerHTML = list.length
    ? list.map((c) => `<div class="comment-item"><strong>${c.author_name}</strong>${c.content}</div>`).join("")
    : `<p style="color: var(--text-muted); font-size: 0.85rem;">Be the first to share a reflection on this sermon.</p>`;
}

document.getElementById("commentForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentSermonItem || !currentSermonItem.id) return;

  const author_name = document.getElementById("commentName").value.trim();
  const content = document.getElementById("commentInput").value.trim();
  if (!author_name || !content) return;

  await db.from("comments").insert([{ sermon_id: currentSermonItem.id, author_name, content }]);
  document.getElementById("commentInput").value = "";
  loadComments(currentSermonItem.id);
});

// 3. Real-Time Live Chat (Loads & subscribes when Live Stream is watched)
const liveChatBox = document.getElementById("liveChatBox");
const chatMessages = document.getElementById("chatMessages");
let chatSubscription = null;

async function startLiveChat() {
  liveChatBox.classList.remove("hidden");
  const { data } = await db
    .from("live_chat")
    .select("*")
    .order("created_at", { ascending: true })
    .limit(50);

  chatMessages.innerHTML = (data || [])
    .map((m) => `<div class="chat-msg"><strong>${m.sender_name}:</strong>${m.message}</div>`)
    .join("");
  chatMessages.scrollTop = chatMessages.scrollHeight;

  if (!chatSubscription) {
    chatSubscription = db
      .channel("public:live_chat")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "live_chat" }, (payload) => {
        const msg = payload.new;
        chatMessages.insertAdjacentHTML(
          "beforeend",
          `<div class="chat-msg"><strong>${msg.sender_name}:</strong>${msg.message}</div>`
        );
        chatMessages.scrollTop = chatMessages.scrollHeight;
      })
      .subscribe();
  }
}

document.getElementById("chatForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const sender_name = document.getElementById("chatName").value.trim();
  const message = document.getElementById("chatInput").value.trim();
  if (!sender_name || !message) return;

  await db.from("live_chat").insert([{ sender_name, message }]);
  document.getElementById("chatInput").value = "";
});

// 4. Render Vertical Sermon Shorts Row
function renderShorts() {
  const shortsSection = document.getElementById("shortsSection");
  const shortsGrid = document.getElementById("shortsGrid");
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
        <img src="${shortItem.thumbnail_url || DEFAULT_THUMB}" alt="${shortItem.title}" />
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



function loadStream(url, autoPlay = false) {
  if (!url) return;
  if (hlsInstance) {
    hlsInstance.destroy();
    hlsInstance = null;
  }

  // Check if the past sermon is an MP3 audio file
  const isAudioFile = url.toLowerCase().endsWith(".mp3") || url.toLowerCase().endsWith(".m4a");
  audioOverlay.classList.toggle("hidden", !isAudioFile && !isAudioOnly);

  if (isAudioFile || url.toLowerCase().endsWith(".mp4")) {
    // Direct MP3 or MP4 playback (no HLS needed)
    video.src = url;
    if (autoPlay) video.play().catch(() => {});
  } else if (typeof Hls !== "undefined" && Hls.isSupported()) {
    // HLS (.m3u8) adaptive streaming
    hlsInstance = new Hls({ startLevel: -1 });
    hlsInstance.loadSource(url);
    hlsInstance.attachMedia(video);
    hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
      if (autoPlay) video.play().catch(() => {});
    });
  } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
    video.src = url;
    if (autoPlay) video.play();
  }
}

// 3. Update Player Metadata & Play
function playSermon(item, autoPlay = true) {
  document.getElementById("currentCategory").textContent = item.category || "Sermon";
  document.getElementById("currentTitle").textContent = item.title;
  document.getElementById("currentSpeaker").textContent = item.speaker;
  document.getElementById("currentScripture").textContent = item.scripture || "";
  document.getElementById("currentDate").textContent = item.sermon_date || "Live Broadcast";
  document.getElementById("currentDescription").textContent = item.description || "";
  currentSermonItem = item;
const noteKey = "pureword_notes_" + (item.id || "live");
sermonNotesInput.value = localStorage.getItem(noteKey) || "";
notesSavedStatus.textContent = sermonNotesInput.value ? "Saved on this device" : "Ready for notes";


  loadStream(item.stream_url, autoPlay);
  window.scrollTo({ top: 0, behavior: "smooth" });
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


// 4. Render Sermon Cards
function renderSermons() {
  const query = searchInput.value.toLowerCase();
  sermonGrid.innerHTML = ""};

  const filtered = sermons.filter((sermon) => {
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
});
// 5. Fetch Sermons & Live Stream Status from Supabase


async function initApp() {
  sermonGrid.innerHTML = `<p style="color: var(--text-muted);">Loading sermons...</p>`;

  // Check Live Stream status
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

  // Fetch Archived Sermons (newest first)
  const { data: sermonList, error } = await db
    .from("sermons")
    .select("*")
    .order("sermon_date", { ascending: false });

  if (error) {
    console.error("Supabase fetch error:", error);
    sermonGrid.innerHTML = `<p style="color: #ef4444;">Failed to load sermons. Check your Supabase keys.</p>`;
    return;
  }

  sermons = sermonList || [];
  renderSermons();

  if (sermons.length > 0) {

  const isLiveBroadcast = !item.id;
  likeCountEl.textContent = item.likes || 0;
  likeSermonBtn.style.display = isLiveBroadcast ? "none" : "inline-block";

  if (isLiveBroadcast) {
    document.getElementById("commentsBox").classList.add("hidden");
    startLiveChat();
  } else {
    liveChatBox.classList.add("hidden");
    document.getElementById("commentsBox").classList.remove("hidden");
    loadComments(item.id);
  }


    playSermon(sermons[0], false);
  }
}

// 6. Audio-Only & Filter Listeners
toggleAudioBtn.addEventListener("click", () => {
  isAudioOnly = !isAudioOnly;
  toggleAudioBtn.classList.toggle("active", isAudioOnly);
  audioOverlay.classList.toggle("hidden", !isAudioOnly);

  if (hlsInstance) {
    hlsInstance.currentLevel = isAudioOnly ? 0 : -1;
  }
});

searchInput.addEventListener("input", renderSermons);

filterBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    filterBtns.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    activeCategory = btn.dataset.category;
    renderSermons();
  });
});

// Auto-save personal notes as user types
sermonNotesInput.addEventListener("input", () => {
  if (!currentSermonItem) return;
  const noteKey = "pureword_notes_" + (currentSermonItem.id || "live");
  localStorage.setItem(noteKey, sermonNotesInput.value);
  notesSavedStatus.textContent = "✓ Saved automatically";
});

// 1-Tap WhatsApp Sermon Share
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

// Copy Notes to Clipboard
copyNotesBtn.addEventListener("click", () => {
  if (!sermonNotesInput.value.trim()) return;
  navigator.clipboard.writeText(sermonNotesInput.value);
  copyNotesBtn.textContent = "✓ Copied!";
  setTimeout(() => (copyNotesBtn.textContent = "📋 Copy Notes"), 2000);
});

// Send Personal Notes + Sermon Info to WhatsApp
shareNotesWaBtn.addEventListener("click", () => {
  if (!currentSermonItem || !sermonNotesInput.value.trim()) {
    alert("Write some notes first before sharing.");
    return;
  }
  const notesMessage =
    `*Sermon Notes: ${currentSermonItem.title}*\n` +
    `Speaker: ${currentSermonItem.speaker}\n\n` +
    `${sermonNotesInput.value}\n\n` +
    `Watched ad-free on PureWord: ${window.location.origin}`;

  const waUrl = "https://api." + "https://whatsapp.com" + encodeURIComponent(notesMessage);
  window.open(waUrl, "_blank");
});
if (speakerFilter) {
  speakerFilter.addEventListener("change", () => {
    activeSpeaker = speakerFilter.value;
    renderSermons();
  });
}


// Start App
initApp();
sermons = sermonList || [];
populateSpeakers();
  populateSpeakers();
  renderShorts();
  renderSermons();
renderSermons();
