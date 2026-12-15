# V2.0 試玩版「窗外第一步」

GitHub Pages 的 /pikachu-tamagotchi/v2/ 只使用獨立的本機進度，第一次開啟會複製同瀏覽器的 pikachu_cozy_tamagotchi_v1。沒有快取就從新角色開始。正式版的 Cloudflare 登入、留言、心跳和存檔寫入均未啟用。預演中的第二隻只在本機出現。

- 本機執行 node server.mjs 後開啟 http://127.0.0.1:8765/v2/index.html
- 回歸測試執行 node --test v2/test.cjs
- room.js 保留原有房間邏輯與景深，沿用上層 assets 及 styles.css。life.js 負責性格、習慣、獎勵和六種奇遇。trail.js 負責地圖、場景、同機預演及相簿。
- 相簿以場景和姿勢重建最近 12 張紀念照。習慣和每日獎勵按臺灣日期計算。
- 發布只新增 v2 目錄。移除該目錄即可撤下預覽，無須修改主站或資料庫。
