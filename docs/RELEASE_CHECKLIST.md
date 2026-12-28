# EvoWorld 發布檢查

## v1.8.2 儲存修補

- 執行乾淨建置、Node 測試、瀏覽器存檔測試與畫面比對。
- 核對正式站 commit、三種尺寸及存檔回歸，再建立 Release。
- 手動和自動存檔遭拒時，仍可下載目前世界的 JSON。回退基準為 v1.8.1。

## v1.8.1 穩定版

- [ ] 消除既有流程的阻斷問題並核對回歸結果。範圍涵蓋模擬、重播、存檔、研究室、圖表、觸控與鍵盤。
- [ ] 以鎖定版本安裝，完成型別檢查、建置和 GitHub Actions 驗收。
- [ ] 核對 README、更新紀錄、驗收紀錄及展示截圖。
- [ ] 確認候選版比較基準、正式站版本檔及回退點。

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
