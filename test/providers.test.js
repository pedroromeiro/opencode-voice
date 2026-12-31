import assert from "node:assert/strict";
import test from "node:test";

import {
  buildFfmpegInputArgs,
  buildFfmpegRecordArgs,
  buildPlayCommand,
  parseDshowDevices,
  parseFfmpegSources,
} from "../lib/audio.js";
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
  assert.equal(buildFfmpegRecordArgs(null, "/tmp/a.wav", true).includes("-af"), true);
  assert.equal(buildFfmpegInputArgs(null, false).at(-1), "default");
  assert.equal(buildFfmpegInputArgs("RDPSource", false).at(-1), "RDPSource");
  assert.deepEqual(buildFfmpegInputArgs(null, true), ["-f", "openal", "-i", ""]);
  assert.equal(buildFfmpegInputArgs("@device_1", true).at(-1), "audio=@device_1");
  for (const player of ["ffplay.exe", "ffmpeg", "play"]) {
    const { command, args } = buildPlayCommand(24000, player);
    assert.equal(command, player);
    assert.equal(args.includes("24000"), true);
  }
});

test("parses DirectShow microphones, skipping cameras and log noise", () => {
  const text = [
    '[in#0 @ 01] "HD Camera" (video)',
    '[in#0 @ 01]   Alternative name "@device_pnp_cam"',
    "I2026-12-31 (10168) [INFO] [VCAMDS] ffmpeg.exe",
    '[in#0 @ 01] "Microfone (USB)" (audio)',
    '[in#0 @ 01]   Alternative name "@device_cm_{33D9}\\wave_{CF49}"',
    "Error opening input file dummy.",
  ].join("\r\n");
  assert.deepEqual(parseDshowDevices(text), [
    { name: "@device_cm_{33D9}\\wave_{CF49}", label: "Microfone (USB)" },
  ]);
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
