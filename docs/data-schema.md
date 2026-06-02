# 路線資料 Schema

本專案的網站主資料來源是 `routes_data.json` 與 `docs/routes_data.json`。每筆 route 代表一條可查詢的微旅行路線。

## Core Fields

| Field | Type | 說明 |
| --- | --- | --- |
| `index` | number | 產生時的順序 |
| `title` | string | 影片或路線標題 |
| `region` | string | 推導出的主要地區 |
| `tags` | string[] | 既有分類，例如 `美食`、`親子`、`雨天可` |
| `videoUrl` | string | 來源影片連結 |
| `mapUrl` | string | Google Maps 或地圖搜尋連結 |
| `sourceChannel` | string | 來源頻道 |
| `length` | string | 影片長度 |
| `views` | string | 影片觀看數文字 |
| `published` | string | 發布時間文字 |
| `lines` | string[] | 從描述欄抓到的行程點 |
| `summary` | string | 簡短摘要 |

## Family Decision Fields

| Field | Allowed values | 填寫規則 |
| --- | --- | --- |
| `petFriendly` | `unknown`, `yes`, `limited`, `no` | 沒有明確寵物資訊時用 `unknown`。若只知道可能可帶但有限制，用 `limited`。 |
| `childFriendly` | `unknown`, `yes`, `limited`, `no` | `親子`、農場、公園、樂園等可先推為 `yes`。若不確定，用 `unknown`。 |
| `transportMode` | `walk_metro`, `car_needed`, `mixed`, `unknown` | 既有 tag `捷運步行` 對應 `walk_metro`，`需開車` 對應 `car_needed`。 |
| `parking` | `unknown`, `easy`, `limited`, `difficult` | 沒有查證停車場與尖峰狀況前，一律用 `unknown`。 |
| `weatherSuitability` | `indoor`, `outdoor`, `mixed`, `rain_ok`, `unknown` | `雨天可` 對應 `rain_ok`，步道自然通常先標 `outdoor`。 |
| `openingHoursStatus` | `unknown`, `needs_check`, `checked` | 有營業、公休或時間線索但未人工查證時，用 `needs_check`。只有人工確認後才用 `checked`。 |
| `decisionNotes` | string | 給出發前看的提醒，例如「寵物條件待確認；營業時間出發前需確認」。 |

## Data Quality Rules

- 不確定就填 `unknown`，不要為了讓篩選好看而猜測。
- `checked` 只代表人工已確認，不代表永遠正確；出發前仍建議看官方頁面或 Google Maps。
- `family_decision_review.csv` 會列出需要人工補資料的路線，建議優先補常用地區與近期想去路線。
- 若 Google Sheet 或 Notion 有人工補正資料，後續應新增 merge 流程，避免重新產生時覆蓋人工判斷。
