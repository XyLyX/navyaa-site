// Serves /pins/feed-<topic>.xml: RSS of Navyaa pins whose release time has passed.
// Pinterest's "Auto-publish from RSS" reads one feed per board, so pins drip out ~3/day.
import type { Context, Config } from "@netlify/functions";

const esc = (s: string) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const NAMES: Record<string, string> = {
  "pulling-away": "Pulling Away", "breakups-and-healing": "Breakups & Healing",
  "overthinking": "Overthinking", "self-worth": "Self-worth", "reflections": "Reflections",
};

export default async (req: Request, context: Context) => {
  const topic = (new URL(req.url).pathname.match(/feed-([a-z-]+)\.xml$/) || [])[1] || "";
  if (!NAMES[topic]) return new Response("Not found", { status: 404 });
  const origin = new URL(req.url).origin;
  const res = await fetch(`${origin}/pins/schedule.json`);
  if (!res.ok) return new Response("Schedule unavailable", { status: 502 });
  const pins: any[] = await res.json();
  const now = Date.now();
  const live = pins.filter((p) => p.feed === topic && Date.parse(p.release) <= now)
    .sort((a, b) => Date.parse(b.release) - Date.parse(a.release)).slice(0, 50);
  const items = live.map((p) => `<item>
  <title>${esc(p.title)}</title>
  <link>${esc(p.link)}</link>
  <guid isPermaLink="false">navyaa-pin-${esc(p.id)}</guid>
  <pubDate>${new Date(p.release).toUTCString()}</pubDate>
  <description>${esc(p.description)}</description>
  <enclosure url="${esc(p.img)}" type="image/jpeg" length="0" />
  <media:content url="${esc(p.img)}" medium="image" type="image/jpeg" width="1000" height="1500" />
</item>`).join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
<title>Navyaa: ${esc(NAMES[topic])}</title>
<link>https://navyaa.blog/</link>
<description>Pins from Navyaa essays on ${esc(NAMES[topic].toLowerCase())}.</description>
<language>en</language>
${items}
</channel>
</rss>`;
  return new Response(xml, { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=900" } });
};

export const config: Config = {
  path: [
    "/pins/feed-pulling-away.xml",
    "/pins/feed-breakups-and-healing.xml",
    "/pins/feed-overthinking.xml",
    "/pins/feed-self-worth.xml",
    "/pins/feed-reflections.xml",
  ],
};
