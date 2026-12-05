const { DateTime } = (() => {
  // Tiny built-in date formatter (avoid adding luxon as a dependency)
  return {
    DateTime: {
      fromJSDate: (d) => ({
        toFormat: (fmt) => {
          const months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
          const day = d.getDate();
          const month = months[d.getMonth()];
          const year = d.getFullYear();
          if (fmt === "LLLL d, yyyy") return `${month} ${day}, ${year}`;
          if (fmt === "LLL d, yyyy") return `${month.slice(0,3)} ${day}, ${year}`;
          return d.toISOString();
        }
      })
    }
  };
})();

const PILLARS = ["Love", "Self", "Life", "Soul"];
const PILLAR_SUBS = {
  Love: "Relationships, Attachment, Heartbreak",
  Self: "Identity, Loneliness, Overthinking",
  Life: "Freedom, Ambition, Reinvention",
  Soul: "Meaning, Mortality, Spirituality",
};

function slugify(str) {
  return String(str)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function readingTime(content) {
  if (!content) return 1;
  const text = String(content).replace(/<[^>]+>/g, " ");
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

function trimWords(content, n) {
  if (!content) return "";
  const text = String(content).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const words = text.split(" ");
  if (words.length <= n) return text;
  return words.slice(0, n).join(" ") + "â€¦";
}

const Image = require("@11ty/eleventy-img");
const path = require("path");

// Responsive WebP versions of every <img> (local uploads and old WordPress-hosted images).
// Downloads remote images at build time, so they end up self-hosted under /img/.
// If an image fails, the original tag is kept, so a bad image can never break the build.
async function optimiseImg(tag, isFirst) {
  const srcM = tag.match(/\ssrc="([^"]+)"/);
  if (!srcM || /\ssrcset=/.test(tag)) return tag;
  let src = srcM[1];
  if (src.startsWith("data:") || src.endsWith(".svg")) return tag;
  const altM = tag.match(/\salt="([^"]*)"/);
  const alt = altM ? altM[1] : "";
  const input = src.startsWith("http") ? src : path.join("src", decodeURI(src));
  let attrs = `loading="${isFirst ? "eager" : "lazy"}" decoding="async"${isFirst ? ' fetchpriority="high"' : ""}`;
  try {
    const nameBase = (slugify(alt || path.basename(src).replace(/\.[a-z]+$/i, "")) || "image").slice(0, 60);
    const meta = await Image(input, {
      widths: [480, 960, 1600],
      formats: ["webp"],
      outputDir: "_site/img/",
      urlPath: "/img/",
      cacheOptions: { duration: "30d" },
      filenameFormat: (id, s, width, format) => `${nameBase}-${id.slice(0, 6)}-${width}.${format}`,
    });
    const set = meta.webp;
    const mid = set.find((i) => i.width >= 960) || set[set.length - 1];
    const srcset = set.map((i) => i.srcset).join(", ");
    attrs += ` srcset="${srcset}" sizes="${isFirst ? "100vw" : "(max-width: 720px) 100vw, 50vw"}" width="${mid.width}" height="${mid.height}"`;
    tag = tag.replace(srcM[0], ` src="${mid.url}"`);
  } catch (e) {
    console.warn(`[img] kept original for ${src}: ${e.message}`);
  }
  return tag.replace(/<img/, `<img ${attrs}`);
}

