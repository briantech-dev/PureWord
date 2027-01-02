// Kiswahili version of buttons, menus and messages. Sermon titles and other content stay as written.
(() => {
  const SW = {
    "Search sermons, speakers, or scripture...": "Tafuta mahubiri, wahubiri au maandiko...",
    "👤 Sign in": "👤 Ingia", "👤 My account": "👤 Akaunti yangu",
    "📅 Events": "📅 Matukio", "📖 Reading Plans": "📖 Mipango ya Kusoma",
    "● LIVE NOW": "● MOJA KWA MOJA", "● LIVE": "● MOJA KWA MOJA", "Watch Live": "Tazama Sasa",
    "🎧 Audio Only (Save Data)": "🎧 Sauti Pekee (Okoa Data)", "Audio-Only Mode Active": "Sauti Pekee Imewashwa",
    "Saving mobile data. Video stream paused.": "Unaokoa data. Video imesimamishwa.",
    "⬇ Download Audio": "⬇ Pakua Sauti", "✓ Downloaded (remove)": "✓ Imepakuliwa (ondoa)", "Downloading...": "Inapakua...",
    "📲 Share on WhatsApp": "📲 Shiriki WhatsApp", "🤍 Save": "🤍 Hifadhi", "❤️ Saved": "❤️ Imehifadhiwa",
    "🌙 Sleep: Off": "🌙 Kipima muda: Zima",
    "📝 My Personal Study Notes": "📝 Maelezo Yangu ya Kujifunza",
    "Write key takeaways, Bible verses, or prayer points for this message...": "Andika mafunzo, mistari ya Biblia au hoja za maombi...",
    "Ready for notes": "Tayari kwa maelezo", "✓ Saved automatically": "✓ Imehifadhiwa",
    "Saved on this device": "Imehifadhiwa kwenye kifaa hiki",
    "📋 Copy Notes": "📋 Nakili Maelezo", "📲 Send Notes to WhatsApp": "📲 Tuma Maelezo WhatsApp",
    "⏱ + Insert Timestamp": "⏱ + Weka Muda",
    "▶ Continue Listening": "▶ Endelea Kusikiliza", "⚡ Sermon Shorts": "⚡ Mahubiri Mafupi",
    "Public Sermon Library": "Maktaba ya Mahubiri", "Loading sermons...": "Inapakia mahubiri...",
    "All Topics": "Mada Zote", "All Languages": "Lugha Zote", "All Churches": "Makanisa Yote",
    "❤️ Saved ": "❤️ Yaliyohifadhiwa", "🏛️ Following": "🏛️ Unaofuata",
    "+ Follow church": "+ Fuata kanisa", "✓ Following": "✓ Unafuata",
    "No sermons matched your filter.": "Hakuna mahubiri yanayolingana.",
    "🤝 Tithe, Offering & Ministry Support": "🤝 Zaka, Sadaka na Kusaidia Huduma",
    "🙏 Prayer Request / Altar Call Decision": "🙏 Ombi la Maombi / Uamuzi wa Wokovu",
    "Send privately to church": "Tuma kwa siri kwa kanisa", "Sign in to send privately": "Ingia ili utume kwa siri",
    "Send via WhatsApp": "Tuma kwa WhatsApp", "📋 Copy Till": "📋 Nakili Till", "📋 Copy Paybill": "📋 Nakili Paybill",
    "Please type your prayer request first.": "Tafadhali andika ombi lako kwanza.",
    "Sent. Only you and the church can see it.": "Limetumwa. Ni wewe na kanisa tu mnaoweza kuliona.",
    "PureWord Public Library • 100% Ad-Free & Distraction-Free": "Maktaba ya PureWord • Bila Matangazo",
    "← Back to sermons": "← Rudi kwa mahubiri",
    "Sign in": "Ingia", "Create account": "Fungua akaunti", "Create an account": "Fungua akaunti",
    "I already have an account": "Tayari nina akaunti", "Forgot password?": "Umesahau nenosiri?",
    "Your name": "Jina lako", "Email": "Barua pepe", "Password (at least 8 characters)": "Nenosiri (angalau herufi 8)",
    "Sign out": "Ondoka", "Unfollow": "Acha kufuata", "Churches you follow:": "Makanisa unayofuata:",
    "You are not following any churches yet.": "Bado hufuati kanisa lolote.",
    "Register your church": "Sajili kanisa lako", "My church": "Kanisa langu", "Send for approval": "Tuma ili liidhinishwe",
    "🔔 Turn on notifications": "🔔 Washa arifa", "🔕 Turn off notifications": "🔕 Zima arifa",
    "Upcoming Events": "Matukio Yajayo", "No upcoming events yet.": "Hakuna matukio yajayo bado.",
    "Reading Plans": "Mipango ya Kusoma", "No reading plans yet.": "Hakuna mipango ya kusoma bado.",
    "← All plans": "← Mipango yote", "Read passage": "Soma kifungu", "Watch sermon": "Tazama mahubiri",
    "Loading...": "Inapakia...", "Share": "Shiriki",
    "Get an alert when a church you follow posts or goes live. On iPhone, first add PureWord to your Home Screen.": "Pata arifa kanisa unalofuata linapochapisha au kurusha moja kwa moja. Kwenye iPhone, kwanza weka PureWord kwenye skrini ya mwanzo."
  };
  const SKIP = "#currentTitle,#currentDescription,#currentSpeaker,.sermon-card h3,.short-info h4,.continue-card strong,#scriptureVerseBody,.user-content,textarea,script,style";

  let lang = "en";
  try { lang = localStorage.getItem("pureword_ui_lang") || "en"; } catch {}
  const t = (text) => {
    const key = text.trim();
    // the Saved tab and the Save button share a label
    if (lang !== "sw") return text;
    if (SW[key]) return text.replace(key, SW[key]);
    return text.replace(/^All Ministers( \(\d+\))?$/, "Wahubiri Wote$1");
  };

  function walk(node) {
    if (node.nodeType === 3) {
      if (!node.parentElement?.closest(SKIP)) {
        const next = t(node.nodeValue);
        if (next !== node.nodeValue) node.nodeValue = next;
      }
      return;
    }
    if (node.nodeType !== 1) return;
    if (node.placeholder && SW[node.placeholder] && lang === "sw") node.placeholder = SW[node.placeholder];
    if (node.matches(SKIP)) return;
    node.childNodes.forEach(walk);
  }

  document.addEventListener("DOMContentLoaded", () => {
    const button = document.getElementById("langBtn");
    if (button) {
      button.textContent = lang === "sw" ? "English" : "Kiswahili";
      button.onclick = () => {
        localStorage.setItem("pureword_ui_lang", lang === "sw" ? "en" : "sw");
        location.reload();
      };
    }
    if (lang !== "sw") return;
    document.documentElement.lang = "sw";
    const nativeAlert = window.alert.bind(window);
    window.alert = (m) => nativeAlert(t(String(m)));
    walk(document.body);
    new MutationObserver((changes) =>
      changes.forEach((c) => (c.type === "characterData" ? walk(c.target) : c.addedNodes.forEach(walk)))
    ).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
})();
