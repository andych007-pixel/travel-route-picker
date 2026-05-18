import fs from "node:fs/promises";

const routes = JSON.parse((await fs.readFile("routes_data.json", "utf8")).replace(/^\uFEFF/, ""));

function transport(tags) {
  const car = tags.includes("需開車");
  const walk = tags.includes("捷運步行");
  if (car && walk) return "混合";
  if (car) return "需開車";
  if (walk) return "捷運步行";
  return "未分類";
}

function weather(tags) {
  const values = [];
  if (tags.includes("雨天可")) values.push("雨天可");
  if (tags.includes("步道自然")) values.push("晴天佳");
  return values.join(", ");
}

function body(route) {
  const points = route.lines.length
    ? route.lines.map((line) => `- ${line}`).join("\n")
    : "- 描述欄沒有抓到明確行程點，建議先看影片或補資料。";
  return [
    "## 使用",
    `- 影片：${route.videoUrl}`,
    `- 地圖：${route.mapUrl}`,
    "",
    "## 行程點",
    points,
    "",
    "## 摘要",
    route.summary || "",
  ].join("\n");
}

const pages = routes.map((r) => ({
  properties: {
    "Route": r.title,
    "Region": r.region,
    "Tags": r.tags.join(", "),
    "Transport": transport(r.tags),
    "Weather Fit": weather(r.tags),
    "Source Channel": r.sourceChannel || "老張微旅行",
    "Video URL": r.videoUrl,
    "Map URL": r.mapUrl,
    "Length": r.length,
    "Views": r.views,
    "Published": r.published,
    "Visited": "__NO__",
  },
  content: body(r),
}));

const chunks = [];
for (let i = 0; i < pages.length; i += 35) chunks.push(pages.slice(i, i + 35));
await fs.writeFile("notion_route_pages_chunks.json", JSON.stringify(chunks), "utf8");
console.log(`Wrote ${pages.length} pages in ${chunks.length} chunks.`);
