# EvoWorld 接續紀錄

基準為 [v1.0.1](https://github.com/Lily09-project/EvoWorld/tree/v1.0.1)。本輪目標 v1.0.2，完整範圍與相依關係見[工作清單](../PLAN.md)。以 [Actions](https://github.com/Lily09-project/EvoWorld/actions) 的部署結果及正式站 version.txt 核對實際發布版本。

## 本輪驗收

將統計計算和圖表拆出主入口。已乾旱或停止再生時，分岔會恢復對照島降雨。保留舊操作紀錄格式，增加三槽存檔、干預提示、共同日期軸與等比例匯出。11 項 Node 測試通過。

本機通過 pnpm build、node scripts/layout.mjs 九種寬度及 node scripts/smoke.mjs 三種視窗。Chrome 模擬視窗仍須補真機與 Safari 測試。見[驗收案例](ACCEPTANCE.md)及[手機畫面](screenshots/mobile.png)。

## v1.0.3 優先順序

1. 分離主入口的互動、繪圖排程和 Worker 通訊，核對同種子重播及暫停後步數。
2. 比較 120 與 500 隻的幀時間、訊息量和長時間記憶體。
3. 補小螢幕操作、鍵盤焦點與全螢幕切換測試。
