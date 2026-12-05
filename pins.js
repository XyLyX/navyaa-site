// Navyaa Pinterest pin generator.
// Builds 1000x1500 branded pins for every essay at build time and a release schedule
// (3 pins/day) that the /pins/feed-*.xml Netlify function drips out to Pinterest.
const fs = require("fs");
const path = require("path");
const Image = require("@11ty/eleventy-img");

const W = 1000, H = 1500;
const START = Date.parse("2026-12-04T05:00:00Z"); // first pins released at launch (one per board), 09:00 Dubai
const SLOTS_UTC = [5, 10, 16]; // 09:00, 14:00, 20:00 Dubai
const OUT = "_site/pins";

const C = { cream: "#F7F4EE", ink: "#151515", grey: "#5F5B55", line: "#D8D1C8", burgundy: "#6E3035" };
const PILLAR = { Love: "#6E3035", Self: "#3F4738", Life: "#7A5A2E", Soul: "#33405E" };

// Feed (board) for each topic; essays without a topic go to "reflections".
const FEEDS = {
  "Pulling Away": "pulling-away",
  "Breakups & Healing": "breakups-and-healing",
  "Overthinking": "overthinking",
  "Self-worth": "self-worth",
};
const KEYWORD = {
  "Pulling Away": "when someone pulls away",
  "Breakups & Healing": "healing after heartbreak",
  "Overthinking": "overthinking",
  "Self-worth": "self-worth",
};

const realCluster = (c) => (c && FEEDS[c] ? c : null);
const firstSentence = (s, max) => {
  s = String(s || "").replace(/\s+/g, " ").trim();
  const m = s.match(/^.*?[.!?](\s|$)/);
  let out = m && m[0].length > 40 ? m[0].trim() : s;
  if (out.length > max) out = out.slice(0, max).replace(/\s+\S*$/, "") + "…";
  return out;
};

function planPins(posts) {
  const perEssay = [];
  for (const p of posts) {
    const d = p.data;
    const cluster = realCluster(d.cluster);
    const base = {
      slug: p.fileSlug,
      url: "https://navyaa.blog" + p.url,
      essay: d.title,
      pillar: d.pillar,
      cluster,
      feed: cluster ? FEEDS[cluster] : "reflections",
      image: d.image,
    };
    const kw = cluster ? KEYWORD[cluster] : `${String(d.pillar || "life").toLowerCase()} and meaning`;
    const list = [];
    list.push({ ...base, type: "headline",
      headline: d.pin_title || d.seo_title || d.title,
      sub: firstSentence(d.excerpt || d.meta_description, 120),
      title: (d.pin_title || d.seo_title || d.title).slice(0, 100),
      description: `${d.meta_description || d.excerpt || ""} A personal essay on ${kw} from Navyaa.`.trim() });
    if (d.key_takeaway && d.key_takeaway.length > 30) {
      const q = firstSentence(d.key_takeaway, 190);
      list.push({ ...base, type: "quote", quote: q,
        title: `${q.length < 95 ? q : "Quote on " + kw}`.slice(0, 100),
        description: `${d.key_takeaway} From the essay "${d.title}" on Navyaa.` });
    }
    if (Array.isArray(d.faq) && d.faq[0] && d.faq[0].question) {
      const f = d.faq[0];
      list.push({ ...base, type: "question", question: f.question, answer: firstSentence(f.answer, 170),
        title: f.question.slice(0, 100), description: `${f.answer} Read more in "${d.title}" on Navyaa.` });
    }
    if (Array.isArray(d.journal_prompts) && d.journal_prompts.length >= 2) {
      list.push({ ...base, type: "prompts", prompts: d.journal_prompts.slice(0, 3),
        title: `Journal prompts for ${kw}`.slice(0, 100),
        description: `Journal prompts from the Navyaa essay "${d.title}": ${d.journal_prompts.slice(0, 3).join(" ")}` });
    }
    perEssay.push({ cluster, list });
  }
  // Release order: topic essays first, then the rest; rotate pin types so no essay floods a day.
  perEssay.sort((a, b) => (b.cluster ? 1 : 0) - (a.cluster ? 1 : 0));
  const ordered = [];
  for (let round = 0; round < 4; round++) for (const e of perEssay) if (e.list[round]) ordered.push(e.list[round]);
  // Rotate across boards so every board gets fresh pins each week.
  const byFeed = {};
  for (const pin of ordered) (byFeed[pin.feed] = byFeed[pin.feed] || []).push(pin);
  const queues = Object.values(byFeed), rotated = [];
  while (queues.some((q) => q.length)) for (const q of queues) if (q.length) rotated.push(q.shift());
  return rotated.map((pin, i) => {
    const day = Math.floor(i / SLOTS_UTC.length), slot = SLOTS_UTC[i % SLOTS_UTC.length];
    const release = new Date(START + day * 864e5 + (slot - 5) * 36e5).toISOString();
    const id = `${pin.slug}-${pin.type}`.toLowerCase().replace(/[^a-z0-9-]+/g, "").slice(0, 90);
    return { ...pin, id, release, img: `https://navyaa.blog/pins/${id}.jpg`,
      link: `${pin.url}?utm_source=pinterest&utm_medium=social&utm_campaign=${pin.type}` };
  });
}

