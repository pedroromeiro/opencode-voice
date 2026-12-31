import assert from "node:assert/strict";
import test from "node:test";

import { buildFfmpegRecordArgs, buildPlayCommand, parseFfmpegSources } from "../lib/audio.js";
import { buildFishRequest } from "../lib/fish-audio.js";
import {
  buildGeminiTranscriptionRequest,
  geminiBaseUrl,
  isGeminiEndpoint,
  parseGeminiTranscription,
} from "../lib/gemini.js";

test("detects Gemini endpoints and strips the OpenAI suffix", () => {
  const base = "https://generativelanguage.googleapis.com/v1beta";
  assert.equal(isGeminiEndpoint(base), true);
  assert.equal(isGeminiEndpoint("https://openrouter.ai/api/v1"), false);
  assert.equal(geminiBaseUrl(`${base}/openai/`), base);
});

test("builds Gemini requests with inline audio and a language hint", () => {
  const audio = Buffer.from("RIFFfakewav");
  const request = buildGeminiTranscriptionRequest("gemini-test", audio, "secret", "pt");
  const body = JSON.parse(request.body);

  assert.equal(request.path, "/models/gemini-test:generateContent");
  assert.equal(request.headers["x-goog-api-key"], "secret");
  assert.equal(body.contents[0].parts[0].inlineData.data, audio.toString("base64"));
  assert.match(body.systemInstruction.parts[0].text, /language is "pt"/);
});

test("parses Gemini transcripts, treating NO_SPEECH as empty", () => {
  const reply = (text) => ({ candidates: [{ content: { parts: [{ text }] } }] });
  assert.equal(parseGeminiTranscription(reply(" Olá \n")), "Olá");
  assert.equal(parseGeminiTranscription(reply("NO_SPEECH\n")), "");
  assert.equal(parseGeminiTranscription({}), "");
});

test("builds Fish Audio requests, omitting the voice by default", () => {
  const config = { endpoint: "https://api.fish.audio/v1/", apiKey: "secret" };
  const request = buildFishRequest(config, "Olá");
  assert.equal(request.url, "https://api.fish.audio/v1/tts");
  assert.equal(request.headers.model, "s2-pro");
  assert.equal(request.headers.Authorization, "Bearer secret");
  assert.equal("reference_id" in JSON.parse(request.body), false);
  assert.equal(
    JSON.parse(buildFishRequest({ ...config, voice: "abc" }, "Olá").body).reference_id,
    "abc",
  );
});

test("builds ffmpeg audio commands", () => {
  assert.equal(buildFfmpegRecordArgs(null, "/tmp/a.wav", false).includes("-af"), false);
  assert.equal(buildFfmpegRecordArgs("RDPSource", "/tmp/a.wav", true).includes("RDPSource"), true);
  assert.equal(buildPlayCommand(24000, true).command, "ffmpeg");
  assert.equal(buildPlayCommand(24000, false).command, "play");
});

test("parses ffmpeg sources and filters out monitors", () => {
  const text = `Auto-detected sources for pulse:
  RDPSink.monitor [Monitor of RDP Sink] (none)
* RDPSource [RDP Source] (none)
`;
  assert.deepEqual(parseFfmpegSources(text), [
    { name: "RDPSource", label: "RDP Source (RDPSource)" },
  ]);
});
