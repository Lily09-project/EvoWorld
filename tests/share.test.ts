import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// What a chat app reads when a link to the site is pasted.
test("the link preview has a description and a picture of the stated size", () => {
  const html = readFileSync("index.html", "utf8");
  const read = (key: string) =>
    new RegExp(`(?:property|name)="${key}"\\s+content="([^"]+)"`).exec(
      html,
    )?.[1] ?? "";
  for (const key of ["description", "og:title", "og:description", "og:url"])
    assert(read(key).length > 5, key);
  assert.equal(read("twitter:card"), "summary_large_image");
  const picture = new URL(read("og:image"));
  assert.equal(picture.origin + "/EvoWorld/", read("og:url"));
  const jpg = readFileSync("public/" + picture.pathname.split("/").pop());
  // Walk the JPEG segments to the frame header, which holds the size.
  let at = 2;
  while (jpg[at + 1] < 0xc0 || jpg[at + 1] > 0xc2)
    at += 2 + jpg.readUInt16BE(at + 2);
  assert.deepEqual(
    [jpg.readUInt16BE(at + 7), jpg.readUInt16BE(at + 5)].map(String),
    [read("og:image:width"), read("og:image:height")],
  );
});
