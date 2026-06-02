# 微旅行路線系統

這是一個多電腦協作的旅行路線資料庫與查詢介面。

# Micro Travel Route Picker

This project helps non-technical users organize scattered travel information into a structured, searchable route-planning system. It is designed for family trips, pet-friendly travel, child-friendly restaurants, transportation constraints, parking availability, business hours, and weather-sensitive itinerary planning.

## 目前內容

- 老張微旅行：122 條路線
- dd邊走邊吃：精選 80 條路線
- 合計：202 條路線

## 主要檔案

- `docs/index.html`：可部署到 GitHub Pages 的查詢頁
- `docs/routes_data.json`：查詢頁資料備份
- `routes_data.json`：本機主資料輸出
- `老張微旅行_路線資料庫.csv`：可匯入 Google Sheet 的資料表
- `build_route_picker.mjs`：產生 HTML 與 JSON
- `extract_youtube_channel.mjs`：抓 YouTube 頻道影片清單
- `enrich_youtube_videos.mjs`：補影片描述、發布日、關鍵字

## 建議協作方式

1. Notion 是人工整理與決策中心。
2. Google Sheet 是大量資料檢查區。
3. GitHub 是程式碼與靜態網站來源。
4. GitHub Pages 是跨電腦查詢入口。

## 更新流程

```powershell
node .\extract_youtube_channel.mjs 'https://www.youtube.com/@channel/videos' | Set-Content -Encoding UTF8 .\new_channel_videos.json
node .\enrich_youtube_videos.mjs .\new_channel_videos.json | Set-Content -Encoding UTF8 .\new_channel_videos_enriched.json
node .\build_route_picker.mjs
node .\export_routes_csv.mjs
```

目前 `build_route_picker.mjs` 已經寫入兩個來源：`channel_videos_enriched.json` 與 `dd1717_videos_enriched.json`。新增頻道時，需要把新的 enriched JSON 加到 `inputs`。

## 在其他電腦接手時可以這樣說

把下面這段貼給 Codex 或其他 AI：

```text
請接手我的微旅行路線網站專案。

GitHub repo:
https://github.com/andych007-pixel/travel-route-picker

網站:
https://andych007-pixel.github.io/travel-route-picker/

請先 clone repo，閱讀 README.md、使用說明.md、系統架構研究與建議.md。
這個專案用 GitHub Pages 的 main 分支 /docs 資料夾部署，不用 GitHub Actions。

更新流程：
1. 修改資料或腳本。
2. 執行 `node .\build_route_picker.mjs` 重新產生 `docs/index.html` 和 `docs/routes_data.json`。
3. 需要 CSV 時執行 `node .\export_routes_csv.mjs`。
4. `git add .`
5. `git commit -m "Update travel routes"`
6. `git push`

請不要改成付費服務。優先維持免費架構：GitHub Pages + Notion + Google Sheet。
```
