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
  "Pet Friendly",
  "Child Friendly",
  "Transport Mode",
  "Parking",
  "Weather Suitability",
  "Opening Hours Status",
  "Decision Notes",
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
  r.petFriendly,
  r.childFriendly,
  r.transportMode,
  r.parking,
  r.weatherSuitability,
  r.openingHoursStatus,
  r.decisionNotes,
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

const needsReviewColumns = [
  "Route",
  "Source Channel",
  "Region",
  "Missing Fields",
  "Decision Notes",
  "Video URL",
  "Map URL",
];

const needsReviewRows = routes
  .map((r) => {
    const missing = [
      r.petFriendly === "unknown" ? "petFriendly" : "",
      r.childFriendly === "unknown" ? "childFriendly" : "",
      r.transportMode === "unknown" ? "transportMode" : "",
      r.parking === "unknown" ? "parking" : "",
      r.weatherSuitability === "unknown" ? "weatherSuitability" : "",
      r.openingHoursStatus !== "checked" ? "openingHoursStatus" : "",
    ].filter(Boolean);
    return missing.length ? [r.title, r.sourceChannel, r.region, missing.join(", "), r.decisionNotes, r.videoUrl, r.mapUrl] : null;
  })
  .filter(Boolean);

const csv = [columns, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
const reviewCsv = [needsReviewColumns, ...needsReviewRows].map((row) => row.map(csvCell).join(",")).join("\r\n");

await fs.writeFile("老張微旅行_路線資料庫.csv", `\uFEFF${csv}`, "utf8");
await fs.writeFile("family_decision_review.csv", `\uFEFF${reviewCsv}`, "utf8");
console.log(`Exported ${routes.length} routes.`);
console.log(`Review queue: ${needsReviewRows.length} routes.`);
