// Fish Audio speech synthesis, streamed as raw 16-bit mono PCM.

export const FISH_RATE = 24000;
export const DEFAULT_FISH_MODEL = "s2-pro";

export function buildFishRequest({ endpoint, model, voice, apiKey }, text) {
  return {
    url: `${endpoint.replace(/\/+$/, "")}/tts`,
    headers: {
      "Content-Type": "application/json",
      model: model || DEFAULT_FISH_MODEL,
      ...(apiKey ? { Authorization: "Bearer " + apiKey } : {}),
    },
    body: JSON.stringify({
      text,
      format: "pcm",
      sample_rate: FISH_RATE,
      latency: "balanced",
      ...(voice ? { reference_id: voice } : {}),
    }),
  };
}

export async function requestFishSpeech(config, text, signal) {
  const { url, headers, body } = buildFishRequest(config, text);
  const response = await fetch(url, { method: "POST", headers, body, signal });
  if (response.ok) return response.body;
  let detail = "";
  try {
    detail = (await response.json())?.message || "";
  } catch {}
  throw new Error(`Fish Audio error ${response.status}${detail ? `: ${detail}` : ""}`);
}
