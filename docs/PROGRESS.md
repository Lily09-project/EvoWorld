# EvoWorld 接續紀錄

基準為 [v1.0.1](https://github.com/Lily09-project/EvoWorld/tree/v1.0.1)。目前進度 v1.1.0，完整範圍與相依關係見[工作清單](../PLAN.md)。以 [Actions](https://github.com/Lily09-project/EvoWorld/actions) 的部署結果及正式站 version.txt 核對實際發布版本。

## v1.0.4

13 項 Node 測試、九尺寸 Chrome、三尺寸 Chrome 與 Edge 通過。千日測試與舊版對照見效能文件。下一步為獨立版本的食物鏈和初次使用流程。

以下保留早期版本的工作紀錄。

## v1.0.2 驗收

將統計計算和圖表拆出主入口。已乾旱或停止再生時，分岔會恢復對照島降雨。保留舊操作紀錄格式，增加三槽存檔、干預提示、共同日期軸與等比例匯出。11 項 Node 測試通過。

本機通過 pnpm build、node scripts/layout.mjs 九種寬度及 node scripts/smoke.mjs 三種視窗。Chrome 模擬視窗仍須補真機與 Safari 測試。見[驗收案例](ACCEPTANCE.md)及[手機畫面](screenshots/mobile.png)。

## v1.0.3 已實作

可獨立收合播放列、實驗室與觀察板。全螢幕受限時改用專注模式，按 Esc 返回。 深淺色切換與重載、九種尺寸測試通過。見[截圖](screenshots/dark.png)和 [v1.0.2 部署紀錄](https://github.com/Lily09-project/EvoWorld/actions/runs/51218707823)。

## 尚待處理

首頁選擇、角色動態與地形光影尚未完成。

1. 分離主入口的互動、繪圖排程和 Worker 通訊，核對同種子重播及暫停後步數。
2. 比較 120 與 500 隻的幀時間、訊息量和長時間記憶體。
3. 補小螢幕操作、鍵盤焦點與全螢幕切換測試。

### 回歸修正

雲端先後揭露快速重開存檔與雙島狀態更新的時序問題。測試保留原驗收，另加入延遲情境。兩組千日模擬均完成，堆積用量持續上升，詳見[效能紀錄](PERFORMANCE.md)。

## v1.1.0

食物鏈模型、首次導覽、物種造型及出生提示已接入。十組百日實驗五組共存、三組只剩單物種、兩組全滅。舊版世界仍可重播。記憶體的千日基準屬經典引擎。較長期的食物鏈平衡和瀏覽器記憶體仍待驗證。

## v1.1.1

E12–E14、E26 完成，E02 增加獨立家族與統計模組。重跑固定種子，結果見[驗收](ACCEPTANCE.md)。
