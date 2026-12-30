export function createGeminiClient({ apiKey, fetchImpl = fetch }) {
  return {
    async generateContent({ model, prompt, responseSchema, signal }) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const schema = responseSchema || {
        type: "OBJECT",
        properties: {
          lines: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["lines"],
      };
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            maxOutputTokens: 700,
            responseMimeType: "application/json",
            responseSchema: schema,
          },
        }),
        signal,
      });
      const result = await response.json();
      if (!response.ok) {
        const error = new Error(result.error?.message || "Gemini request failed.");
        error.status = response.status;
        error.code = result.error?.status;
        throw error;
      }

      const candidate = result.candidates?.[0];
      const text = candidate?.content?.parts
        ?.map((part) => typeof part.text === "string" ? part.text : "")
        .join("")
        .trim();
      if (!text) {
        const finishReason = candidate?.finishReason || result.promptFeedback?.blockReason || "no candidate text";
        const error = new Error(`Gemini returned no text (${finishReason}).`);
        error.code = "GEMINI_EMPTY_RESPONSE";
        throw error;
      }
      return text;
    },
  };
}
