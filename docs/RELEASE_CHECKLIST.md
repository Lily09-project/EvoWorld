# EvoWorld 發布檢查

## v1.11.0

- [x] E01～E04　每日種子重播、野火與代謝事件、圖鑑及成就。每日挑戰另用引擎 1.3.0。
- [x] E05～E08　光影、體型與事件提示、家族樹。修正代表個體按鈕位置後，祖先與雙島切換重測通過。
- [x] E09～E12　暱稱、累計出生死亡、歷史成績及熱區取樣。修正每日計數重設造成的累計誤差。
- [x] 正式建置、94 項 Node 測試、9 種尺寸、64 組無障礙及對比檢查、跨日重試與重載及既有流程。新增 `node scripts/round24.mjs` 檢查 1280、375、320 像素。
- [ ] E13、X01～X04 沿用下方外部待驗清單。

## v1.10.0

- [x] E01～E06　四個情境、三段補食額度、十天回顧、評級、最高分與結算。確認重試、最高分隔離、拒絕儲存及存檔重播。
- [x] E07～E12　海岸與天氣效果、能量狀態、子代追蹤、警示與圖表。確認跟隨 #68 的子代 #161，並在食物短缺時測試第四次補食被拒絕。
- [x] U01～U06　更新控制項、焦點、減少動態效果、錯誤重試及說明。研究室載入中斷後恢復連線可重新開啟。
- [x] 正式建置、91 項 Node 測試、9 種尺寸、15 個畫面各 4 組 axe 與對比檢查。重測一般操作、研究室、群體、生態、分析、家族、季節、神經、復原、觸控、播放、大型族群與島嶼。
- [x] 120、500 隻分別跑完 1,000 個模擬日。神經面板壓力測試通過。瀏覽器量測未取代實體顯示器驗收。
- [x] 更新 README、更新紀錄及[結算截圖](screenshots/challenge-grade.png)。
- [ ] 外部驗收 E13、X01～X04 保留待驗。設備及紀錄要求見 [v1.9.0](#v190)。

## v1.9.4

- [x] 本機型別檢查、正式建置與 88 項 Node 測試通過。
- [x] 使用 `node scripts/next-version.mjs` 驗證桌機與手機寬度。確認族群變化與存活數一致、補食後由五格變四格、重試後恢復五格與開局族群。
- [x] 通過 9 種視窗尺寸的版面檢查。新增區塊另測 320、375、1280 像素的深淺色模式，6 組均無水平溢位或 axe 違規。
- [x] 14 個畫面或狀態在兩種寬度與深淺色模式下共 56 組 axe 與對比檢查通過。
- [x] 更新 README、版本號與更新紀錄。
- [ ] 外部驗收 E13、X01～X04 保留待驗。設備及紀錄要求見 [v1.9.0](#v190)。

部署以 [GitHub Actions](https://github.com/Lily09-project/EvoWorld/actions/workflows/pages.yml?query=branch%3Amain) 與[正式站版本檔](https://lily09-project.github.io/EvoWorld/version.txt)為準。

## v1.9.3

- [x] 島嶼總覽以山景和四項生態數據呈現世界狀態。播放列、實驗室與觀察板可各自收合，研究室和彈窗沿用森林綠配色。
- [x] 本機型別檢查、正式建置與 88 項 Node 測試通過。
- [x] 9 種視窗尺寸通過版面檢查。桌機、平板及手機模擬操作通過，並重跑 `scripts/next-version.mjs`。
- [x] 14 個畫面或狀態在兩種寬度與深淺色模式下共 56 組 axe 與對比檢查通過。
- [x] 更新 README、桌機及手機截圖、深色模式預覽與更新紀錄。
- [ ] 外部驗收 E13、X01～X04 保留待驗。設備及紀錄要求見 [v1.9.0](#v190)。

部署以 [GitHub Actions](https://github.com/Lily09-project/EvoWorld/actions/workflows/pages.yml?query=branch%3Amain) 與[正式站版本檔](https://lily09-project.github.io/EvoWorld/version.txt)為準。

## v1.9.2

- [x] 本機型別檢查、建置及 88 項 Node 測試通過。
- [x] 在桌機與手機寬度確認進度條和模擬天數同步。同情境重試回到第 0 天並恢復五次補食。
- [x] 更新 README 與更新紀錄。使用 `node scripts/next-version.mjs` 重跑新增流程。
- [ ] 外部驗收 E13、X01～X04 保留待驗。設備及紀錄要求見 [v1.9.0](#v190)。

部署以 [GitHub Actions](https://github.com/Lily09-project/EvoWorld/actions/workflows/pages.yml?query=branch%3Amain) 與[正式站版本檔](https://lily09-project.github.io/EvoWorld/version.txt)為準。

## v1.9.1

- [x] 本機型別檢查、正式建置及 88 項 Node 測試通過。
- [x] 在 1280 與 375 像素寬度驗證兩種挑戰、天數與剩餘補食提示、切回自由模擬，以及開啟畫面效果。桌機情境確認第 100 天判定成功並停止前進。
- [x] 時間軸、回溯及熱力圖回歸通過。更新 README 與更新紀錄。
- [ ] 外部驗收 E13、X01～X04 繼續待驗。設備及紀錄要求見 [v1.9.0](#v190)。

PR 通過後合併，由 [main 發布工作流程](https://github.com/Lily09-project/EvoWorld/actions/workflows/pages.yml?query=branch%3Amain) 部署。核對部署工作與[正式站版本檔](https://lily09-project.github.io/EvoWorld/version.txt)的 SHA。

## v1.9.0

### 本機驗收

- [x] 完成型別檢查、正式建置及 88 項 Node 測試。120 隻與 500 隻起始族群各跑完 1,000 個模擬日。
- [x] 在 1280 與 375 像素寬度載入雙島紀錄，核對每日統計、分岔事件、指定步數回溯及原進度復原。
- [x] 驗證生物、食物、最近一日死亡的計數與兩島共用尺度。修正熱力圖標籤對比後，56 組介面、布景和寬度組合通過。
- [x] 重測群體實驗、家譜與統計分析。群體追蹤測試改依序執行，各尺寸仍須通過原有結果比對。
- [x] 更新 README 和更新紀錄。新增功能可在建置後執行 `node scripts/next-version.mjs` 重測。

### 部署核對

以 [main 的發布工作流程](https://github.com/Lily09-project/EvoWorld/actions/workflows/pages.yml?query=branch%3Amain) 中相同提交的建置和部署結果為準。部署工作會核對[正式站版本檔](https://lily09-project.github.io/EvoWorld/version.txt)與提交 SHA。回退基準為 [v1.8.2](https://github.com/Lily09-project/EvoWorld/releases/tag/v1.8.2)。

### 外部驗收待驗

- [ ] X01 以 iPhone Safari、Android Chrome 和 macOS Safari 記錄主要流程、切換分頁及錯誤復原。
- [ ] X02 以 NVDA 和 VoiceOver 驗證操作提示、焦點返回和讀出內容，附轉錄或錄音。
- [ ] X03 在支援內建語言模型的 Chrome 實測解析、確認、取消與無效輸出，附模型狀態及操作紀錄。
- [ ] E13 首次使用者走完導覽，附操作時間、協助次數及錄影或截圖。
- [ ] X04 在標準 60 Hz 實體顯示器測量神經及季節場景，附刷新率、FPS 與步進紀錄。

## v1.8.2 儲存修補

- [x] 候選版通過建置、Node 測試、瀏覽器存檔測試及畫面比對。[候選版 CI](https://github.com/Lily09-project/EvoWorld/actions/runs/52306420067)
- [x] 正式站提交為 `95beef5`。公開站三種尺寸與存檔回歸通過。[部署](https://github.com/Lily09-project/EvoWorld/actions/runs/52307085047) · [Release](https://github.com/Lily09-project/EvoWorld/releases/tag/v1.8.2)
- [x] 手動和自動存檔遭拒時，仍可下載目前世界的 JSON。回退基準為 v1.8.1。

本機補驗 84 個畫面組合與 4 個 Chromium 200% 縮放及鍵盤案例。實機、原生 Safari、讀屏、具備內建模型的瀏覽器與首次使用者操作仍需要對應證據。

## v1.8.1 穩定版

- [x] 完成 v1.8.1 發布回歸，涵蓋模擬、重播、研究室、圖表、觸控與鍵盤。額滿例外由 v1.8.2 修正。
- [x] 以鎖定版本安裝，完成型別檢查、建置和 GitHub Actions 驗收。
- [x] 核對 README、更新紀錄、驗收紀錄及展示截圖。
- [x] 確認候選版比較基準、正式站版本檔及前版回退點。

需要另備測試環境的項目包括原生 Safari、iPhone 與 Android 實機、NVDA／VoiceOver、標準 60 Hz 的指定場景及支援內建語言模型的瀏覽器。實測結果記入 [驗收紀錄](ACCEPTANCE.md)。

## v1.1.0 歷史紀錄

[首頁](../README.md) · [測試證據](ACCEPTANCE.md) · [雲端執行紀錄](https://github.com/Lily09-project/EvoWorld/actions/workflows/pages.yml)

- [x] 本機型別檢查、核心測試、建置、桌機及兩種窄螢幕操作。
- [x] 更新方法、截圖、版本及已知限制。
- [x] 核對三組實驗、重播與匯出。
- [x] GitHub Ubuntu 預設 Chrome 兩種尺寸皆達 59.88 FPS。Windows 預設無頭 Chrome 的空白頁約 30 Hz，該環境未達 50 FPS。
- [ ] 實體手機與首次使用者實測。

每次發行均須核對對應提交的雲端狀態和 [Pages](GITHUB_PAGES.md) 版本檔。

## v1.3.0

核對 reports/brain.jsonl，執行 node scripts/brain.mjs 與舊套件。補記真機、Safari、NVDA、VoiceOver、完整歷史回歸。合併前確認最後有效版本與回退。 [細節與驗收範圍](BRAIN.md)
