import fs from "node:fs/promises";

const routes = JSON.parse((await fs.readFile("routes_data.json", "utf8")).replace(/^\uFEFF/, ""));

function csvCell(value) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

const columns = [
  "Route",
  "Source Channel",
  "Region",
  "Tags",
  "Video URL",
  "Map URL",
  "Length",
  "Views",
  "Published",
  "Route Points",
  "Summary",
  "Want To Go",
  "Visited",
  "Notes",
];

const rows = routes.map((r) => [
  r.title,
  r.sourceChannel,
  r.region,
  r.tags.join(", "),
  r.videoUrl,
  r.mapUrl,
  r.length,
  r.views,
  r.published,
  r.lines.join("\n"),
  r.summary,
  "",
  "",
  "",
]);

const csv = [columns, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
await fs.writeFile("老張微旅行_路線資料庫.csv", `\uFEFF${csv}`, "utf8");
console.log(`Exported ${routes.length} routes.`);
