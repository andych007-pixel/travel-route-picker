import fs from "node:fs/promises";

const input = process.argv[2] ?? "channel_videos_enriched.json";
const output = process.argv[3] ?? "老張微旅行_長片完整行程索引.md";
const data = JSON.parse((await fs.readFile(input, "utf8")).replace(/^\uFEFF/, ""));

function cleanTitle(video) {
  return video.canonicalTitle || video.title || "";
}

function isNoise(line) {
  return !line
    || /^[-—]+$/.test(line)
    || /老張使用的拍攝器材/.test(line)
    || /Sony ZV|iPhone|Focusrite|Adobe Premiere|剪接軟體|錄音器材|後期調色|白平衡/.test(line)
    || /^Google ?地圖/.test(line)
    || /^Google散步地圖/.test(line)
    || /^https?:\/\//.test(line)
    || /^#/.test(line);
}

function extractRouteLines(desc) {
  const beforeGear = (desc || "").split(/老張使用的拍攝器材/)[0];
  const lines = beforeGear
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[-•*]\s*/, ""))
    .filter((line) => !isNoise(line))
    .filter((line) => line.length <= 120);

  const useful = [];
  for (const line of lines) {
    if (/^(早餐|午餐|晚餐|甜點|午茶|伴手禮|逛逛|古蹟|文青|踏青|河邊小遊|吃|住|交通|起點|路線|景點|推薦|公園|市場|咖啡|餐廳|步道|老街|博物館|美術館|夜市|車站|瀑布|水圳|溫泉|漁村|花市|農場|園區|商圈|寺|宮|橋|街|巷|路|山|湖|海)/.test(line)
      || /[：:]/.test(line)
      || /市|區|鄉|鎮|路|街|巷|號|步道|老街|市場|餐廳|咖啡|公園|車站|博物館|美術館|夜市|瀑布|溫泉|農場|園區|商圈/.test(line)) {
      useful.push(line);
    }
  }
  return useful.slice(0, 18);
}

function mapQuery(video, routeLines) {
  const title = cleanTitle(video)
    .replace(/｜.*$/, "")
    .replace(/#.*$/, "")
    .replace(/[🇰🇷🌲😁😆～…]/g, "")
    .trim();
  const candidate = routeLines.find((line) => line.length <= 60 && /市|區|鄉|鎮|路|街|巷|號|步道|老街|市場|公園|車站|瀑布|溫泉|農場|園區/.test(line)) || title;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(candidate)}`;
}

function region(title, desc) {
  const text = `${title}\n${desc}`;
  const buckets = [
    ["台北", /台北|臺北|北投|陽明山|士林|大安|松山|萬華|西門|公館|青田街|富錦街|民生社區|華陰街|北車|台北車站|南港|六張犁|政大|指南路|天母|東門|臨沂街|溫州街|師大/],
    ["新北", /新北|鶯歌|三峽|淡水|金瓜石|瑞芳|三貂嶺|老梅|八斗子|貢寮|卯澳|猴硐|九份/],
    ["桃園", /桃園|龜山|龍潭|大溪|虎頭山|東眼山/],
    ["宜蘭", /宜蘭|礁溪|太平山|新寮|五峰旗/],
    ["新竹", /新竹|尖石|內灣|關西|北埔/],
    ["苗栗", /苗栗|南庄|三灣|日新島|橙香森林/],
    ["高雄", /高雄|鳳山/],
    ["花蓮", /花蓮|豐山|豐田/],
    ["南投", /日月潭|南投/],
    ["韓國", /韓國|首爾|江陵|Gangneung|益善洞/],
  ];
  return buckets.find(([, re]) => re.test(text))?.[0] ?? "未分類";
}

const videos = data.videos ?? [];
const grouped = new Map();
for (const video of videos) {
  const title = cleanTitle(video);
  const routeLines = extractRouteLines(video.shortDescription);
  const key = region(title, video.shortDescription || "");
  if (!grouped.has(key)) grouped.set(key, []);
  grouped.get(key).push({ video, title, routeLines });
}

let md = `# 老張微旅行 長片完整行程索引\n\n`;
md += `整理日期：2026-05-10\n\n`;
md += `來源：${data.channelUrl}\n\n`;
md += `目前抓到一般長片：${videos.length} 支。另有 Shorts 12 支在 \`channel_shorts_enriched.json\`。\n\n`;
md += `說明：本版先以 YouTube 標題與描述欄整理「影片 -> 可用行程點」。描述欄沒有明列地址的影片，先保留標題與可辨識地區，下一輪可再逐支補 Google Maps 精準點位。\n\n`;
md += `## 下週六快速選\n\n`;
md += `下週六是 2026-05-16。若從台北出發，最快可用的候選：\n\n`;
md += `- 不開車：台北後站華陰街、公館台大、青田街、東門臨沂街、富錦街民生社區、西門町。\n`;
md += `- 半日郊區：鶯歌、三峽、淡水、金瓜石、陽明山。\n`;
md += `- 開車一日：桃園龜山、龍潭、大溪、宜蘭礁溪、新竹內灣/關西。\n\n`;

for (const [key, items] of grouped) {
  md += `## ${key}\n\n`;
  for (const { video, title, routeLines } of items) {
    md += `### ${title}\n\n`;
    md += `- 影片：${video.url}\n`;
    md += `- 時長 / 熱度：${video.length || "未知"}；${video.views || "未知"}；${video.published || video.publishDate || ""}\n`;
    md += `- 快速地圖：${mapQuery(video, routeLines)}\n`;
    if (routeLines.length) {
      md += `- 描述欄行程點：\n`;
      for (const line of routeLines) md += `  - ${line}\n`;
    } else {
      md += `- 描述欄行程點：尚未抓到明確清單，需看影片畫面或留言補點。\n`;
    }
    md += `\n`;
  }
}

await fs.writeFile(output, `\uFEFF${md}`, "utf8");
console.log(output);
