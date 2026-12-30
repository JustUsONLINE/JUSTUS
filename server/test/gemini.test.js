import assert from "node:assert/strict";
import { test } from "node:test";
import { createGeminiClient } from "../src/gemini.js";

test("Gemini client sends structured-output request and reads native candidate text", async () => {
  let requestUrl;
  let requestOptions;
  const client = createGeminiClient({
    apiKey: "test-gemini-key",
    fetchImpl: async (url, options) => {
      requestUrl = url;
      requestOptions = options;
      return new Response(JSON.stringify({
        candidates: [{
          finishReason: "STOP",
          content: { parts: [{ text: '{"lines":' }, { text: '["one","two","three","four","five"]}' }] },
        }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    },
  });
  const signal = new AbortController().signal;
  const text = await client.generateContent({ model: "gemini-helium", prompt: "Make five lines", signal });
  assert.equal(requestUrl, "https://generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent");
  assert.equal(requestOptions.headers["x-goog-api-key"], "test-gemini-key");
  assert.equal(requestOptions.signal, signal);
  const body = JSON.parse(requestOptions.body);
  assert.equal(body.contents[0].parts[0].text, "Make five lines");
  assert.equal(body.generationConfig.responseMimeType, "application/json");
  assert.deepEqual(JSON.parse(text), { lines: ["one", "two", "three", "four", "five"] });
});

test("Gemini client preserves provider error status for actionable API errors", async () => {
  const client = createGeminiClient({
    apiKey: "test-gemini-key",
    fetchImpl: async () => new Response(JSON.stringify({
      error: { status: "RESOURCE_EXHAUSTED", message: "Quota exhausted." },
    }), { status: 429, headers: { "Content-Type": "application/json" } }),
  });
  await assert.rejects(
    client.generateContent({ model: "gemini-helium", prompt: "Make five lines" }),
    (error) => error.status === 429 && error.code === "RESOURCE_EXHAUSTED" && error.message === "Quota exhausted.",
  );
});

test("Gemini client reports candidate finish reason when it returns no text", async () => {
  const client = createGeminiClient({
    apiKey: "test-gemini-key",
    fetchImpl: async () => new Response(JSON.stringify({
      candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [] } }],
    }), { status: 200, headers: { "Content-Type": "application/json" } }),
  });
  await assert.rejects(
    client.generateContent({ model: "gemini-helium", prompt: "Make five lines" }),
    (error) => error.code === "GEMINI_EMPTY_RESPONSE" && error.message.includes("MAX_TOKENS"),
  );
});

test("Gemini client uses the follow-up response schema when supplied", async () => {
  let requestOptions;
  const client = createGeminiClient({
    apiKey: "test-gemini-key",
    fetchImpl: async (_url, options) => {
      requestOptions = options;
      return Response.json({
        candidates: [{ content: { parts: [{ text: '{"line":"A lovely reply."}' }] } }],
      });
    },
  });
  const responseSchema = {
    type: "OBJECT",
    properties: { line: { type: "STRING" } },
    required: ["line"],
  };
  await client.generateContent({
    model: "gemini-helium",
    prompt: "Write a follow-up",
    responseSchema,
  });
  assert.deepEqual(JSON.parse(requestOptions.body).generationConfig.responseSchema, responseSchema);
});
