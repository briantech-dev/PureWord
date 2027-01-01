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

const BIBLE_TRANSLATIONS = [
  { code: "web", label: "WEB (Modern English)" },
  { code: "kjv", label: "KJV (King James)" },
  { code: "asv", label: "ASV (American Standard)" },
  { code: "bbe", label: "BBE (Basic English)" }
];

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
  const hrs = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (hrs > 0) {
    return `${hrs}:${m < 10 ? "0" : ""}${m}:${s < 10 ? "0" : ""}${s}`;
  }
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function parseTimecodeToSeconds(tc) {
  const parts = tc.split(":").map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function renderClickableTimestamps(notesText) {
  const pillBar = document.getElementById("noteTimestampPills");
  if (!pillBar) return;

  const matches = [...new Set((notesText || "").match(/\[(\d{1,2}:\d{2}(?::\d{2})?)\]/g) || [])];
  if (matches.length === 0) {
    pillBar.innerHTML = "";
    pillBar.classList.add("hidden");
    return;
  }

  pillBar.classList.remove("hidden");
  pillBar.innerHTML = `<span style="font-size:0.78rem; opacity:0.75; margin-right:6px;">Jump to:</span>`;

  matches.forEach((tag) => {
    const cleanTime = tag.replace(/[\[\]]/g, "");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = `⏱ ${cleanTime}`;
    btn.style.cssText =
      "padding:3px 8px; margin:2px; border-radius:999px; font-size:0.78rem; cursor:pointer; background:rgba(56,189,248,0.15); color:#38bdf8; border:1px solid rgba(56,189,248,0.35);";
    btn.addEventListener("click", () => {
      if (video) {
        video.currentTime = parseTimecodeToSeconds(cleanTime);
        video.play().catch(() => {});
        video.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
    pillBar.appendChild(btn);
  });
}

async function fetchAndRenderScripture(ref) {
  if (!scriptureBox || !ref) return;
  const savedTranslation = localStorage.getItem("pureword_bible_version") || "web";
  const primaryRef = ref.split(";")[0].trim();

  scriptureBox.classList.remove("hidden");
  scriptureBox.dataset.ref = ref;
  scriptureBox.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap;">
      <strong style="color:#f59e0b;">📖 ${ref}</strong>
      <div style="display:flex; align-items:center; gap:6px;">
        <select id="bibleTranslationSelect" style="padding:3px 6px; border-radius:6px; font-size:0.78rem; background:rgba(15,23,42,0.9); color:#f8fafc; border:1px solid rgba(245,158,11,0.4);">
          ${BIBLE_TRANSLATIONS.map(
            (t) =>
              `<option value="${t.code}" ${t.code === savedTranslation ? "selected" : ""}>${t.label}</option>`
          ).join("")}
        </select>
        <button type="button" id="closeScriptureBtn" style="background:none; border:none; color:inherit; cursor:pointer; font-size:1rem;">✕</button>
      </div>
    </div>
    <div id="scriptureVerseBody" style="opacity:0.85;">Loading passage...</div>
  `;

  document.getElementById("closeScriptureBtn").onclick = () =>
    scriptureBox.classList.add("hidden");

  const selectEl = document.getElementById("bibleTranslationSelect");
  if (selectEl) {
    selectEl.addEventListener("change", () => {
      localStorage.setItem("pureword_bible_version", selectEl.value);
      fetchAndRenderScripture(ref);
    });
  }

  const verseBody = document.getElementById("scriptureVerseBody");
  try {
    const apiEndpoint =
      "https://bible-api.com/" +
      encodeURIComponent(primaryRef) +
      "?translation=" +
      encodeURIComponent(savedTranslation);
    const res = await fetch(apiEndpoint);
    const data = await res.json();
    if (data && data.text) {
      verseBody.innerHTML = `
        <div>"${data.text.trim().replace(/\n+/g, " ")}"</div>
        <div style="font-size:0.75rem; opacity:0.7; margin-top:4px;">— ${data.reference} (${data.translation_name || savedTranslation.toUpperCase()})</div>
      `;
    } else {
      verseBody.textContent = "Passage preview unavailable for this reference.";
    }
  } catch {
    verseBody.textContent = "Could not load passage offline.";
  }
}

function getDirectSermonUrl(item) {
  const url = new URL(window.location.origin + window.location.pathname);
  if (item && item.id) {
    url.searchParams.set("sermon", item.id);
  }
  return url.toString();
}
function getMinistryChannelUrl(speakerName) {
  const url = new URL(window.location.origin + window.location.pathname);
  if (speakerName && speakerName !== "All") {
    url.searchParams.set("speaker", speakerName);
  }
  return url.toString();
}

function syncSpeakerUrlParam(speakerName) {
  if (!window.history || !window.history.replaceState) return;
  const url = new URL(window.location.href);
  url.searchParams.delete("sermon");
  if (speakerName && speakerName !== "All") {
    url.searchParams.set("speaker", speakerName);
  } else {
    url.searchParams.delete("speaker");
  }
  window.history.replaceState({}, "", url.toString());
}

function updateMinistryBanner() {
  let banner = document.getElementById("ministryChannelBanner");
  if (!banner && sermonGrid) {
    banner = document.createElement("div");
    banner.id = "ministryChannelBanner";
    banner.className = "hidden";
    banner.style.cssText =
      "margin: 0 0 18px; padding: 14px 16px; border-radius: 12px; background: linear-gradient(135deg, rgba(16,185,129,0.14), rgba(56,189,248,0.1)); border: 1px solid rgba(16,185,129,0.35); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;";
    sermonGrid.parentElement.insertBefore(banner, sermonGrid);
  }
  if (!banner) return;

  if (!activeSpeaker || activeSpeaker === "All") {
    banner.classList.add("hidden");
    banner.style.display = "none";
    return;
  }

  const ministrySermons = sermons.filter((s) => !s.is_short && s.speaker === activeSpeaker);
  const seriesCount = new Set(ministrySermons.map((s) => s.series_name).filter(Boolean)).size;
  const channelLink = getMinistryChannelUrl(activeSpeaker);

  banner.classList.remove("hidden");
  banner.style.display = "flex";
  banner.innerHTML = `
    <div>
      <div style="font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.05em; color: #10b981; font-weight: 700;">
        🏛️ Dedicated Ministry Channel
      </div>
      <h3 style="margin: 2px 0; font-size: 1.15rem;">${activeSpeaker}</h3>
      <div style="font-size: 0.85rem; opacity: 0.82;">
        ${ministrySermons.length} Message${ministrySermons.length === 1 ? "" : "s"}${seriesCount > 0 ? ` • ${seriesCount} Series` : ""} • 100% Ad-Free
      </div>
    </div>
    <div style="display: flex; gap: 8px; flex-wrap: wrap;">
      <button type="button" id="copyChannelLinkBtn" style="padding: 8px 12px; border-radius: 8px; font-size: 0.84rem; cursor: pointer; background: #10b981; color: #042f2e; font-weight: 600; border: none;">
        🔗 Copy Channel Link
      </button>
      <button type="button" id="shareChannelWaBtn" style="padding: 8px 12px; border-radius: 8px; font-size: 0.84rem; cursor: pointer; background: rgba(56,189,248,0.18); color: #38bdf8; border: 1px solid rgba(56,189,248,0.4); font-weight: 600;">
        📲 Share on WhatsApp
      </button>
      <button type="button" id="exitChannelBtn" style="padding: 8px 12px; border-radius: 8px; font-size: 0.84rem; cursor: pointer; background: rgba(255,255,255,0.08); color: inherit; border: 1px solid rgba(255,255,255,0.15);">
        ✕ All Ministries
      </button>
    </div>
  `;

  document.getElementById("copyChannelLinkBtn").onclick = () => {
    navigator.clipboard.writeText(channelLink);
    const btn = document.getElementById("copyChannelLinkBtn");
    btn.textContent = "✓ Link Copied!";
    setTimeout(() => (btn.textContent = "🔗 Copy Channel Link"), 2000);
  };

  document.getElementById("shareChannelWaBtn").onclick = () => {
    const msg = `Listen to all messages from *${activeSpeaker}* ad-free on PureWord:\n${channelLink}`;
    window.open(`https://wa.me/?text={encodeURIComponent(msg)}`, "_blank");
  };

  document.getElementById("exitChannelBtn").onclick = () => {
    activeSpeaker = "All";
    if (speakerFilter) speakerFilter.value = "All";
    syncSpeakerUrlParam("All");
    updateMinistryBanner();
    renderShorts();
    renderSermons();
  };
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

    const timers = [0, 15, 30, 60];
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

  // Interactive Scripture Reader Box with Translation Switcher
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

    currentScriptureEl.addEventListener("click", () => {
      const ref = (currentScriptureEl.dataset.rawRef || currentScriptureEl.textContent)
        .replace(/[•📖]/g, "")
        .trim();
      if (!ref) return;

      if (!scriptureBox.classList.contains("hidden") && scriptureBox.dataset.ref === ref) {
        scriptureBox.classList.add("hidden");
        return;
      }

      fetchAndRenderScripture(ref);
    });
  }

  // Timestamped Study Notes Toolbar & Jump Pills
  if (sermonNotesInput && !document.getElementById("addTimestampBtn")) {
    const toolbar = document.createElement("div");
    toolbar.style.cssText =
      "display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; gap:8px;";

    const tsBtn = document.createElement("button");
    tsBtn.type = "button";
    tsBtn.id = "addTimestampBtn";
    tsBtn.textContent = "⏱ + Insert Timestamp";
    tsBtn.style.cssText =
      "padding:5px 10px; border-radius:8px; font-size:0.82rem; cursor:pointer; background:rgba(245,158,11,0.15); color:#f59e0b; border:1px solid rgba(245,158,11,0.4);";

    tsBtn.addEventListener("click", () => {
      const stamp = `[${formatSeconds(video ? video.currentTime : 0)}] `;
      const start = sermonNotesInput.selectionStart ?? sermonNotesInput.value.length;
      const prefix = start > 0 && sermonNotesInput.value[start - 1] !== "\n" ? "\n" : "";
      const insertion = prefix + stamp;

      sermonNotesInput.value =
        sermonNotesInput.value.slice(0, start) +
        insertion +
        sermonNotesInput.value.slice(start);

      sermonNotesInput.focus();
      sermonNotesInput.selectionStart = sermonNotesInput.selectionEnd = start + insertion.length;
      sermonNotesInput.dispatchEvent(new Event("input"));
    });

    toolbar.appendChild(tsBtn);
    sermonNotesInput.parentElement.insertBefore(toolbar, sermonNotesInput);

    const pillBar = document.createElement("div");
    pillBar.id = "noteTimestampPills";
    pillBar.className = "hidden";
    pillBar.style.cssText = "margin-top:6px; display:flex; flex-wrap:wrap; align-items:center;";
    sermonNotesInput.insertAdjacentElement("afterend", pillBar);
  }

  // Series Playlist Box under the player
  if (sermonNotesInput && !document.getElementById("seriesPlaylistBox")) {
    const seriesBox = document.createElement("div");
    seriesBox.id = "seriesPlaylistBox";
    seriesBox.className = "hidden";
    seriesBox.style.cssText =
      "margin: 14px 0; padding: 14px; border-radius: 12px; background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.3);";

    const notesContainer = sermonNotesInput.parentElement;
    if (notesContainer) {
      notesContainer.parentElement.insertBefore(seriesBox, notesContainer);
    }
  }
  // Ministry Giving & Prayer Request Box
  if (sermonNotesInput && !document.getElementById("ministryConnectBox")) {
    const ministryBox = document.createElement("div");
    ministryBox.id = "ministryConnectBox";
    ministryBox.className = "hidden";
    ministryBox.style.cssText =
      "margin: 14px 0; padding: 14px; border-radius: 12px; background: rgba(245, 158, 11, 0.07); border: 1px solid rgba(245, 158, 11, 0.3);";

    const notesContainer = sermonNotesInput.parentElement;
    if (notesContainer) {
      notesContainer.parentElement.insertBefore(ministryBox, notesContainer);
    }
  }

  // Auto-play next episode in the same series when video ends
  if (video && !video.dataset.seriesListenerAttached) {
    video.dataset.seriesListenerAttached = "true";
    video.addEventListener("ended", () => {
      if (!currentSermonItem || !currentSermonItem.series_name) return;
      const episodes = getSeriesEpisodes(currentSermonItem.series_name);
      const currentIndex = episodes.findIndex((ep) => ep.id === currentSermonItem.id);
      if (currentIndex !== -1 && currentIndex + 1 < episodes.length) {
        playSermon(episodes[currentIndex + 1], true);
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

function getSeriesEpisodes(seriesName) {
  if (!seriesName) return [];
  return sermons
    .filter((s) => !s.is_short && s.series_name === seriesName)
    .sort((a, b) => {
      const partA = a.series_part ?? 999;
      const partB = b.series_part ?? 999;
      if (partA !== partB) return partA - partB;
      return new Date(a.created_at) - new Date(b.created_at);
    });
}

function renderSeriesBox(item) {
  const seriesBox = document.getElementById("seriesPlaylistBox");
  if (!seriesBox) return;

  if (!item || !item.series_name) {
    seriesBox.classList.add("hidden");
    return;
  }

  const episodes = getSeriesEpisodes(item.series_name);
  if (episodes.length <= 1) {
    seriesBox.classList.add("hidden");
    return;
  }

  seriesBox.classList.remove("hidden");
  seriesBox.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;"> <strong style="color:#10b981; font-size:0.95rem;">📚 Series: ${item.series_name}</strong> <span style="font-size:0.8rem; opacity:0.8;">${episodes.length} Parts</span> </div> <div id="seriesEpisodeList" style="display:flex; flex-direction:column; gap:6px;"></div>`;

  const listEl = seriesBox.querySelector("#seriesEpisodeList");
  episodes.forEach((ep, idx) => {
    const isCurrent = ep.id === item.id;
    const partLabel = ep.series_part ? `Part ${ep.series_part}` : `Part ${idx + 1}`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.style.cssText = `display:flex; justify-content:space-between; align-items:center; text-align:left; padding:8px 10px; border-radius:8px; cursor:pointer; font-size:0.88rem; border: 1px solid ${isCurrent ? "#f59e0b" : "rgba(255,255,255,0.1)"}; background: ${isCurrent ? "rgba(245, 158, 11, 0.16)" : "rgba(0,0,0,0.2)"}; color: inherit;`;
    btn.innerHTML = `<span> <strong style="color:${isCurrent ? "#f59e0b" : "#10b981"};">${partLabel}:</strong> ${ep.title} </span> <span style="font-size:0.78rem; opacity:0.75; margin-left:8px;">${isCurrent ? "▶ Playing" : ep.duration || ""}</span>`;
    if (!isCurrent) {
      btn.addEventListener("click", () => playSermon(ep, true));
    }
    listEl.appendChild(btn);
  });
}
function renderMinistryBox(item) {
  const box = document.getElementById("ministryConnectBox");
  if (!box) return;

  const hasGiving = item && (item.mpesa_paybill || item.mpesa_till);
  const hasPrayer = item && item.pastor_whatsapp;

  if (!hasGiving && !hasPrayer) {
    box.classList.add("hidden");
    return;
  }

  box.classList.remove("hidden");

  let givingHtml = "";
  if (hasGiving) {
    const numberToCopy = item.mpesa_till || item.mpesa_paybill;
    const labelText = item.mpesa_till
      ? `Buy Goods Till: <strong>${item.mpesa_till}</strong>`
      : `Paybill: <strong>${item.mpesa_paybill}</strong>${item.mpesa_account ? ` • Acc: <strong>${item.mpesa_account}</strong>` : ""}`;

    givingHtml = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding-bottom:${hasPrayer ? "10px" : "0"}; border-bottom:${hasPrayer ? "1px solid rgba(255,255,255,0.1)" : "none"};">
        <div>
          <div style="font-size:0.8rem; color:#f59e0b; font-weight:600;">🤝 Tithe, Offering & Ministry Support</div>
          <div style="font-size:0.9rem; margin-top:2px;">${labelText}</div>
        </div>
        <button type="button" id="copyMpesaBtn" style="padding:6px 12px; border-radius:8px; font-size:0.82rem; cursor:pointer; background:#10b981; color:#042f2e; font-weight:600; border:none;">
          📋 Copy ${item.mpesa_till ? "Till" : "Paybill"}
        </button>
      </div>
    `;
  }

  let prayerHtml = "";
  if (hasPrayer) {
    prayerHtml = `
      <div style="margin-top:${hasGiving ? "10px" : "0"};">
        <div style="font-size:0.82rem; color:#38bdf8; font-weight:600; margin-bottom:6px;">🙏 Prayer Request / Altar Call Decision</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <input type="text" id="prayerRequestInput" placeholder="Write a prayer request or salvation decision for ${item.speaker}..." style="flex:1; min-width:200px; padding:8px 10px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:rgba(0,0,0,0.25); color:inherit; font-size:0.88rem;" />
          <button type="button" id="sendPrayerWaBtn" style="padding:8px 14px; border-radius:8px; font-size:0.85rem; cursor:pointer; background:#38bdf8; color:#0f172a; font-weight:600; border:none;">
            Send via WhatsApp
          </button>
        </div>
      </div>
    `;
  }

  box.innerHTML = givingHtml + prayerHtml;

  const copyBtn = document.getElementById("copyMpesaBtn");
  if (copyBtn) {
    const val = item.mpesa_till || item.mpesa_paybill;
    copyBtn.addEventListener("click", () => {
      navigator.clipboard.writeText(val);
      copyBtn.textContent = "✓ Copied!";
      setTimeout(() => (copyBtn.textContent = `📋 Copy ${item.mpesa_till ? "Till" : "Paybill"}`), 2000);
    });
  }

  const prayerBtn = document.getElementById("sendPrayerWaBtn");
  if (prayerBtn) {
    prayerBtn.addEventListener("click", () => {
      const msg = document.getElementById("prayerRequestInput")?.value.trim();
      if (!msg) {
        alert("Please type your prayer request first.");
        return;
      }
      const cleanPhone = item.pastor_whatsapp.replace(/[^\d]/g, "");
      const fullText = `Hello ${item.speaker}, I just listened to "${item.title}" on PureWord and would like to share this prayer request:\n\n"${msg}"`;
      window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(fullText)}`, "_blank");
    });
  }
}

function playSermon(item, autoPlay = true) {
  currentSermonItem = item;
  document.getElementById("currentCategory").textContent = item.category || "Sermon";
  document.getElementById("currentTitle").textContent = item.title;
  document.getElementById("currentSpeaker").textContent = item.speaker;

  const speakerEl = document.getElementById("currentSpeaker");
  if (speakerEl) {
    speakerEl.textContent = item.speaker;
    speakerEl.style.cursor = "pointer";
    speakerEl.style.textDecoration = "underline";
    speakerEl.title = `View all messages from ${item.speaker}`;
    speakerEl.onclick = () => {
      if (!item.speaker) return;
      activeSpeaker = item.speaker;
      if (speakerFilter) speakerFilter.value = item.speaker;
      syncSpeakerUrlParam(item.speaker);
      updateMinistryBanner();
      renderShorts();
      renderSermons();
      document.getElementById("ministryChannelBanner")?.scrollIntoView({ behavior: "smooth", block: "center" });
    };
  }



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
  renderSeriesBox(item);
    renderMinistryBox(item);


  if (sermonNotesInput) {
    const noteKey = "pureword_notes_" + (item.id || "live");
    sermonNotesInput.value = localStorage.getItem(noteKey) || "";
    renderClickableTimestamps(sermonNotesInput.value);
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
      existingBtns[existingBtns.length - 1].insertAdjacentElement("afterend", savedTab);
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
      (sermon.series_name && sermon.series_name.toLowerCase().includes(query)) ||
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
        ${sermon.series_name ? `<div style="font-size:0.78rem; color:#10b981; margin:4px 0 2px;">📚 ${sermon.series_name}${sermon.series_part ? ` • Pt. ${sermon.series_part}` : ""}</div>` : ""}
        <h3>${sermon.title}</h3>
        <p class="meta">${sermon.speaker} ${sermon.scripture ? "• " + sermon.scripture : ""}</p>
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

  const params = new URLSearchParams(window.location.search);
  const urlSpeaker = params.get("speaker");
  if (urlSpeaker) {
    const matchedSpeaker = sermons.find(
      (s) => s.speaker && s.speaker.toLowerCase() === urlSpeaker.trim().toLowerCase()
    )?.speaker;

    if (matchedSpeaker) {
      activeSpeaker = matchedSpeaker;
      if (speakerFilter) speakerFilter.value = matchedSpeaker;
    }
  }

  updateMinistryBanner();
  bindCategoryButtons();
  renderShorts();
  renderSermons();

  const sharedSermonId = params.get("sermon");
  const sharedMatch = sharedSermonId
    ? sermons.find((s) => String(s.id) === String(sharedSermonId))
    : null;

  const channelPool =
    activeSpeaker !== "All"
      ? sermons.filter((s) => s.speaker === activeSpeaker)
      : sermons;

  const initialSermon =
    sharedMatch || channelPool.find((s) => !s.is_short) || channelPool[0];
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
    syncSpeakerUrlParam(activeSpeaker);
    updateMinistryBanner();
    renderShorts();
    renderSermons();
  });
}


if (sermonNotesInput) {
  sermonNotesInput.addEventListener("input", () => {
    if (!currentSermonItem) return;
    const noteKey = "pureword_notes_" + (currentSermonItem.id || "live");
    localStorage.setItem(noteKey, sermonNotesInput.value);
    renderClickableTimestamps(sermonNotesInput.value);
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

    const waUrl = "https://wa.me/?text=" + encodeURIComponent(shareText);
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

    const waUrl = "https://wa.me/?text=" + encodeURIComponent(notesMessage);
    window.open(waUrl, "_blank");
  });
}
function renderShorts() {
  const shortsSection = document.getElementById("shortsSection");
  const shortsGrid = document.getElementById("shortsGrid");
  const shortsList = sermons.filter(
    (s) => s.is_short && (activeSpeaker === "All" || s.speaker === activeSpeaker)
  );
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