module.exports = function (eleventyConfig) {
  // Share-preview images: copy any remote (old WordPress) image to /img/ as a 1200px JPEG
  // and return its absolute navyaa.blog URL. Falls back to the original URL if the copy fails.
  eleventyConfig.addNunjucksAsyncFilter("selfHost", async (src, cb) => {
    try {
      const s = String(src || "");
      if (!s.startsWith("http") || s.startsWith("https://navyaa.blog")) {
        return cb(null, s.startsWith("http") ? s : "https://navyaa.blog" + s);
      }
      const nameBase = (slugify(path.basename(s).replace(/\.[a-z]+$/i, "")) || "image").slice(0, 60);
      const meta = await Image(s, {
        widths: [1200],
        formats: ["jpeg"],
        outputDir: "_site/img/",
        urlPath: "/img/",
        cacheOptions: { duration: "30d" },
        filenameFormat: (id, x, width, format) => `share-${nameBase}-${id.slice(0, 6)}-${width}.${format}`,
      });
      cb(null, "https://navyaa.blog" + meta.jpeg[0].url);
    } catch (e) {
      console.warn(`[share-img] kept original for ${src}: ${e.message}`);
      cb(null, src);
    }
  });

  eleventyConfig.addTransform("optimise-images", async function (content) {
    if (!(this.page.outputPath || "").endsWith(".html") || (this.page.outputPath || "").includes("/admin/")) return content;
    const tags = content.match(/<img\b[^>]*>/g);
    if (!tags) return content;
    const out = [];
    for (let i = 0; i < tags.length; i++) out.push(await optimiseImg(tags[i], i === 0));
    let i = 0;
    return content.replace(/<img\b[^>]*>/g, () => out[i++]);
  });

  // Insert HTML after the middle paragraph (only in essays with 6+ paragraphs).
  eleventyConfig.addFilter("midInsert", (html, insert) => {
    const parts = String(html || "").split("</p>");
    const n = parts.length - 1;
    if (n < 6) return html;
    const at = Math.floor(n / 2);
    return parts.slice(0, at).join("</p>") + "</p>" + insert + parts.slice(at).join("</p>");
  });

  eleventyConfig.addPassthroughCopy({ "src/css": "css" });
  eleventyConfig.addPassthroughCopy({ "src/images": "images" });
  eleventyConfig.addPassthroughCopy({ "src/downloads": "downloads" });
  eleventyConfig.addPassthroughCopy({ "admin": "admin" });
  eleventyConfig.addPassthroughCopy({ "src/robots.txt": "robots.txt" });

  eleventyConfig.addFilter("slugify", slugify);
  eleventyConfig.addFilter("readingTime", readingTime);
  eleventyConfig.addFilter("trimWords", trimWords);
  eleventyConfig.addFilter("dateFmt", (dateObj, fmt) => {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    return DateTime.fromJSDate(d).toFormat(fmt || "LLLL d, yyyy");
  });
  eleventyConfig.addFilter("upper", (s) => String(s || "").toUpperCase());
  eleventyConfig.addFilter("pad2", (n) => String(n).padStart(2, "0"));
  // Used to build share links (WhatsApp/X/Facebook/LinkedIn/email) directly
  // in templates, so they work even before the page's JS has loaded.
  eleventyConfig.addFilter("urlencode", (s) => encodeURIComponent(s || ""));
  eleventyConfig.addFilter("where", (arr, key, val) =>
    (arr || []).filter((item) => item.data[key] === val)
  );

  // Nunjucks' built-in `slice` filter CHUNKS an array into N groups
  // (like a "split into pieces" operation) rather than doing a
  // Python/JS-style range slice â€” override it here so `arr | slice(1, 4)`
  // means "elements 1 through 4", matching how every template in this
  // site uses it.
  eleventyConfig.addFilter("slice", (arr, start, end) => (arr || []).slice(start, end));

  // Related essays: same cluster first, then same pillar, newest first.
  eleventyConfig.addFilter("related", (posts, url, cluster, pillar, n = 3) => {
    const others = (posts || []).filter((p) => p.url !== url);
    const real = cluster && !["None", "null"].includes(String(cluster));
    const sameCluster = real ? others.filter((p) => p.data.cluster === cluster) : [];
    const samePillar = others.filter((p) => p.data.pillar === pillar && !sameCluster.includes(p));
    return sameCluster.concat(samePillar).slice(0, n);
  });

  // Pinterest pins: plan + render branded images, exposed for /pins/schedule.json
  eleventyConfig.addCollection("pins", async (api) => {
    const { planPins, renderPins } = require("./pins.js");
    const posts = api.getFilteredByGlob("src/posts/*.md").filter((p) => !p.data.draft).sort((a, b) => b.date - a.date);
    const pins = planPins(posts);
    await renderPins(pins);
    return pins;
  });

  eleventyConfig.addCollection("posts", (api) =>
    api.getFilteredByGlob("src/posts/*.md")
      .filter((p) => !p.data.draft)
      .sort((a, b) => b.date - a.date)
  );

  // Same as "posts" but with any featured:true post moved to the front â€”
  // mirrors WordPress's native "Sticky Post" homepage-feature behavior.
  eleventyConfig.addCollection("postsFeaturedFirst", (api) => {
    const posts = api.getFilteredByGlob("src/posts/*.md")
      .filter((p) => !p.data.draft)
      .sort((a, b) => b.date - a.date);
    const featured = posts.filter((p) => p.data.featured);
    const rest = posts.filter((p) => !p.data.featured);
    return featured.concat(rest);
  });

  eleventyConfig.addCollection("postsByPillar", (api) => {
    const posts = api.getFilteredByGlob("src/posts/*.md")
      .filter((p) => !p.data.draft)
      .sort((a, b) => b.date - a.date);
    const map = {};
    PILLARS.forEach((p) => (map[p] = []));
    posts.forEach((p) => {
      if (map[p.data.pillar]) map[p.data.pillar].push(p);
    });
    return map;
  });

  eleventyConfig.addGlobalData("pillars", PILLARS);
  eleventyConfig.addGlobalData("pillarSubs", PILLAR_SUBS);
  eleventyConfig.addGlobalData("currentYear", new Date().getFullYear());

  return {
    dir: {
      input: "src",
      includes: "_includes",
      data: "_data",
      output: "_site",
    },
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
  };
};
