# EvoWorld 效能與測試範圍

## v1.0.2

本機建置主程式 30.42 kB，gzip 13.92 kB，Worker 9.58 kB。v1.0.1 Linux Chrome 在 120 與 500 隻的既有紀錄約 59.88 FPS。Windows 無頭瀏覽器的更新頻率較低，不能跨環境推算加速幅度。請從 [CI](https://github.com/Lily09-project/EvoWorld/actions) 比對相同平台的測量。

執行 `node --experimental-test-coverage --test --test-coverage-include='src/*' tests/*.test.ts`，analysis、engine 與 session 合計行覆蓋率 94.30%，分支 95.53%。只統計已載入的模組，介面與瀏覽器流程另見[驗收](ACCEPTANCE.md)。

後續比較須固定瀏覽器、裝置及輸入，各版本至少重跑三次，記錄中位數及尾端延遲。本輪未取得同機多次前後測。

[v1.0.2 GitHub 測試](https://github.com/Lily09-project/EvoWorld/actions/runs/51218707823) 的桌機 500 隻與窄視窗 120 隻中位數均為 59.88 FPS。單步 P95 分別為 0.461 與 0.105 ms，繪製 P95 為 1.30 與 0.70 ms。

## v1.0.3 長時間模擬

Windows、Node 24.24.0、種子 2048、160 × 100，執行 `node --expose-gc scripts/endurance.mjs`。每組 200,000 步，每 100 天回收後取樣。起始 120 隻的堆積用量由 8,787 增至 12,170 KiB，末日 166 隻。起始 500 隻由 9,237 增至 12,317 KiB，末日 152 隻。兩組單步 P95 皆約 0.0324 ms。初始族群會變化，這些數字只代表引擎。用量隨紀錄累積而上升，仍須分析歷史與家族記錄的保留成本，未量測瀏覽器全程用量。
