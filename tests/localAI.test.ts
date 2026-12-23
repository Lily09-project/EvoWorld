import test from "node:test";
import assert from "node:assert/strict";
import { askLocal } from "../src/localAI.ts";
test("local assistant rejects invalid output and releases the session", async () => {
  const global = globalThis as any;
  let released = 0,
    answer = '{"ok":true}';
  global.LanguageModel = {
    availability: async () => "available",
    create: async () => ({
      prompt: async () => answer,
      destroy: () => released++,
    }),
  };
  try {
    const run = () => askLocal("demo", new AbortController().signal);
    assert.equal(await run(), answer);
    for (answer of ["[]", "null", "not json", "x".repeat(9000)])
      await assert.rejects(run);
    assert.equal(released, 5);
    await assert.rejects(askLocal("demo", AbortSignal.abort()));
    global.LanguageModel.availability = async () => "downloadable";
    await assert.rejects(run());
    assert.equal(released, 5);
  } finally {
    delete global.LanguageModel;
  }
});