// ---------- rendering ----------
let fonts;
function loadFonts() {
  if (fonts) return fonts;
  const f = (pkg, file) => fs.readFileSync(path.join(__dirname, "node_modules/@fontsource", pkg, "files", file));
  fonts = [
    { name: "Cormorant", data: f("cormorant-garamond", "cormorant-garamond-latin-600-normal.woff"), weight: 600, style: "normal" },
    { name: "Cormorant", data: f("cormorant-garamond", "cormorant-garamond-latin-500-italic.woff"), weight: 500, style: "italic" },
    { name: "DM Sans", data: f("dm-sans", "dm-sans-latin-400-normal.woff"), weight: 400, style: "normal" },
    { name: "DM Sans", data: f("dm-sans", "dm-sans-latin-500-normal.woff"), weight: 500, style: "normal" },
  ];
  return fonts;
}
const h = (type, style, children) => ({ type, props: { style: { display: "flex", ...style }, children } });
const T = (style, text) => h("div", { width: "100%", flexWrap: "wrap", ...style }, text); // wrapping text block
const INNER = W - 180;
const label = (txt, color) => h("div", { fontFamily: "DM Sans", fontSize: 24, letterSpacing: 5, fontWeight: 500, color }, txt.toUpperCase());

async function essayImageDataUrl(src) {
  if (!src) return null;
  try {
    const input = src.startsWith("http") ? src : path.join("src", decodeURI(src));
    const meta = await Image(input, { widths: [1000], formats: ["jpeg"], outputDir: ".cache/pin-src/", cacheOptions: { duration: "30d" } });
    return "data:image/jpeg;base64," + fs.readFileSync(meta.jpeg[0].outputPath).toString("base64");
  } catch (e) { return null; }
}

function headlineSize(t) { const n = t.length; return n < 40 ? 92 : n < 65 ? 80 : n < 95 ? 68 : 58; }

