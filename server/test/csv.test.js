import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCsv } from "../src/csv.js";

test("CSV parser accepts UTF-8 BOM files and splits pipe-delimited tags", () => {
  assert.deepEqual(parseCsv("\uFEFFtext,style,tags\n\"A charming, original line.\",romantic,first date|poetic"), [{
    text: "A charming, original line.",
    style: "romantic",
    tags: ["first date", "poetic"],
  }]);
});

test("CSV parser rejects duplicate headers", () => {
  assert.throws(() => parseCsv("text,style,text\nline,romantic,duplicate"), /headers must be/);
});
