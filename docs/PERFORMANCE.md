# EvoWorld 效能與測試範圍

## v1.0.2

本機建置主程式 30.42 kB，gzip 13.92 kB，Worker 9.58 kB。v1.0.1 Linux Chrome 在 120 與 500 隻的既有紀錄約 59.88 FPS。Windows 無頭瀏覽器的更新頻率較低，不能跨環境推算加速幅度。請從 [CI](https://github.com/Lily09-project/EvoWorld/actions) 比對相同平台的測量。

執行 `node --experimental-test-coverage --test --test-coverage-include='src/*' tests/*.test.ts`，analysis、engine 與 session 合計行覆蓋率 94.30%，分支 95.53%。只統計已載入的模組，介面與瀏覽器流程另見[驗收](ACCEPTANCE.md)。

後續比較須固定瀏覽器、裝置及輸入，各版本至少重跑三次，記錄中位數及尾端延遲。本輪未取得同機多次前後測。
