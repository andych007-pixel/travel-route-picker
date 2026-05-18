import fs from "node:fs/promises";

const inputs = [
  { file: "channel_videos_enriched.json", source: "老張微旅行", includeAll: true },
  { file: "dd1717_videos_enriched.json", source: "dd邊走邊吃", includeAll: false, limit: 80 },
];
const output = "老張微旅行_路線選擇器.html";

function titleOf(video) {
  return video.canonicalTitle || video.title || "";
}

function cleanDesc(desc = "") {
  return desc.split(/老張使用的拍攝器材|--\n/)[0].trim();
}

function routeLines(desc = "") {
  return cleanDesc(desc)
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[-•*]\s*/, ""))
    .filter(Boolean)
    .filter((line) => !/^https?:\/\//.test(line))
    .filter((line) => !/^Google ?(地圖|Map|MAP)/.test(line))
    .filter((line) => line.length <= 90)
    .filter((line) => /市|區|鄉|鎮|路|街|巷|號|步道|老街|市場|公園|車站|瀑布|溫泉|農場|園區|商圈|早餐|午餐|晚餐|甜點|咖啡|古蹟|美術館|博物館|夜市|伴手禮|停車|逛|吃/.test(line))
    .slice(0, 14);
}

function explicitMapUrl(desc = "") {
  const text = desc.replace(/\\u0026/g, "&");
  const urls = [...text.matchAll(/https?:\/\/[^\s)）]+/g)].map((m) => m[0]);
  return urls.find((url) => /google\.com\/maps|goo\.gl\/maps|maps\.app\.goo\.gl|reurl\.cc|lihi2\.com/.test(url)) || "";
}

function regionFor(text) {
  const rules = [
    ["台北", /台北|臺北|北投|陽明山|士林|大安|松山|萬華|西門|公館|青田街|富錦街|民生社區|華陰街|台北車站|南港|六張犁|政大|指南路|天母|東門|臨沂街|溫州街|師大/],
    ["新北", /新北|鶯歌|三峽|淡水|金瓜石|瑞芳|三貂嶺|老梅|八斗子|貢寮|卯澳|猴硐|九份/],
    ["桃園", /桃園|龜山|龍潭|大溪|虎頭山|東眼山|忠貞|龍岡/],
    ["台中", /台中|臺中|中區|綠空鐵道|審計新村|第二市場|勤美|谷關/],
    ["台南", /台南|臺南|安平|神農街|國華街|赤崁|孔廟/],
    ["嘉義", /嘉義|阿里山|檜意森活村|文化路/],
    ["屏東", /屏東|小琉球|東港|墾丁|恆春/],
    ["宜蘭", /宜蘭|礁溪|太平山|新寮|五峰旗/],
    ["新竹", /新竹|尖石|內灣|關西|北埔/],
    ["苗栗", /苗栗|南庄|三灣|日新島|橙香森林/],
    ["高雄", /高雄|鳳山/],
    ["花蓮", /花蓮|豐山|豐田/],
    ["南投", /日月潭|南投/],
    ["韓國", /韓國|首爾|江陵|Gangneung|益善洞/],
    ["日本", /日本|北海道|沖繩|東京|富士山|手稻|京都|大阪|札幌|關東煮|神宮/],
  ];
  return rules.find(([, re]) => re.test(text))?.[0] || "其他";
}

function tagsFor(text) {
  const tags = [];
  const add = (tag, re) => { if (re.test(text)) tags.push(tag); };
  add("街區散步", /街|巷|商圈|老城|老屋|文青|散步|市場|老街|西門|富錦|青田|華陰|永康|臨沂|溫州|潮州|博愛|杭州/);
  add("美食", /吃|早餐|午餐|晚餐|美食|小吃|市場|咖啡|甜點|餐廳|伴手禮|夜市|豆花|牛肉麵|滷肉飯/);
  add("步道自然", /步道|瀑布|山|森林|水圳|農場|花海|落羽松|海|漁村|水泉|濕地|櫻花|金針花/);
  add("親子", /兒童|樂園|科教|親子|農場|動物|鴨|鵝/);
  add("文化歷史", /古蹟|博物館|美術館|眷村|老街|教堂|文物|紀念館|歷史|陶瓷|寺|宮/);
  add("雨天可", /雨天|博物館|美術館|市場|商圈|咖啡|餐廳|老街|百貨|室內/);
  add("需開車", /桃園|龍潭|大溪|宜蘭|新竹|苗栗|太平山|東眼山|尖石|內灣|日月潭|三貂嶺|卯澳|金瓜石|老梅|瀑布|森林|農場|北橫/);
  add("捷運步行", /台北|臺北|北投|西門|公館|華陰|台北車站|東門|青田|永康|富錦|民生社區|南港|六張犁|師大|溫州|潮州|臨沂|博愛|杭州/);
  return [...new Set(tags)];
}

