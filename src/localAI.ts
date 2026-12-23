// Optional inference only. The caller validates the application-specific JSON schema.
type Session = {
  prompt(text: string, options: { signal: AbortSignal }): Promise<string>;
  destroy(): void;
};
type BrowserAI = {
  availability(): Promise<string>;
  create(options: { signal: AbortSignal }): Promise<Session>;
};
async function infer(text: string, signal: AbortSignal) {
  const api = (globalThis as typeof globalThis & { LanguageModel?: BrowserAI })
    .LanguageModel;
  if (api && (await api.availability()) === "available") {
    signal.throwIfAborted();
    const session = await api.create({ signal });
    try {
      signal.throwIfAborted();
      return await session.prompt(text, { signal });
    } finally {
      session.destroy();
    }
  }
  // Never contact a loopback server from a public site.
  if (
    typeof location !== "undefined" &&
    ["localhost", "127.0.0.1"].includes(location.hostname) &&
    window.confirm(
      "瀏覽器沒有就緒的模型。允許本次將提示交給此電腦的 Ollama gemma3 處理嗎？取消可使用手動操作。",
    )
  ) {
    signal.throwIfAborted();
    const response = await fetch("http://127.0.0.1:11434/api/generate", {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gemma3:latest",
        prompt: text,
        stream: false,
        format: "json",
        options: { temperature: 0, num_predict: 512 },
      }),
    });
    if (!response.ok) throw Error("本機模型未就緒");
    return (await response.json()).response as string;
  }
  throw Error("未啟用本機模型，請使用手動設定");
}

export async function askLocal(
  prompt: string,
  external: AbortSignal,
): Promise<string> {
  external.throwIfAborted();
  if (!prompt.trim() || prompt.length > 8192) throw Error("請縮短或補充問題");
  const signal = AbortSignal.any([external, AbortSignal.timeout(15000)]);
  let stop: () => void = () => {};
  const interrupted = new Promise<never>((_, reject) => {
    stop = () => reject(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
  });
  try {
    const raw = await Promise.race([infer(prompt, signal), interrupted]);
    signal.throwIfAborted();
    if (typeof raw !== "string" || raw.length > 8192)
      throw Error("回覆過長或格式錯誤");
    const obj = JSON.parse(
      raw.trim().replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i, "$1"),
    );
    if (!obj || typeof obj !== "object" || Array.isArray(obj))
      throw Error("回覆必須是 JSON 物件");
    return JSON.stringify(obj);
  } finally {
    signal.removeEventListener("abort", stop);
  }
}
