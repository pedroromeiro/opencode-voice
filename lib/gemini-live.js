// Gemini Live transcription: streams microphone PCM over a WebSocket and
// reports interim and final text while the user is speaking.

import { spawn } from "node:child_process";
import { recorderStdin, stopRecorder } from "./audio.js";
import { geminiBaseUrl } from "./gemini.js";

const FINAL_TIMEOUT_MS = 6000;
const QUIET_TIMEOUT_MS = 1500;
const CONNECT_TIMEOUT_MS = 10000;
const RECORDER_EXIT_TIMEOUT_MS = 2000;

// The Live API expects regional codes.
const LIVE_LANGUAGES = {
  en: "en-US",
  zh: "cmn-Hans-CN",
  yue: "yue-Hant-HK",
  ja: "ja-JP",
  ko: "ko-KR",
  de: "de-DE",
  fr: "fr-FR",
  es: "es-419",
  pt: "pt-BR",
  ru: "ru-RU",
  it: "it-IT",
};

export function buildLiveUrl(endpoint, apiKey) {
  const url = new URL(geminiBaseUrl(endpoint));
  const version = url.pathname.replace(/^\/|\/$/g, "") || "v1beta";
  return `wss://${url.host}/ws/google.ai.generativelanguage.${version}.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(apiKey)}`;
}

export function buildLiveSetup(model, language) {
  const code = LIVE_LANGUAGES[language] || language;
  return {
    setup: {
      model: `models/${model}`,
      generationConfig: { responseModalities: ["TEXT"] },
      // Not "SMART" mode: it treats speech such as "delete that function" as
      // an instruction to edit the transcript.
      inputAudioTranscription: { languageCodes: code && code !== "auto" ? [code] : [] },
    },
  };
}

/**
 * Start recording and transcribing.
 *
 * onInterim replaces the current segment, onFinal completes it, and onEnd runs
 * exactly once with an error message or null.
 */
export function startLiveTranscription({
  url,
  setup,
  recorder,
  onInterim,
  onFinal,
  onEnd,
  logger,
  WebSocketImpl = globalThis.WebSocket,
}) {
  let ready = false;
  let recorderDone = false;
  let stopping = false;
  let ended = false;
  let interim = "";
  let timer = null;
  let stderr = "";
  const queue = [];

  const socket = new WebSocketImpl(url);
  socket.binaryType = "arraybuffer";
  const proc = spawn(recorder.command, recorder.args, {
    stdio: [recorderStdin, "pipe", "pipe"],
    windowsHide: true,
  });
  const connectTimer = setTimeout(
    () => finish("Live transcription connection timed out"),
    CONNECT_TIMEOUT_MS,
  );

  function send(message) {
    if (socket.readyState === 1) socket.send(JSON.stringify(message));
  }

  function sendAudio(chunk) {
    send({
      realtimeInput: {
        audio: { data: chunk.toString("base64"), mimeType: "audio/pcm;rate=16000" },
      },
    });
  }

  function finish(error = null) {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    clearTimeout(connectTimer);
    if (!recorderDone) proc.kill("SIGKILL");
    try {
      socket.close(1000);
    } catch {}
    if (interim) onFinal(interim);
    interim = "";
    logger?.log("STT", `Live transcription ended error=${error}`, error ? "error" : "debug");
    onEnd(error);
  }

  function waitForFinal() {
    clearTimeout(timer);
    timer = setTimeout(() => finish(), interim ? FINAL_TIMEOUT_MS : QUIET_TIMEOUT_MS);
  }

  function endAudioIfDone() {
    if (!ready || !recorderDone || ended) return;
    send({ realtimeInput: { audioStreamEnd: true } });
    waitForFinal();
  }

  socket.onopen = () => send(setup);
  socket.onmessage = (event) => {
    if (ended) return;
    let message;
    try {
      message = JSON.parse(
        typeof event.data === "string" ? event.data : new TextDecoder().decode(event.data),
      );
    } catch {
      return;
    }
    if (message.setupComplete) {
      ready = true;
      clearTimeout(connectTimer);
      for (const chunk of queue.splice(0)) sendAudio(chunk);
      endAudioIfDone();
      return;
    }
    const content = message.serverContent;
    if (content?.interimInputTranscription?.text) {
      interim = content.interimInputTranscription.text.trim();
      onInterim(interim);
    }
    if (content?.inputTranscription) {
      interim = "";
      onFinal((content.inputTranscription.text || "").trim());
    }
    if (stopping && recorderDone) waitForFinal();
  };
  socket.onerror = () => finish("Live transcription connection failed");
  socket.onclose = (event) => {
    const detail = event.reason || `code ${event.code}`;
    finish(stopping && ready ? null : `Live transcription closed: ${detail}`);
  };

  proc.stdout.on("data", (chunk) => {
    if (ready) sendAudio(chunk);
    else queue.push(chunk);
  });
  proc.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });
  proc.on("error", (err) => {
    recorderDone = true;
    finish(`Recording failed: ${err.message}`);
  });
  proc.on("close", (code) => {
    recorderDone = true;
    if (!stopping) {
      finish(`Recording error: ${stderr.trim().split("\n").pop() || `exit code ${code}`}`);
      return;
    }
    endAudioIfDone();
  });

  return {
    stop() {
      stopping = true;
      stopRecorder(proc);
      setTimeout(() => {
        if (!recorderDone) proc.kill("SIGKILL");
      }, RECORDER_EXIT_TIMEOUT_MS);
    },
    cancel() {
      stopping = true;
      finish();
    },
  };
}
