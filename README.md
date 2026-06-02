# 微旅行家庭決策系統

這是一個多電腦協作的旅行路線資料庫與查詢介面。下一版目標不只是整理影片路線，而是幫家庭出遊快速判斷：今天適不適合帶小孩、寵物、搭捷運、開車、下雨備案，以及出發前哪些資訊還需要確認。

# Micro Travel Route Picker

This project helps non-technical users organize scattered travel information into a structured, searchable route-planning system. It is designed for family trips, pet-friendly travel, child-friendly restaurants, transportation constraints, parking availability, business hours, and weather-sensitive itinerary planning.

## 目前內容

- 老張微旅行：122 條路線
- dd邊走邊吃：精選 80 條路線
- 合計：202 條路線

## 目前能力

- 用 GitHub Pages 提供固定網址查詢頁。
- 從 YouTube enriched JSON 產生 `routes_data.json`、`docs/routes_data.json`、`docs/index.html`。
- 匯出 Google Sheet 可用的 CSV。
- 為每條路線產生家庭出遊決策欄位：
  - 寵物友善
  - 親子友善
  - 交通模式
  - 停車資訊
  - 天氣適合度
  - 營業時間確認狀態
  - 出發前決策備註
- 另產生 `family_decision_review.csv`，集中列出需要人工補資料的路線。

## 主要檔案

- `docs/index.html`：可部署到 GitHub Pages 的家庭微旅行決策頁
- `docs/routes_data.json`：查詢頁資料備份
- `docs/data-schema.md`：路線資料欄位與人工填寫規則
- `routes_data.json`：本機主資料輸出
- `老張微旅行_路線資料庫.csv`：可匯入 Google Sheet 的完整資料表
- `family_decision_review.csv`：需要人工確認的欄位清單
- `build_route_picker.mjs`：產生 HTML 與 JSON
- `export_routes_csv.mjs`：匯出完整 CSV 與 review CSV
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

## 家庭出遊資料原則

- 不確定的資料一律標成 `unknown`，不要猜測。
- 由影片標題、描述或 tag 能合理推導的欄位，可以先填初始值。
- 寵物、停車、營業時間等高風險欄位，出發前仍要人工確認。
- 人工補正時，優先更新 CSV / Notion / Google Sheet，再重新產生網站資料。

## 在其他電腦接手時可以這樣說

把下面這段貼給 Codex 或其他 AI：

```text
請接手我的微旅行家庭決策網站專案。

GitHub repo:
https://github.com/andych007-pixel/travel-route-picker

網站:
https://andych007-pixel.github.io/travel-route-picker/

請先 clone repo，閱讀 README.md、使用說明.md、系統架構研究與建議.md、docs/data-schema.md。
這個專案用 GitHub Pages 的 main 分支 /docs 資料夾部署，不用 GitHub Actions。

更新流程：
1. 修改資料或腳本。
2. 執行 `node .\build_route_picker.mjs` 重新產生 `routes_data.json`、`docs/index.html` 和 `docs/routes_data.json`。
3. 執行 `node .\export_routes_csv.mjs` 產生完整 CSV 與 `family_decision_review.csv`。
4. 檢查 review CSV 中需要人工確認的欄位。
5. `git add .`
6. `git commit -m "Update family travel decision fields"`
7. `git push`

請不要改成付費服務。優先維持免費架構：GitHub Pages + Notion + Google Sheet。
```
