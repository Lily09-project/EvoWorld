# EvoWorld 效能與測試範圍

## v1.0.2

本機建置主程式 30.42 kB，gzip 13.92 kB，Worker 9.58 kB。v1.0.1 Linux Chrome 在 120 與 500 隻的既有紀錄約 59.88 FPS。Windows 無頭瀏覽器的更新頻率較低，不能跨環境推算加速幅度。請從 [CI](https://github.com/Lily09-project/EvoWorld/actions) 比對相同平台的測量。

執行 `node --experimental-test-coverage --test --test-coverage-include='src/*' tests/*.test.ts`，analysis、engine 與 session 合計行覆蓋率 94.30%，分支 95.53%。只統計已載入的模組，介面與瀏覽器流程另見[驗收](ACCEPTANCE.md)。

後續比較須固定瀏覽器、裝置及輸入，各版本至少重跑三次，記錄中位數及尾端延遲。本輪未取得同機多次前後測。

[v1.0.2 GitHub 測試](https://github.com/Lily09-project/EvoWorld/actions/runs/51218707823) 的桌機 500 隻與窄視窗 120 隻中位數均為 59.88 FPS。單步 P95 分別為 0.461 與 0.105 ms，繪製 P95 為 1.30 與 0.70 ms。

## v1.0.3 長時間模擬

Windows、Node 24.24.0、種子 2048、160 × 100，執行 `node --expose-gc scripts/endurance.mjs`。每組 200,000 步，每 100 天回收後取樣。起始 120 隻的堆積用量由 8,787 增至 12,170 KiB，末日 166 隻。起始 500 隻由 9,237 增至 12,317 KiB，末日 152 隻。兩組單步 P95 皆約 0.0324 ms。初始族群會變化，這些數字只代表引擎。用量隨紀錄累積而上升，仍須分析歷史與家族記錄的保留成本，未量測瀏覽器全程用量。

## v1.0.4 同機三輪

種子 2048，160 × 100 世界，Windows Node 24，單輪 1,000 天。執行 `node --expose-gc scripts/endurance.mjs 120` 和 `node --expose-gc scripts/endurance.mjs 500`，每輪新行程，取三輪中位數。dayAndHeapKiB 的三欄為日數、堆積、ArrayBuffer，後兩者皆為 KiB。v1.0.3 基準使用舊版腳本，兩組同一行程，舊版歷史只用堆積。

| 初始數 | 舊版堆積增量 | 新版堆積加陣列增量 | 單步 P95 毫秒 | 末日存活 |
| --- | ---: | ---: | --- | ---: |
| 120 | 3375 | 1476 | 0.0325 → 0.0319 | 166 |
| 500 | 3078 | 1403 | 0.0329 → 0.0324 | 152 |

增量約降 56% 與 54%。兩組保留的歷史仍會成長，未含完整瀏覽器及顯示卡用量。原始陣列以 128 筆分塊，18 個數字保留雙精度，控制器額外欄位獨立保存。透過橢圓半徑與擾動總幅度排除遠離海岸的點，邊界仍執行完整三角函式。