async function tree(pin) {
  const accent = PILLAR[pin.pillar] || C.burgundy;
  const tag = `Navyaa / ${pin.cluster || pin.pillar || "Essays"}`;
  const footer = (txt, color) => h("div", { justifyContent: "space-between", alignItems: "center", width: "100%" }, [
    h("div", { fontFamily: "Cormorant", fontSize: 38, letterSpacing: 10, color }, "NAVYAA"),
    h("div", { fontFamily: "DM Sans", fontSize: 22, letterSpacing: 4, color }, txt),
  ]);

  if (pin.type === "headline") {
    const img = await essayImageDataUrl(pin.image);
    return h("div", { width: W, height: H, flexDirection: "column", background: C.cream }, [
      img ? { type: "img", props: { src: img, width: W, height: 700, style: { width: W, height: 700, objectFit: "cover" } } }
          : h("div", { width: W, height: 700, background: `linear-gradient(150deg, ${C.ink}, ${accent})` }, []),
      h("div", { width: W, height: 8, background: accent }, []),
      h("div", { flexDirection: "column", flex: 1, padding: "60px 80px 56px", justifyContent: "space-between" }, [
        h("div", { flexDirection: "column", gap: 28, width: W - 160 }, [
          label(tag, accent),
          T({ fontFamily: "Cormorant", fontWeight: 600, fontSize: headlineSize(pin.headline), lineHeight: 1.08, color: C.ink }, pin.headline),
          T({ fontFamily: "DM Sans", fontSize: 30, lineHeight: 1.5, color: C.grey }, pin.sub),
        ]),
        footer("READ THE ESSAY", C.grey),
      ]),
    ]);
  }
  if (pin.type === "quote") {
    const size = pin.quote.length < 90 ? 76 : pin.quote.length < 140 ? 64 : 56;
    return h("div", { width: W, height: H, flexDirection: "column", justifyContent: "space-between", padding: "110px 90px 90px",
      background: `linear-gradient(160deg, ${C.ink} 0%, #24261F 60%, ${accent} 140%)` }, [
      label(tag, "#B5A99A"),
      h("div", { flexDirection: "column", gap: 40, width: INNER }, [
        h("div", { fontFamily: "Cormorant", fontSize: 200, lineHeight: 0.6, color: accent === C.burgundy ? "#9B4A52" : "#B5A99A" }, "“"),
        T({ fontFamily: "Cormorant", fontStyle: "italic", fontWeight: 500, fontSize: size, lineHeight: 1.3, color: C.cream }, pin.quote),
        T({ fontFamily: "DM Sans", fontSize: 26, color: "#B5A99A" }, `— from “${pin.essay}”`),
      ]),
      footer("SAVE FOR LATER", "#B5A99A"),
    ]);
  }
  if (pin.type === "question") {
    return h("div", { width: W, height: H, flexDirection: "column", justifyContent: "space-between", padding: "110px 90px 90px", background: C.cream,
      borderTop: `14px solid ${accent}` }, [
      label("A question worth sitting with", accent),
      h("div", { flexDirection: "column", gap: 44, width: INNER }, [
        T({ fontFamily: "Cormorant", fontWeight: 600, fontSize: headlineSize(pin.question), lineHeight: 1.12, color: accent }, pin.question),
        h("div", { width: 120, height: 3, background: accent }, []),
        T({ fontFamily: "DM Sans", fontSize: 32, lineHeight: 1.55, color: C.ink }, pin.answer),
      ]),
      footer("READ THE ESSAY  →", C.grey),
    ]);
  }
  // prompts
  return h("div", { width: W, height: H, flexDirection: "column", justifyContent: "space-between", padding: "110px 90px 90px", background: "#EFE9E0" }, [
    label("A moment with yourself", accent),
    h("div", { flexDirection: "column", gap: 50, width: INNER }, [
      h("div", { fontFamily: "Cormorant", fontWeight: 600, fontSize: 68, lineHeight: 1.1, color: C.ink }, `${pin.prompts.length} journal prompts`),
      ...pin.prompts.map((p, i) => h("div", { gap: 26, alignItems: "flex-start" }, [
        h("div", { fontFamily: "Cormorant", fontWeight: 600, fontSize: 56, color: accent, width: 50 }, String(i + 1)),
        h("div", { fontFamily: "Cormorant", fontStyle: "italic", fontWeight: 500, fontSize: 44, lineHeight: 1.3, color: C.ink, flex: 1, flexWrap: "wrap" }, p),
      ])),
    ]),
    footer("SAVE FOR LATER", C.grey),
  ]);
}

async function renderPins(pins) {
  const satori = require("satori").default || require("satori");
  const { Resvg } = require("@resvg/resvg-js");
  const sharp = require("sharp");
  fs.mkdirSync(OUT, { recursive: true });
  let made = 0;
  for (const pin of pins) {
    const file = path.join(OUT, pin.id + ".jpg");
    const hashFile = path.join(".cache/pin-keys", pin.id + ".key");
    fs.mkdirSync(".cache/pin-keys", { recursive: true });
    const key = JSON.stringify([pin.headline, pin.sub, pin.quote, pin.question, pin.answer, pin.prompts, pin.image, pin.pillar, pin.cluster, 3]);
    if (fs.existsSync(file) && fs.existsSync(hashFile) && fs.readFileSync(hashFile, "utf8") === key) continue;
    try {
      const svg = await satori(await tree(pin), { width: W, height: H, fonts: loadFonts() });
      const png = new Resvg(svg, { fitTo: { mode: "width", value: W } }).render().asPng();
      await sharp(png).jpeg({ quality: 84, mozjpeg: true }).toFile(file);
      fs.writeFileSync(hashFile, key);
      made++;
    } catch (e) { console.warn(`[pins] ${pin.id}: ${e.message}`); }
  }
  console.log(`[pins] ${pins.length} pins planned, ${made} rendered`);
}

module.exports = { planPins, renderPins };
