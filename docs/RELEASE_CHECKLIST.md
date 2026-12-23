# EvoWorld 1.1.0 發布檢查

[首頁](../README.md) · [測試證據](ACCEPTANCE.md) · [雲端執行紀錄](https://github.com/Lily09-project/EvoWorld/actions/workflows/pages.yml)

- [x] 本機型別檢查、核心測試、建置、桌機及兩種窄螢幕操作。
- [x] 更新方法、截圖、版本及已知限制。
- [x] 核對三組實驗、重播與匯出。
- [x] GitHub Ubuntu 預設 Chrome 兩種尺寸皆達 59.88 FPS。Windows 預設無頭 Chrome 的空白頁約 30 Hz，該環境未達 50 FPS。
- [ ] 實體手機與首次使用者實測。

每次發行均須核對對應提交的雲端狀態和 [Pages](GITHUB_PAGES.md) 版本檔。

## v1.3.0 候選版

核對 reports/brain.jsonl，執行 node scripts/brain.mjs 與舊套件。補記真機、Safari、NVDA、VoiceOver、完整歷史回歸。合併前確認最後有效版本與回退。 [細節與驗收範圍](BRAIN.md)
