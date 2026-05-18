const channelUrl = process.argv[2] ?? "https://www.youtube.com/@play-and-eat/videos";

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

  let depth = 0;
  let inString = false;
  let escaped = false;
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
    else if (ch === close) {
      depth--;
      if (depth === 0) return html.slice(i, j + 1);
    }
  }
  return null;
}

function textOf(node) {
  if (!node) return "";
  if (typeof node === "string") return node;
  if (node.simpleText) return node.simpleText;
  if (Array.isArray(node.runs)) return node.runs.map((r) => r.text ?? "").join("");
  return "";
}

function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  visit(node);
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit);
  } else {
    for (const value of Object.values(node)) walk(value, visit);
  }
}

function videoFromRenderer(v) {
  const id = v.videoId;
  if (!id) return null;
  return {
    id,
    url: `https://www.youtube.com/watch?v=${id}`,
    title: textOf(v.title),
    published: textOf(v.publishedTimeText),
    length: textOf(v.lengthText),
    views: textOf(v.viewCountText),
  };
}

function videoFromShortsLockup(v) {
  const id = v.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId;
  if (!id) return null;
  return {
    id,
    url: `https://www.youtube.com/shorts/${id}`,
    title: v.overlayMetadata?.primaryText?.content ?? "",
    published: "",
    length: "Shorts",
    views: v.overlayMetadata?.secondaryText?.content ?? "",
  };
}

function videoFromLockup(v) {
  if (v.contentType && v.contentType !== "LOCKUP_CONTENT_TYPE_VIDEO") return null;
  const id = v.contentId
    ?? v.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.videoId;
  if (!id) return null;

  const rows = v.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows ?? [];
  const parts = rows.flatMap((row) => row.metadataParts ?? [])
    .map((part) => part.text?.content ?? "")
    .filter(Boolean);
  let length = "";
  walk(v.contentImage, (node) => {
    const text = node.thumbnailBadgeViewModel?.text;
    if (text && !length) length = text;
  });

  return {
    id,
    url: `https://www.youtube.com/watch?v=${id}`,
    title: v.metadata?.lockupMetadataViewModel?.title?.content ?? "",
    published: parts.find((p) => /前|ago|Premiered|首播/i.test(p)) ?? "",
    length,
    views: parts.find((p) => /觀看|views/i.test(p)) ?? "",
  };
}

function collectVideos(data) {
  const seen = new Set();
  const videos = [];
  walk(data, (node) => {
    if (node.videoRenderer) {
      const video = videoFromRenderer(node.videoRenderer);
      if (video && !seen.has(video.id)) {
        seen.add(video.id);
        videos.push(video);
      }
    }
    if (node.richItemRenderer?.content?.videoRenderer) {
      const video = videoFromRenderer(node.richItemRenderer.content.videoRenderer);
      if (video && !seen.has(video.id)) {
        seen.add(video.id);
        videos.push(video);
      }
    }
    if (node.shortsLockupViewModel) {
      const video = videoFromShortsLockup(node.shortsLockupViewModel);
      if (video && !seen.has(video.id)) {
        seen.add(video.id);
        videos.push(video);
      }
    }
    if (node.lockupViewModel) {
      const video = videoFromLockup(node.lockupViewModel);
      if (video && !seen.has(video.id)) {
        seen.add(video.id);
        videos.push(video);
      }
    }
  });
  return videos;
}

function collectContinuations(data) {
  const tokens = new Set();
  walk(data, (node) => {
    const token = node.continuationEndpoint?.continuationCommand?.token
      ?? node.reloadContinuationData?.continuation
      ?? node.nextContinuationData?.continuation
      ?? node.continuationCommand?.token;
    if (token) tokens.add(token);
  });
  return [...tokens];
}

async function main() {
  const pageRes = await fetch(channelUrl, {
    headers: {
      "accept-language": "zh-TW,zh;q=0.9,en;q=0.8",
      "user-agent": "Mozilla/5.0",
    },
  });
  const html = await pageRes.text();
  const initialDataRaw = extractJsonAfter(html, "var ytInitialData");
  const ytcfgRaw = extractJsonAfter(html, "ytcfg.set(");
  if (!initialDataRaw) throw new Error("Could not find ytInitialData.");
  const initialData = JSON.parse(initialDataRaw);

  let apiKey = null;
  let clientVersion = null;
  if (ytcfgRaw) {
    try {
      const ytcfg = JSON.parse(ytcfgRaw);
      apiKey = ytcfg.INNERTUBE_API_KEY;
      clientVersion = ytcfg.INNERTUBE_CLIENT_VERSION;
    } catch {}
  }
  apiKey ??= html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1] ?? null;
  clientVersion ??= html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] ?? null;

  const byId = new Map();
  for (const video of collectVideos(initialData)) byId.set(video.id, video);

  const queue = collectContinuations(initialData);
  const used = new Set();
  const browseEndpoint = "https://www.youtube.com/youtubei/v1/browse";
  while (apiKey && queue.length) {
    const token = queue.shift();
    if (!token || used.has(token)) continue;
    used.add(token);

    const res = await fetch(`${browseEndpoint}?key=${apiKey}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "Mozilla/5.0",
        "accept-language": "zh-TW,zh;q=0.9,en;q=0.8",
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: "WEB",
            clientVersion: clientVersion ?? "2.20260508.01.00",
          },
        },
        continuation: token,
      }),
    });
    if (!res.ok) continue;
    const data = await res.json();
    for (const video of collectVideos(data)) byId.set(video.id, video);
    for (const next of collectContinuations(data)) {
      if (!used.has(next)) queue.push(next);
    }
  }

  const videos = [...byId.values()];
  console.log(JSON.stringify({ channelUrl, count: videos.length, videos }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
