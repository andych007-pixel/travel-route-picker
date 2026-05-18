import fs from "node:fs/promises";

const input = process.argv[2] ?? "channel_shorts.json";
const data = JSON.parse((await fs.readFile(input, "utf8")).replace(/^\uFEFF/, ""));

function extractJsonAfter(html, marker) {
  const start = html.indexOf(marker);
  if (start < 0) return null;
  let i = start + marker.length;
  while (html[i] && /\s/.test(html[i])) i++;
  if (html[i] === "=") i++;
  while (html[i] && /\s/.test(html[i])) i++;
  const open = html[i];
  const close = open === "{" ? "}" : open === "[" ? "]" : null;
  if (!close) return null;
  let depth = 0, inString = false, escaped = false;
  for (let j = i; j < html.length; j++) {
    const ch = html[j];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth++;
    else if (ch === close && --depth === 0) return html.slice(i, j + 1);
  }
  return null;
}

function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  visit(node);
  if (Array.isArray(node)) for (const item of node) walk(item, visit);
  else for (const value of Object.values(node)) walk(value, visit);
}

function firstMeta(content, property) {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`<meta\\s+(?:property|name)=["']${escaped}["']\\s+content=["']([^"']*)["']`, "i");
  const m = content.match(re);
  return m?.[1]?.replace(/&quot;/g, '"').replace(/&amp;/g, "&") ?? "";
}

async function fetchVideo(video) {
  const res = await fetch(video.url, {
    headers: {
      "accept-language": "zh-TW,zh;q=0.9,en;q=0.8",
      "user-agent": "Mozilla/5.0",
    },
  });
  const html = await res.text();
  const playerRaw = extractJsonAfter(html, "var ytInitialPlayerResponse");
  let player = {};
  if (playerRaw) {
    try { player = JSON.parse(playerRaw); } catch {}
  }
  const micro = player.microformat?.playerMicroformatRenderer ?? {};
  const details = player.videoDetails ?? {};
  let keywords = [];
  walk(player, (node) => {
    if (Array.isArray(node.keywords)) keywords = node.keywords;
  });

  return {
    ...video,
    canonicalTitle: details.title || firstMeta(html, "og:title") || video.title,
    author: details.author || "",
    shortDescription: details.shortDescription || "",
    publishDate: micro.publishDate || micro.uploadDate || "",
    category: micro.category || "",
    keywords,
    embedUrl: firstMeta(html, "og:url") || video.url,
  };
}

const enriched = [];
for (const video of data.videos) {
  enriched.push(await fetchVideo(video));
}

console.log(JSON.stringify({ ...data, enrichedAt: new Date().toISOString(), videos: enriched }, null, 2));
