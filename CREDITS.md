# CREDITS — 外部套件／專案與授權記錄

依 Phase 8 計畫規則：實作採用的外部套件／GitHub 專案須記錄連結與授權。

## 本版實際採用

**零函式庫依賴。** 地圖呈現為自製 SVG overlay（原生 SVG + 少量原生 JavaScript，見 `assets/js/map.js`），未引入任何第三方 JS/CSS 函式庫，因此無函式庫授權義務。

| 項目 | 用途 | 連結 | 授權 |
| :-- | :-- | :-- | :-- |
| Google Fonts（Noto Serif TC / Noto Sans TC） | 網頁字體（與主站相同字體家族） | https://fonts.google.com/ | 字體本身為 SIL Open Font License 1.1；經 Google Fonts CSS API 載入，未再散布字體檔 |

## 資料與素材出處（非函式庫）

| 項目 | 說明 |
| :-- | :-- |
| 主站 atlas | 底圖（世界圖 JPG/SVG）、地點資料與簡介、系列配色 `accent` 出自作者本人主站 repo `hsiulung/hsiulung.github.io` 的 `atlas/`，為作者自有素材。第一版中 4 張 JPG 底圖直接以主站線上網址引用（`https://hsiulung.github.io/atlas/assets/maps/world/`），未複製託管；在地化列為待辦（見 README） |
| Drive 3D 互動地圖成品 | 路線名、節點順序與地標資料沿用作者 Drive「03-互動展覽館與地圖」5 份 3D 互動地圖（作者自有作品）；該等成品內部使用 Three.js，屬原成品之內部實作，本站未引用其程式碼 |

## 備選套件（已查證、本版未採用）

下列套件於前置盤點（2026-12-10）完成授權查證，本版採零依賴方案故未引入；若後續版本改用，須依其授權條款附上授權全文並更新本表：

| 套件 | 用途 | 連結 | 授權 |
| :-- | :-- | :-- | :-- |
| Leaflet | 非地理圖片地圖的平移縮放、標記與路線（`L.CRS.Simple` + `L.imageOverlay`） | https://github.com/Leaflet/Leaflet ／教學 https://leafletjs.com/examples-v1/crs-simple/crs-simple.html | BSD-2-Clause |
| OpenSeadragon | 高解析母檔深度縮放檢視與 overlay 疊加 | https://github.com/openseadragon/openseadragon | BSD-3-Clause |
