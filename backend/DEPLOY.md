# ⚡ 皮卡丘電子雞 — 永久免費雲端後台部署指南（Cloudflare Workers + D1）

這套後台使用 **Cloudflare Workers + Cloudflare D1（SQLite）**：
- **真正永久免費**：Workers 每天 10 萬次請求、D1 免費 5 GB 空間／每天 500 萬次讀取／10 萬次寫入，兩人用完全用不完。
- **絕不自動休眠、絕不定期刪除資料**：不像部分免費託管 7 天沒開就暫停或 30 天刪庫。
- **雙人專屬隱私鎖定**：透過兩組獨立 Secret Token（`PARTNER_A_TOKEN` 與 `PARTNER_B_TOKEN`）驗證身分，外人無法存取你們的房間或留言。

---

## 一鍵部署步驟（約 2 分鐘）

### 1. 登入 Cloudflare（免費帳號即可，不需綁信用卡）
```powershell
cd backend
npm install
npx wrangler login
```
瀏覽器會開啟 Cloudflare 授權頁，點選 **Allow** 即可。

### 2. 建立永久免費 D1 資料庫
```powershell
npm run db:create
```
執行後終端機上會印出一段包含 `database_id` 的設定，把該 `database_id` 貼進 `backend/wrangler.toml` 的：
```toml
database_id = "貼上你的-database-id"
```

### 3. 初始化資料表（建立房間、情侶檔案、照顧日記、悄悄話紙條）
```powershell
npm run db:init:remote
```

### 4. 設定你們兩人的專屬通行碼（不會寫進 GitHub！）
請各輸入一組只有你們知道的隨機密碼（例如 16 字元以上英數）：
```powershell
npx wrangler secret put PARTNER_A_TOKEN
npx wrangler secret put PARTNER_B_TOKEN
```

### 5. 部署上線！
```powershell
npm run deploy
```
部署完成後會取得你的永久 API 網址，例如：
`https://pikachu-tamagotchi-api.<你的子網域>.workers.dev`

測試健康檢查：打開 `https://pikachu-tamagotchi-api.<你的子網域>.workers.dev/api/health` 看到 `{"ok":true,"storage":"cloudflare-d1"}` 就代表後台正式上線！

---

## API 總覽

所有 `/api/*`（除了 `/api/health`）皆須帶 Header：
`Authorization: Bearer <你的專屬 Token>`

| Method | Path | 功能 |
| :--- | :--- | :--- |
| `GET` | `/api/health` | 健康檢查（公開） |
| `GET` | `/api/me` | 取得自己的身分與對方在線狀態 |
| `PATCH` | `/api/me` | 修改自己的暱稱（`displayName`）與頭像（`avatarEmoji`） |
| `POST` | `/api/heartbeat` | 更新在線狀態，回傳最新房間 `version`、未讀紙條數、對方是否在線 |
| `GET` | `/api/room` | 讀取完整雲端存檔、成員狀態、最近 30 筆照顧日記與情侶紙條 |
| `PUT` | `/api/room` | 寫入雲端存檔（支援 `expectedVersion` 樂觀鎖防兩人互蓋，可同時附帶 `careLog`） |
| `GET / POST` | `/api/logs` | 讀取／新增共同照顧日記 |
| `GET / POST` | `/api/notes` | 讀取／傳送情侶悄悄話紙條、戳一下、送禮 |
| `PATCH` | `/api/notes/:id/read` | 將對方傳來的紙條標記為已讀 |
