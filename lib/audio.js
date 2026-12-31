// Audio command helpers: sox where available, ffmpeg + PulseAudio otherwise.

import fs from "node:fs";
import path from "node:path";

export function commandOnPath(name) {
  const pathDirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  return pathDirs.some((dir) => fs.existsSync(path.join(dir, name)));
}

export function shouldUseFfmpeg(soxCommand) {
  return process.platform === "linux" && !commandOnPath(soxCommand) && commandOnPath("ffmpeg");
}

export function buildFfmpegRecordArgs(mic, wavFile, trimSilence) {
  return [
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "pulse",
    "-i",
    mic || "default",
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
      "-f",
      "pulse",
      "-fragment_size",
      "9600",
      "-i",
      mic || "default",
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

export function buildPlayCommand(rate, useFfmpeg) {
  if (!useFfmpeg) {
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
      // speech. A short buffer plus trailing silence keeps it audible.
      "-af",
      "apad=pad_dur=0.5",
      "-buffer_duration",
      "200",
      "-f",
      "pulse",
      "opencode-voice",
    ],
  };
}

export function parseFfmpegSources(text) {
  return text
    .split("\n")
    .map((line) => line.match(/^[* ] (\S+) \[(.*?)\]/))
    .filter((match) => match && !match[1].endsWith(".monitor"))
    .map(([, name, description]) => ({ name, label: `${description} (${name})` }));
}
