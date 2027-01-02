// WhatsApp and other apps read this page to build the link preview.
const SITE = "https://pureword.vercel.app";
const SUPABASE_URL = "https://npwtdtomqcsyesnjlmfs.supabase.co";
const KEY = "sb_publishable_VC9rSlt237zn6CaYAs0CRA_2cwnTCpN"; // public key, same as app.js

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

module.exports = async (req, res) => {
  const id = /^[\w-]{1,64}$/.test(req.query.id || "") ? req.query.id : "";
  let sermon = null;
  if (id) {
    try {
      const r = await fetch(
        `${SUPABASE_URL}/rest/v1/sermons?id=eq.${id}&select=title,speaker,scripture,description,thumbnail_url`,
        { headers: { apikey: KEY } }
      );
      if (r.ok) sermon = (await r.json())[0] || null;
    } catch {}
  }

  const target = sermon ? `/?sermon=${id}` : "/";
  const title = sermon ? `${sermon.title} | ${sermon.speaker}` : "PureWord | Ad-Free Sermon Library";
  const about =
    [sermon?.scripture, sermon?.description].filter(Boolean).join(" • ").slice(0, 200) ||
    "Watch ad-free on PureWord.";
  const image = /^https:\/\//.test(sermon?.thumbnail_url || "") ? sermon.thumbnail_url : `${SITE}/logo-header.png`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=300");
  res.end(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="PureWord">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(about)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:url" content="${SITE}${sermon ? "/s/" + id : "/"}">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${target}">
</head><body><a href="${target}">Open on PureWord</a></body></html>`);
};