function firstMapQuery(title, lines, desc) {
  const explicit = explicitMapUrl(desc);
  if (explicit) return explicit;
  const candidate = lines.find((line) => line.length <= 50 && /市|區|路|街|巷|號|步道|市場|公園|車站|老街|農場|園區/.test(line)) || title;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(candidate)}`;
}

function isRouteLike(video) {
  const text = `${titleOf(video)}\n${video.shortDescription || ""}`;
  return /一日|旅行|旅遊|Vlog|vlog|小琉球|台中|臺中|南投|日月潭|日本|北海道|富士|沖繩|花蓮|台南|臺南|高雄|嘉義|宜蘭|台東|屏東|澎湖|綠島|景點|美食|市場|老街|散步|獨旅|行程/.test(text);
}

const videos = [];
for (const input of inputs) {
  const data = JSON.parse((await fs.readFile(input.file, "utf8")).replace(/^\uFEFF/, ""));
  const selected = data.videos
    .filter((video) => input.includeAll || isRouteLike(video))
    .slice(0, input.includeAll ? undefined : input.limit);
  for (const video of selected) videos.push({ ...video, sourceChannel: input.source });
}

const routes = videos.map((video, index) => {
  const title = titleOf(video);
  const desc = cleanDesc(video.shortDescription);
  const lines = routeLines(video.shortDescription);
  const text = `${title}\n${desc}`;
  return {
    index: index + 1,
    title,
    region: regionFor(text),
    tags: tagsFor(text),
    videoUrl: video.url,
    mapUrl: firstMapQuery(title, lines, video.shortDescription || ""),
    sourceChannel: video.sourceChannel,
    length: video.length || "",
    views: video.views || "",
    published: video.published || video.publishDate || "",
    lines,
    summary: desc.replace(/\s+/g, " ").slice(0, 150),
  };
});

await fs.writeFile("routes_data.json", JSON.stringify(routes, null, 2), "utf8");

const json = JSON.stringify(routes).replace(/</g, "\\u003c");

const html = `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>微旅行路線選擇器</title>
  <style>
    :root { color-scheme: light; --ink:#202124; --muted:#5f6368; --line:#dadce0; --soft:#f8fafd; --accent:#0b57d0; --warm:#b85c00; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: "Segoe UI", "Noto Sans TC", Arial, sans-serif; color: var(--ink); background: #fff; }
    header { position: sticky; top: 0; z-index: 3; background: rgba(255,255,255,.96); border-bottom: 1px solid var(--line); backdrop-filter: blur(10px); }
    .wrap { max-width: 1180px; margin: 0 auto; padding: 18px 20px; }
    h1 { font-size: 24px; margin: 0 0 12px; letter-spacing: 0; }
    .controls { display: grid; grid-template-columns: 1.2fr repeat(4, minmax(130px, 170px)); gap: 10px; align-items: center; }
    input, select, button { height: 40px; border: 1px solid var(--line); border-radius: 8px; padding: 0 12px; font: inherit; background: #fff; }
    button { cursor: pointer; background: var(--ink); color: #fff; border-color: var(--ink); }
    main.wrap { padding-top: 16px; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 16px; }
    .chip { border: 1px solid var(--line); border-radius: 999px; padding: 7px 10px; background: #fff; color: var(--muted); cursor: pointer; font-size: 14px; }
    .chip.active { background: #e8f0fe; color: #174ea6; border-color: #aecbfa; }
    .count { color: var(--muted); margin-bottom: 12px; }
    .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
    article { border: 1px solid var(--line); border-radius: 8px; padding: 14px; background: #fff; min-height: 260px; display: flex; flex-direction: column; gap: 10px; }
    article:hover { box-shadow: 0 2px 14px rgba(60,64,67,.13); }
    .meta { display: flex; flex-wrap: wrap; gap: 6px; color: var(--muted); font-size: 13px; }
    .pill { background: var(--soft); border: 1px solid #edf1f7; border-radius: 999px; padding: 3px 7px; }
    h2 { font-size: 17px; line-height: 1.35; margin: 0; letter-spacing: 0; }
    p { color: var(--muted); margin: 0; line-height: 1.45; font-size: 14px; }
    ul { margin: 0; padding-left: 18px; color: #3c4043; font-size: 14px; line-height: 1.45; }
    .actions { margin-top: auto; display: flex; gap: 8px; }
    .actions a { flex: 1; text-align: center; text-decoration: none; border-radius: 8px; padding: 9px 8px; border: 1px solid var(--line); color: var(--accent); font-weight: 600; font-size: 14px; }
    .actions a.map { color: var(--warm); }
    @media (max-width: 920px) { .controls { grid-template-columns: 1fr 1fr; } .grid { grid-template-columns: repeat(2, minmax(0,1fr)); } }
    @media (max-width: 640px) { .wrap { padding: 14px; } .controls { grid-template-columns: 1fr; } .grid { grid-template-columns: 1fr; } h1 { font-size: 21px; } }
  </style>
</head>
<body>
  <header>
    <div class="wrap">
      <h1>微旅行路線選擇器</h1>
      <div class="controls">
        <input id="q" placeholder="搜尋地名、店名、心情，例如：雨天、咖啡、鶯歌、步道">
        <select id="source"><option value="">全部頻道</option></select>
        <select id="region"><option value="">全部地區</option></select>
        <select id="mode">
          <option value="">全部模式</option>
          <option>捷運步行</option>
          <option>需開車</option>
          <option>雨天可</option>
          <option>街區散步</option>
          <option>美食</option>
          <option>步道自然</option>
          <option>文化歷史</option>
          <option>親子</option>
        </select>
        <button id="random">今天就這條</button>
      </div>
    </div>
  </header>
  <main class="wrap">
    <div class="chips" id="chips"></div>
    <div class="count" id="count"></div>
    <section class="grid" id="grid"></section>
  </main>
  <script>
    const routes = ${json};
    const regions = [...new Set(routes.map(r => r.region))].sort((a,b) => a.localeCompare(b, 'zh-Hant'));
    const sources = [...new Set(routes.map(r => r.sourceChannel))].sort((a,b) => a.localeCompare(b, 'zh-Hant'));
    const tags = ["捷運步行","需開車","雨天可","街區散步","美食","步道自然","文化歷史","親子"];
    const q = document.querySelector("#q");
    const source = document.querySelector("#source");
    const region = document.querySelector("#region");
    const mode = document.querySelector("#mode");
    const grid = document.querySelector("#grid");
    const count = document.querySelector("#count");
    const chips = document.querySelector("#chips");
    const random = document.querySelector("#random");

    for (const s of sources) source.insertAdjacentHTML("beforeend", '<option>' + s + '</option>');
    for (const r of regions) region.insertAdjacentHTML("beforeend", '<option>' + r + '</option>');
    for (const tag of tags) {
      const el = document.createElement("button");
      el.className = "chip";
      el.textContent = tag;
      el.onclick = () => { mode.value = mode.value === tag ? "" : tag; render(); };
      chips.appendChild(el);
    }

    function filtered() {
      const needle = q.value.trim().toLowerCase();
      return routes.filter(r => {
        const hay = [r.title, r.region, r.summary, r.lines.join(" "), r.tags.join(" ")].join(" ").toLowerCase();
        return (!needle || hay.includes(needle))
          && (!source.value || r.sourceChannel === source.value)
          && (!region.value || r.region === region.value)
          && (!mode.value || r.tags.includes(mode.value));
      });
    }

    function render() {
      document.querySelectorAll(".chip").forEach(c => c.classList.toggle("active", c.textContent === mode.value));
      const rows = filtered();
      count.textContent = "符合條件：" + rows.length + " 條路線";
      grid.innerHTML = rows.map(r => {
        const lines = r.lines.slice(0, 7).map(line => "<li>" + escapeHtml(line) + "</li>").join("");
        const pills = [r.sourceChannel, r.region, ...r.tags.slice(0, 2)].map(t => '<span class="pill">' + escapeHtml(t) + '</span>').join("");
        return '<article>' +
          '<div class="meta">' + pills + '</div>' +
          '<h2>' + escapeHtml(r.title) + '</h2>' +
          '<div class="meta"><span>' + escapeHtml(r.length) + '</span><span>' + escapeHtml(r.views) + '</span><span>' + escapeHtml(r.published) + '</span></div>' +
          '<p>' + escapeHtml(r.summary) + '</p>' +
          (lines ? '<ul>' + lines + '</ul>' : '<p>描述欄沒有抓到明確行程點，建議先看影片。</p>') +
          '<div class="actions"><a href="' + r.videoUrl + '" target="_blank">看影片</a><a class="map" href="' + r.mapUrl + '" target="_blank">開地圖</a></div>' +
          '</article>';
      }).join("");
    }

    function escapeHtml(s) {
      return String(s || "").replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
    }

    random.onclick = () => {
      const rows = filtered();
      if (!rows.length) return;
      const pick = rows[Math.floor(Math.random() * rows.length)];
      q.value = pick.title.slice(0, 18);
      source.value = "";
      region.value = "";
      mode.value = "";
      render();
      setTimeout(() => grid.firstElementChild?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
    };
    [q, source, region, mode].forEach(el => el.addEventListener("input", render));
    render();
  </script>
</body>
</html>`;

await fs.writeFile(output, `\uFEFF${html}`, "utf8");
await fs.mkdir("docs", { recursive: true });
await fs.writeFile("docs/index.html", `\uFEFF${html}`, "utf8");
await fs.writeFile("docs/routes_data.json", JSON.stringify(routes, null, 2), "utf8");
console.log(output);
