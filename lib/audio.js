// Audio command helpers. macOS uses sox, Windows uses ffmpeg/ffplay, and Linux
// uses sox where available with ffmpeg + PulseAudio as the fallback.

import fs from "node:fs";
import path from "node:path";

export const isWindows = process.platform === "win32";

export function commandOnPath(name) {
  const pathDirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  const names = isWindows && !path.extname(name) ? [`${name}.exe`, `${name}.cmd`] : [name];
  return pathDirs.some((dir) => names.some((file) => fs.existsSync(path.join(dir, file))));
}

export function shouldUseFfmpeg(soxCommand) {
  return process.platform === "linux" && !commandOnPath(soxCommand) && commandOnPath("ffmpeg");
}

export function isWSL() {
  return Boolean(process.env.WSL_DISTRO_NAME || process.env.WSL_INTEROP);
}

// WSLg stops delivering sound to Windows once the microphone has been open for
// a while, so a Windows player is preferred there when one is installed.
export function detectPlayer() {
  if (isWindows || (isWSL() && commandOnPath("ffplay.exe"))) return "ffplay.exe";
  return shouldUseFfmpeg("play") ? "ffmpeg" : "play";
}

// DirectShow has no default device, so on Windows OpenAL covers that case.
export function buildFfmpegInputArgs(mic, windows = isWindows) {
  if (!windows) return ["-f", "pulse", "-fragment_size", "9600", "-i", mic || "default"];
  if (!mic) return ["-f", "openal", "-i", ""];
  return ["-f", "dshow", "-audio_buffer_size", "50", "-i", `audio=${mic}`];
}

// Windows has no SIGINT for child processes: killing ffmpeg there would drop
// buffered audio and leave WAV headers unfinished, so it gets its "q" key.
export const recorderStdin = isWindows ? "pipe" : "ignore";

export function stopRecorder(proc) {
  if (!isWindows) {
    proc.kill("SIGINT");
    return;
  }
  proc.stdin.on("error", () => {});
  proc.stdin.end("q");
}

export function buildFfmpegRecordArgs(mic, wavFile, trimSilence) {
  return [
    "-hide_banner",
    "-loglevel",
    "error",
    ...buildFfmpegInputArgs(mic),
    ...(trimSilence ? ["-af", "silenceremove=start_periods=1:start_threshold=-40dB"] : []),
    "-ar",
    "16000",
    "-ac",
    "1",
    "-c:a",
    "pcm_s16le",
    "-y",
    wavFile,
  ];
}

// Raw 16 kHz mono PCM on stdout, for streaming transcription.
export function buildStreamCommand(useFfmpeg, mic, soxInputArgs) {
  if (!useFfmpeg) {
    return {
      command: "sox",
      args: ["-q", ...soxInputArgs, "-r", "16000", "-c", "1", "-b", "16", "-e", "signed"].concat([
        "-t",
        "raw",
        "-",
      ]),
    };
  }
  return {
    command: "ffmpeg",
    args: [
      "-hide_banner",
      "-loglevel",
      "error",
      ...buildFfmpegInputArgs(mic),
      "-ar",
      "16000",
      "-ac",
      "1",
      "-flush_packets",
      "1",
      "-f",
      "s16le",
      "-",
    ],
  };
}

export function buildPlayCommand(rate, player) {
  if (player === "ffplay.exe") {
    return {
      command: player,
      args: ["-hide_banner", "-loglevel", "error", "-nostats", "-nodisp", "-autoexit"].concat([
        "-f",
        "s16le",
        "-ar",
        String(rate),
        "-ch_layout",
        "mono",
        "-i",
        "-",
      ]),
    };
  }
  if (player === "play") {
    return {
      command: "play",
      args: ["-t", "raw", "-r", String(rate), "-e", "signed", "-b", "16", "-c", "1", "-q", "-"],
    };
  }
  return {
    command: "ffmpeg",
    args: [
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "s16le",
      "-ar",
      String(rate),
      "-ac",
      "1",
      "-i",
      "-",
      // ffmpeg exits without draining PulseAudio, cutting off the end of the
      // speech. Trailing silence longer than the buffer keeps it audible.
      // Buffers well under a second stutter on WSLg, mostly while recording.
      "-af",
      "apad=pad_dur=1.3",
      "-buffer_duration",
      "1000",
      "-f",
      "pulse",
      "opencode-voice",
    ],
  };
}

export function parseDshowDevices(text) {
  const devices = [];
  let label = null;
  for (const line of text.split(/\r?\n/)) {
    const device = line.match(/\] "(.*)" \((audio|video|none)\)$/);
    if (device) {
      label = device[2] === "audio" ? device[1] : null;
      continue;
    }
    // The alternative name is unique and free of accents, unlike the label.
    const id = line.match(/Alternative name "(.*)"$/);
    if (id && label) devices.push({ name: id[1], label });
    if (id) label = null;
  }
  return devices;
}

export function parseFfmpegSources(text) {
  return text
    .split("\n")
    .map((line) => line.match(/^[* ] (\S+) \[(.*?)\]/))
    .filter((match) => match && !match[1].endsWith(".monitor"))
    .map(([, name, description]) => ({ name, label: `${description} (${name})` }));
}
