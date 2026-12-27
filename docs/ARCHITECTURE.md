# 模擬與回放

1.0.1 的遠景使用共用圖集，以家族顏色、感知半徑、方向及擺動相位選擇影格。只有選取、追蹤家族和近景需要逐隻向量繪製。食物圖像重用，畫面外不送出繪圖命令。一般播放時控制面板最多每 100 毫秒更新一次，畫布仍讀取最新 Worker 狀態。暫停、切換背景或啟用減少動態偏好時不持續排程動畫。這些調整不影響引擎步數與存檔。

[引擎](../src/engine.ts) 使用種子、步、個體與通道產生亂數。Worker 持有可變世界與指令序列，僅傳送新增死亡紀錄，重建時重置前端索引。Canvas 動畫不改變步數。死亡個體保留親代、基因、死亡步及能量，歷史越長記憶體越多。

[工作執行緒](../src/worker.ts) 每千步保存世界及操作偏移，最多 20 份。回溯只取目標之前的檢查點，按原序補做同一步尚未執行的指令。切換歷史分支時清除快取。最近 12 份分支存在記憶體，下載僅包含當前分支。

[格式 1](../src/session.ts) 接受早期無 engine 欄位的存檔與 1.0.0，拒絕未知引擎、越界步數與不合法分岔。檔案由種子重建，不接受外部世界物件。

## 1.0.2 模組

[分析模組](../src/analysis.ts) 集中處理降雨對照、統計與等比布局，供 Worker、介面和測試共用。[圖表模組](../src/charts.ts) 按同一時間範圍繪製雙島曲線，若某島提前終止，曲線停在實際終點。保存格式沿用版本 1，engine 欄位為 1.0.0。IndexedDB 的 worlds 儲存區沿用 auto，另加入 slot1 至 slot3，舊資料無須遷移。

## 1.0.4

scheduler.ts 負責動畫啟停。gestures.ts 計算雙指縮放後的視野，ending.ts 由逐日紀錄與死亡個體整理結局摘要。extinction.ts 整理各物種的出生、死因與消失前十天，societyStudy.ts 負責多種子配對與判讀，網頁與 scripts/society.ts 共用。societyTrace.ts 比對兩組的家族與個體，並重播單一個體的事件與能量收支，societyTraceView.ts 負責呈現。捕食者與獵物由 engine.ts 的觀察介面回報，不影響模擬結果。archive.ts 透過 WeakMap 維護各世界的歷史，Worker 僅傳送新增資料，主畫面按需讀取家族。複製世界時共用已滿區塊，未滿區塊另複製。JSON 仍只儲存種子與命令，不依賴內部記憶體格式。

## v1.1.1

Worker 按世界以 WeakMap 增量記錄各家族死亡索引，回溯後改用重建的世界。pedigree.ts 負責祖先路徑與可取消的單島重播，lineage.ts 呈現家族。主畫面各家族僅快取最近 30 筆索引。insightsModel.ts 彙總，insightsChart.ts 和 insights.ts 共用結果。

## v1.2.0

terrain.ts 產生地表並快取兩岸最短路徑，climate.ts 控制氣候與災害，migration.ts 記錄定居並回算指定時點。Worker 傳送即時摘要，開啟報告才傳完整事件。季節模型使用固定精度降低不同執行環境的差異，詳見[模型參數](ENVIRONMENT.md)。

## v1.3.0

引擎保留最近推論步與實際移動。Worker 接收帶序號的 probe，按需取個體及親代。brain.ts 共用 network 運算，關閉時停止單步。 [細節與驗收範圍](BRAIN.md)

## 大型族群

[packed.ts](../src/packed.ts) 處理播放中的傳輸。頁面已經有每隻個體的基因與親代，所以只傳會變動的數字，放在一個直接移交的陣列。新生個體傳一次完整資料，逐日紀錄在換日時才傳。暫停、換世界或開啟分析時仍傳完整世界。[測試](../tests/packed.test.ts)逐欄核對還原後的世界與原本相同。神經世界維持整份傳送。

[sprites.ts](../src/sprites.ts) 以 WebGL 2 一次畫完超過 800 隻的遠景生物，圖案與逐隻繪製共用同一張圖集。

重算存檔時每 5 天留一份檢查點，最多 20 份。開啟存檔後往回跳，只需從最近的檢查點補算。

## 自動存檔與底圖

[storage.ts](../src/storage.ts) 以 auto/ 開頭的鍵保存每次開啟的紀錄，1.7.0 以前的單一 auto 鍵只讀取不再寫入。讀取舊檔、寫入新檔與清理在同一個 IndexedDB 交易完成。Worker 在換掉世界之前先送出最後一份紀錄，並附上世界序號，頁面據此決定是否另開一份。

[scenery.ts](../src/scenery.ts) 繪製經典島嶼。頁面先顯示預先畫好的 island.webp，由 [island.mjs](../scripts/island.mjs) 以同一段程式產生並核對，[sceneryWorker.ts](../src/sceneryWorker.ts) 用 OffscreenCanvas 完成細緻版本後替換。瀏覽器不支援時改由頁面稍後繪製。
