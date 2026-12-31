[![CI](https://github.com/pedroromeiro/opencode-voice/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/pedroromeiro/opencode-voice/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

# opencode-voice

> [!NOTE]
> Based on [renjfk/opencode-voice](https://github.com/renjfk/opencode-voice),
> which is archived. Gemini transcription, live dictation, Fish Audio, and native
> Windows support exist only here, not in the npm package
> `@renjfk/opencode-voice`.

Speech-to-text and text-to-speech plugin for [OpenCode](https://opencode.ai/).

Dictate prompts and hear assistant responses spoken aloud, using cloud services,
local models, or a mix of both:

| Feature        | Cloud                                             | Local                     |
| -------------- | ------------------------------------------------- | ------------------------- |
| Speech-to-text | Gemini (live or recorded), OpenAI-compatible APIs | whisper.cpp               |
| Text-to-speech | Fish Audio                                        | Piper                     |
| Normalization  | Any OpenAI-compatible endpoint, including Gemini  | Ollama, vLLM, and similar |

With Gemini Live, the text is typed into the prompt input while you speak.
Recorded transcriptions and spoken responses go through an LLM that normalizes
the text (fixing homophones, splitting camelCase identifiers, summarizing
code-heavy responses, etc.).

Runs on macOS, Linux, WSL2, and native Windows.

## Requirements

For the recommended setup, with Gemini and Fish Audio:

| Dependency                          | Needed for                               | How to get it                                   |
| ----------------------------------- | ---------------------------------------- | ----------------------------------------------- |
| [OpenCode](https://opencode.ai/) V2 | Running the plugin (tested on 2.7.0)     | [opencode.ai/docs](https://opencode.ai/docs/)   |
| Git                                 | Downloading the plugin                   | [git-scm.com](https://git-scm.com/downloads)    |
| An audio tool: `ffmpeg` or `sox`    | Recording the microphone, playing speech | See the table below                             |
| Gemini API key                      | Transcription and text normalization     | [Google AI Studio](https://aistudio.google.com) |
| Fish Audio API key                  | Speech                                   | [Fish Audio](https://fish.audio)                |
| A microphone                        | Dictation                                |                                                 |

Install the audio tool for your system:

| System        | Command                                                                            |
| ------------- | ---------------------------------------------------------------------------------- |
| Windows       | `winget install Gyan.FFmpeg`                                                       |
| WSL2          | `sudo apt install ffmpeg` in Linux **and** `winget install Gyan.FFmpeg` in Windows |
| Debian/Ubuntu | `sudo apt install ffmpeg`                                                          |
| macOS         | `brew install sox`                                                                 |

**Not required:** Node.js, `npm install`, whisper.cpp, or Piper. Node.js is only
for [developing the plugin](#development); whisper.cpp and Piper are only for
[running models locally](#local-models).

- **WSL2:** speech plays through the Windows `ffplay.exe`, because WSLg can stop
  delivering sound while the microphone is open.
- **Linux:** `sox` is used instead of `ffmpeg` when both are installed. It then
  also needs `libsox-fmt-pulse` and `pulseaudio-utils`.

## Installation

### Quick install

**Linux, WSL2, and macOS:**

```bash
curl -fsSL https://raw.githubusercontent.com/pedroromeiro/opencode-voice/main/install.sh | bash
```

**Windows** (PowerShell):

```powershell
irm https://raw.githubusercontent.com/pedroromeiro/opencode-voice/main/install.ps1 | iex
```

The installer:

- installs ffmpeg and git if they are missing (sox instead of ffmpeg on macOS),
  asking first
- downloads the plugin to `~/.local/share/opencode-voice`, or
  `%LOCALAPPDATA%\opencode-voice` on Windows
- asks for your Gemini and Fish Audio keys and stores them outside the plugin
- adds the plugin to `cli.json`, keeping your other settings and a backup

It does not install OpenCode. On Linux and macOS it needs `python3`, which most
systems include. When it finishes, open a **new** terminal and go to
[Try it](#5-try-it). Run it again at any time to update the plugin or change a
key.

If the plugin was already configured, its options are left as they are. To set a
language or voice, add `sttLanguage` or `ttsVoice` as described in
[step 4](#4-configure-opencode).

To choose the folder or skip the questions, run the script from a clone:
`./install.sh --help`, or `.\install.ps1 -Dir PATH -Yes -SkipDeps`.

The steps below do the same by hand.

### 1. Install the dependencies

Run the command for your system from the table above, open a **new** terminal, and
check that the tools are found:

| System        | Check                                                           |
| ------------- | --------------------------------------------------------------- |
| Windows       | `ffmpeg -version` and `ffplay -version`                         |
| WSL2          | `ffmpeg -hide_banner -sources pulse` and `which ffplay.exe`     |
| Debian/Ubuntu | `ffmpeg -hide_banner -sources pulse` (should list a microphone) |
| macOS         | `sox --version`                                                 |

### 2. Download the plugin

```bash
git clone https://github.com/pedroromeiro/opencode-voice.git
```

Keep the folder where it is: OpenCode loads the plugin from there. There is
nothing to build.

### 3. Set the API keys

**Windows** (PowerShell):

```powershell
[Environment]::SetEnvironmentVariable("GEMINI_API_KEY", "your-gemini-key", "User")
[Environment]::SetEnvironmentVariable("FISHAUDIO_API_KEY", "your-fish-audio-key", "User")
```

**Linux, WSL2, and macOS:** create `~/.config/opencode/voice.env`:

```bash
export GEMINI_API_KEY="your-gemini-key"
export FISHAUDIO_API_KEY="your-fish-audio-key"
```

Then make it private and load it in new terminals (use `~/.zshrc` for zsh, the
macOS default):

```bash
chmod 600 ~/.config/opencode/voice.env
echo '. ~/.config/opencode/voice.env' >> ~/.bashrc
```

Never put the keys in `cli.json` or in this repository.

### 4. Configure OpenCode

Create or edit `cli.json`:

- **Windows:** `%USERPROFILE%\.config\opencode\cli.json`
- **Linux, WSL2, and macOS:** `~/.config/opencode/cli.json`

It must be `cli.json`; `opencode.json` cannot load this plugin. If the file
already exists, merge these settings into it:

```json
{
  "$schema": "https://opencode.ai/v2/cli.json",
  "keybinds": {
    "session.rename": "none"
  },
  "plugins": [
    {
      "package": "/path/to/opencode-voice",
      "options": {
        "endpoint": "https://generativelanguage.googleapis.com/v1beta/openai",
        "model": "gemini-3.5-flash-lite",
        "apiKeyEnv": "GEMINI_API_KEY",
        "sttEndpoint": "https://generativelanguage.googleapis.com/v1beta",
        "sttModel": "gemini-3.5-flash-lite",
        "sttApiKeyEnv": "GEMINI_API_KEY",
        "sttLiveModel": "gemini-transcribe-live-1",
        "sttLanguage": "pt",
        "ttsEndpoint": "https://api.fish.audio/v1",
        "ttsModel": "s2-pro",
        "ttsVoice": "your-fish-audio-voice-id",
        "ttsApiKeyEnv": "FISHAUDIO_API_KEY"
      }
    }
  ]
}
```

Change these values:

- `package` - full path of the folder from step 2. On Windows, use forward
  slashes: `"C:/path/to/opencode-voice"`
- `sttLanguage` - the language you speak, or remove the line to auto-detect
- `ttsVoice` - a Fish Audio voice ID, or remove the line for the default voice

Leave the `*ApiKeyEnv` values as they are: they are the **names** of the
variables from step 3, not the keys.

The `keybinds` entry frees `ctrl+r`, which OpenCode uses to rename sessions by
default. Renaming is still available via `/rename`.

### 5. Try it

Open a **new** terminal, so the keys are loaded, and start `opencode`:

1. Press `ctrl+r` and speak. The text appears in the prompt input.
2. Press `ctrl+r` again to stop, then Enter to send.
3. Press `ctrl+x` then `s` to hear the last response, or `ctrl+x` then `v` to
   have every response read aloud.

If something fails, see [Troubleshooting](#troubleshooting). On Windows, if
nothing is recorded, enable **Settings → Privacy & security → Microphone → Let
desktop apps access your microphone**. Choose another microphone with `/stt-mic`.

### Updating

Run the installer again, or:

```bash
cd /path/to/opencode-voice
git pull
```

Then restart OpenCode.

## Local models

Optional. Use whisper.cpp instead of Gemini, Piper instead of Fish Audio, or both.
These need the tools below, and a normalization `endpoint` and `model`:

```json
{
  "$schema": "https://opencode.ai/v2/cli.json",
  "keybinds": {
    "session.rename": "none"
  },
  "plugins": [
    {
      "package": "/path/to/opencode-voice",
      "options": {
        "endpoint": "https://api.anthropic.com/v1",
        "model": "claude-haiku-4-5",
        "apiKeyEnv": "ANTHROPIC_API_KEY"
      }
    }
  ]
}
```

### Local speech-to-text

Skip this section when using Gemini or another STT API, apart from the
microphone and WSL2 notes.

The plugin uses [whisper.cpp](https://github.com/ggml-org/whisper.cpp) via a
`whisper-cli` binary and `sox` for microphone capture. Follow the subsection
for your OS to install the binary and verify your microphone, then run the
shared **Download model & smoke test** step at the end.

#### macOS

Install the `whisper-cpp` bottle (ships a `whisper-cli` with Metal enabled on
Apple Silicon) and `sox`:

```bash
brew install whisper-cpp sox
```

Verify your microphone by recording a 3-second clip and playing it back. The
first `sox -d` invocation triggers a macOS microphone permission prompt —
grant it in **System Settings → Privacy & Security → Microphone**, then rerun.
Remove the temp file once you've heard yourself clearly:

```bash
sox -d /tmp/mic-check.wav trim 0 3   # speak for 3 seconds
play /tmp/mic-check.wav              # you should hear yourself
rm /tmp/mic-check.wav                # delete after verification
```

#### Linux (including WSL2)

Install `sox` with its PulseAudio driver (a separate package on Debian/Ubuntu),
the PulseAudio tools so the plugin can enumerate input devices via `pactl`,
and the build tools for whisper.cpp:

```bash
sudo apt install sox libsox-fmt-pulse pulseaudio-utils build-essential cmake
```

On WSL2, make sure [WSLg](https://learn.microsoft.com/windows/wsl/tutorials/gui-apps)
is running — it bridges the Windows microphone into WSL as a PulseAudio source
(typically named `RDPSource`), which you can then pick with `/stt-mic`.

**WSL2 audio troubleshooting.** There is no `/dev/snd` in WSL2 — that is
normal. Audio goes through WSLg's PulseAudio server at `/mnt/wslg/PulseServer`,
so ALSA-only tools like `arecord -l` will never list a device. If `/stt-mic`
finds no devices or `pactl info` fails with `Connection refused`, WSLg's
PulseAudio is stuck; fix it from Windows PowerShell:

```powershell
wsl --shutdown   # then reopen Ubuntu (closes all WSL sessions)
```

If the source list is still empty after a restart, check Windows
**Settings → Privacy & security → Microphone** and enable both "Microphone
access" and "Let desktop apps access your microphone" (WSLg captures audio via
a desktop RDP client), then run `wsl --update` for the latest WSLg.

Verify your microphone by recording a 3-second clip and playing it back.
Remove the temp file once you've heard yourself clearly; skip building
whisper.cpp until this works, otherwise `/stt-mic` will have nothing to select:

```bash
sox -d /tmp/mic-check.wav trim 0 3   # speak for 3 seconds
play /tmp/mic-check.wav              # you should hear yourself
rm /tmp/mic-check.wav                # delete after verification
```

`whisper-cli` is not packaged for Linux, so build whisper.cpp from source.
Pick **one** of the two builds below.

**CPU build** — works on any machine, adequate for `tiny`/`base`/`small`
models:

```bash
git clone https://github.com/ggml-org/whisper.cpp ~/opt/whisper.cpp
cmake -B ~/opt/whisper.cpp/build -S ~/opt/whisper.cpp \
  -DCMAKE_BUILD_TYPE=Release -DWHISPER_BUILD_TESTS=OFF
cmake --build ~/opt/whisper.cpp/build -j --target whisper-cli
sudo ln -sf ~/opt/whisper.cpp/build/bin/whisper-cli /usr/local/bin/whisper-cli
```

**CUDA build** — NVIDIA GPU, ~100× faster encode for `medium`/`large` models.
Check your GPU with `nvidia-smi` and your toolkit with `nvcc --version`, then
pick the arch code from the table:

| GPU family    | Arch      | `CMAKE_CUDA_ARCHITECTURES` | Min. CUDA |
| ------------- | --------- | -------------------------- | --------- |
| RTX 20 / T4   | Turing    | `75`                       | 10.0      |
| RTX 30 / A100 | Ampere    | `86`                       | 11.0      |
| RTX 40 / L40  | Ada       | `89`                       | 11.8      |
| H100          | Hopper    | `90`                       | 12.0      |
| RTX 50 / B100 | Blackwell | `120`                      | 13.0      |

```bash
git clone https://github.com/ggml-org/whisper.cpp ~/opt/whisper.cpp
cmake -B ~/opt/whisper.cpp/build -S ~/opt/whisper.cpp \
  -DCMAKE_BUILD_TYPE=Release \
  -DGGML_CUDA=ON \
  -DCMAKE_CUDA_ARCHITECTURES=89 \
  -DWHISPER_BUILD_TESTS=OFF
cmake --build ~/opt/whisper.cpp/build -j --target whisper-cli
sudo ln -sf ~/opt/whisper.cpp/build/bin/whisper-cli /usr/local/bin/whisper-cli
```

If you have multiple CUDA toolkits installed (e.g. Blackwell requires CUDA 13
while the default `nvcc` is 12), also pass `-DCMAKE_CUDA_COMPILER=/usr/local/cuda-13.3/bin/nvcc`
to point at the matching `nvcc`. CUDA runtime libraries are resolved via
ldconfig; no `LD_LIBRARY_PATH` is needed.

At runtime the plugin records through sox's `pulseaudio` driver when `pactl`
is available, and falls back to sox's default device otherwise.

#### Download model & smoke test

Download a whisper model to `~/.local/share/whisper-cpp/` (same path on both
OSes):

```bash
mkdir -p ~/.local/share/whisper-cpp
curl -L -o ~/.local/share/whisper-cpp/ggml-large-v3-turbo-q5_0.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin
```

Smoke-test the install by transcribing a short recording:

```bash
sox -d /tmp/smoke.wav trim 0 4   # say something for 4 seconds
whisper-cli -m ~/.local/share/whisper-cpp/ggml-large-v3-turbo-q5_0.bin \
  -f /tmp/smoke.wav -l auto -nt
rm /tmp/smoke.wav
```

Check the first `system_info:` line in the output to confirm the expected
backend is active:

| Install                        | Expect                  |
| ------------------------------ | ----------------------- |
| macOS Homebrew (Apple Silicon) | `METAL = 1`             |
| Linux CUDA build               | `CUDA : ARCHS = <n>`    |
| CPU-only                       | `METAL = 0` / no `CUDA` |

Reference `encode time` on a 4-second clip: CPU `medium` ≈ 15–30 s; CUDA
`medium` ≈ 100–200 ms; CUDA `large-v3-turbo` ≈ 100–300 ms. Apple Silicon
Metal timings are hardware-dependent but typically sub-second. If your GPU
build shows CPU-level timings, the GPU backend failed to load — on Linux,
re-check `nvidia-smi` and rebuild with the arch code from the table above.

### Local text-to-speech

Skip this section when using Fish Audio.

Install [Piper](https://github.com/rhasspy/piper):

```bash
uv tool install piper-tts
```

Or with pip:

```bash
pip install piper-tts
```

The plugin looks for `piper` on your `PATH` (`~/.local/bin` is typically on `PATH`).

Download a voice model to `~/.local/share/piper-voices/`:

```bash
mkdir -p ~/.local/share/piper-voices
curl -L -o ~/.local/share/piper-voices/en_US-ryan-high.onnx \
  https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ryan/high/en_US-ryan-high.onnx
curl -L -o ~/.local/share/piper-voices/en_US-ryan-high.onnx.json \
  https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ryan/high/en_US-ryan-high.onnx.json
```

## Configuration

### LLM endpoint

An OpenAI-compatible LLM endpoint is required for text normalization. For
speech-to-text it cleans up whisper output (punctuation, filler words, software
engineering homophones). For text-to-speech it converts markdown into natural
spoken text.

Configure your endpoint via plugin options. Any OpenAI-compatible
endpoint works (Anthropic, OpenAI, Ollama, vLLM, LM Studio, etc.). The `apiKeyEnv`
option is optional - omit it for unauthenticated endpoints like Ollama.

```json
{
  "plugins": [
    {
      "package": "/path/to/opencode-voice",
      "options": {
        "endpoint": "https://api.anthropic.com/v1",
        "model": "claude-haiku-4-5",
        "apiKeyEnv": "ANTHROPIC_API_KEY"
      }
    }
  ]
}
```

For unauthenticated local endpoints (e.g. Ollama):

```json
{
  "plugins": [
    {
      "package": "/path/to/opencode-voice",
      "options": {
        "endpoint": "http://localhost:11434/v1",
        "model": "llama3.2"
      }
    }
  ]
}
```

- `endpoint` _(required)_ - OpenAI-compatible base URL
- `model` _(required)_ - model name sent to `/chat/completions`
- `apiKeyEnv` _(optional)_ - environment variable containing the API key
- `maxTokens` _(optional)_ - maximum completion tokens for normalization calls
- `reasoningEffort` _(optional)_ - reasoning level for models that support it
- `chatTemplateKwargs` _(optional)_ - extra keyword arguments passed to the model's chat template (e.g. `{"enable_thinking": false}` for Qwen models to disable chain-of-thought)
- `retries` _(optional)_ - number of retry attempts for transient LLM failures
- `tmpDir` _(optional)_ - directory used for the temporary STT recording file (default `/tmp`, or the user temp folder on Windows)
- `sttLanguage` _(optional)_ - spoken language, used by local `whisper-cli` and Gemini (default `auto`; e.g. `en`, `pt`, `zh`). Can be changed at runtime via `/stt-language`
- `trimSilence` _(optional)_ - whether to remove leading silence from recordings (default `true`; not used by live transcription). Set to `false` if your recordings are missing the first word or syllable

### Logging

V2 removed the app-log sink V1 used, so diagnostics stay in the process unless
debugging is enabled: set `OPENCODE_VOICE_DEBUG=1` and the plugin appends to
`~/.local/state/opencode-voice/debug.log`. Routine plugin diagnostics use
`debug`; recoverable issues use `warn`; failed child processes, API calls, or
unexpected exceptions use `error`.

### STT API transcription (optional)

Instead of local `whisper-cli`, you can use an OpenAI-compatible speech-to-text
API (e.g. serving a Whisper model). This is useful when you want to run the
plugin on a machine without whisper-cpp installed.

```json
{
  "plugins": [
    {
      "package": "/path/to/opencode-voice",
      "options": {
        "sttEndpoint": "http://127.0.0.1:8000/v1",
        "sttModel": "whisper-large-v3-turbo",
        "sttApiKeyEnv": "MY_STT_API_KEY"
      }
    }
  ]
}
```

- `sttEndpoint` _(optional)_ - OpenAI-compatible base URL with `/audio/transcriptions` support
- `sttModel` _(optional)_ - whisper model name to pass to the API (default: `whisper-large-v3-turbo`). Can be changed at runtime via `/stt-model`, which fetches available whisper models from the endpoint's `/models` listing
- `sttApiKeyEnv` _(optional)_ - environment variable containing the API key

OpenRouter note: when `sttEndpoint` points at `https://openrouter.ai/api/v1`, the plugin automatically uses OpenRouter's JSON/base64 transcription request format instead of multipart upload.

### Gemini transcription (optional)

Point `sttEndpoint` at `https://generativelanguage.googleapis.com/v1beta`. There
are two modes:

| Mode     | Enabled by           | Behavior                                                                          |
| -------- | -------------------- | --------------------------------------------------------------------------------- |
| Live     | `sttLiveModel` set   | Types into the prompt while you speak; not normalized, so filler words may remain |
| Recorded | `sttLiveModel` unset | Transcribes with `sttModel` after you stop, then normalizes with the LLM          |

- `sttLiveModel` _(optional)_ - Gemini Live transcription model, e.g. `gemini-transcribe-live-1`
- `sttModel` _(optional)_ - model for recorded mode (default `gemini-3.5-flash-lite` on Gemini endpoints)
- `sttApiKeyEnv` - environment variable containing the API key

Live sessions last up to 10 minutes. If you edit the sentence being dictated, the
plugin stops updating it so your edit is kept; the next sentence starts at the
cursor.

### Fish Audio speech (optional)

Setting `ttsEndpoint` replaces Piper with [Fish Audio](https://fish.audio).
Speech is streamed, so playback starts before the whole response is synthesized.

- `ttsEndpoint` _(optional)_ - Fish Audio base URL, `https://api.fish.audio/v1`; Piper is used when unset
- `ttsApiKeyEnv` - environment variable containing the API key
- `ttsModel` _(optional)_ - Fish Audio model (default `s2-pro`)
- `ttsVoice` _(optional)_ - voice ID, the last part of a `fish.audio/m/<id>` URL (default voice when unset)

### Custom prompts

The LLM system prompts used for normalization can be fully replaced by pointing
to your own prompt files. This lets you fine-tune how transcriptions are cleaned
up or how responses are spoken.

```json
{
  "plugins": [
    {
      "package": "/path/to/opencode-voice",
      "options": {
        "sttPrompt": "~/.config/opencode/stt-prompt.md",
        "ttsAutoPrompt": "~/.config/opencode/tts-auto-prompt.md",
        "ttsManualPrompt": "~/.config/opencode/tts-manual-prompt.md"
      }
    }
  ]
}
```

- `sttPrompt` _(optional)_ - system prompt for cleaning up whisper transcriptions
- `ttsAutoPrompt` _(optional)_ - system prompt for auto-speaking assistant responses
- `ttsManualPrompt` _(optional)_ - system prompt for manually reading responses aloud

If a path is not set, the built-in default prompt is used.

## Commands

### Speech-to-text

| Command         | Keybind    | Description                           |
| --------------- | ---------- | ------------------------------------- |
| `/stt-record`   | `ctrl+r`   | Start/stop dictation                  |
| `/stt-submit`   | `leader+r` | Stop dictation and submit the prompt  |
| `/stt-stop`     |            | Cancel; live text already typed stays |
| `/stt-model`    |            | Select model (shows it in live mode)  |
| `/stt-language` |            | Select transcription language         |
| `/stt-mic`      |            | Select microphone                     |

`/stt-mic` lists CoreAudio input devices on macOS, DirectShow devices on Windows, and PulseAudio sources on
Linux (via `pactl` or `ffmpeg`, monitor sources excluded). On systems without a supported
device listing, "System default" uses sox's default device (`sox -d`).

`/stt-language` offers a curated list of common languages (plus auto-detect)
and affects local `whisper-cli` and Gemini, not other STT APIs. Languages
outside the list can be set via the `sttLanguage` plugin option.

### Text-to-speech

The `leader` key in OpenCode is `ctrl+x`. So `leader+s` means press `ctrl+x`
then `s`.

| Command      | Keybind    | Description              |
| ------------ | ---------- | ------------------------ |
| `/tts-speak` | `leader+s` | Read last response aloud |
| `/tts-mode`  | `leader+v` | Toggle auto TTS on/off   |
| `/tts-stop`  | `escape`   | Stop playback            |
| `/tts-voice` |            | Select Piper voice       |

With Fish Audio, `/tts-voice` shows the current voice; change it with the
`ttsVoice` option.

## How it works

### Live STT pipeline (Gemini Live)

1. The microphone is streamed to Gemini over a WebSocket
2. Interim text is typed into the focused prompt input and corrected in place as
   you speak; text already in the input is kept
3. When you pause or stop, Gemini's final text replaces the interim text
4. `/stt-submit` then submits the prompt with the selected agent and model

OpenCode has no official plugin API for writing to the prompt input, so this
edits the focused editor directly and may break in a future OpenCode release.

### Recorded STT pipeline

1. `sox` or `ffmpeg` records audio from your microphone (CoreAudio on macOS,
   PulseAudio on Linux, OpenAL or DirectShow through `ffmpeg` on Windows)
2. `whisper-cli` transcribes locally using a ggml model, or Gemini or an
   OpenAI-compatible API if `sttEndpoint` is configured
3. LLM normalizes the transcription: fixes punctuation, removes filler words,
   corrects software engineering homophones ("Jason" to "JSON", "bullion" to
   "boolean", etc.)
4. Cleaned text is inserted into the focused prompt input, and submitted when
   `/stt-submit` is used. With no focused input, an editable review dialog opens
   instead. If normalization fails (e.g. LLM endpoint unreachable), the raw
   transcription is used as a fallback so you never lose your input

### TTS pipeline

1. When the assistant finishes responding (or on manual trigger), the response
   text is sent to the LLM for speech normalization
2. The LLM decides how to handle it: narrate simple answers, summarize
   code-heavy responses, or briefly notify for confirmations
3. Fish Audio streams the speech, or Piper synthesizes it locally, and `sox`,
   `ffmpeg`, or on Windows and WSL2 `ffplay.exe` plays it

### Auto TTS

When enabled (`/tts-mode`), the plugin automatically speaks:

- Assistant responses when the session's turn finishes (succeeds or is interrupted)
- Permission requests
- Questions that need your answer

Responses are spoken in the language they were written in. The fixed
announcements ("Session: ...", "Ready for your input.") are in English.

## Troubleshooting

| Message                                              | Cause and fix                                                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `GEMINI_API_KEY is not set in this terminal`         | OpenCode was started without the key. Open a new terminal or `source` your env file, then restart it   |
| `Permission denied on the service.`                  | Gemini received no API key; same fix as above                                                          |
| `This model ... is no longer available to new users` | Google closed that model to new accounts; choose a newer `sttModel`                                    |
| `Fish Audio error 401`                               | `FISHAUDIO_API_KEY` is missing or invalid                                                              |
| `No speech detected`                                 | Check the microphone with `/stt-mic`; on WSL2, see [WSL2 audio troubleshooting](#linux-including-wsl2) |

## Contributing

opencode-voice is open to contributions and ideas!

### Issue conventions

**Format:** `type: brief description`

- `feat:` new features or functionality
- `fix:` bug fixes
- `enhance:` improvements to existing features
- `chore:` maintenance tasks, dependencies, cleanup
- `docs:` documentation updates
- `build:` build system, CI/CD changes

### Development

Requires Node.js 24. Run `npm install` once, then:

```bash
npm run test         # node --test
npm run check        # lint + fmt
npm run lint         # oxlint
npm run fmt          # oxfmt --check
npm run fmt:fix      # oxfmt --write
```

### Test local plugin in OpenCode

To test unpublished changes in the OpenCode TUI, point the config at the local
repo path, not the npm package name:

```json
{
  "plugins": [{ "package": "/Users/your-user/opencode-voice" }]
}
```

### Optional macOS Hammerspoon integration

If you use macOS, [Hammerspoon](https://www.hammerspoon.org/), and
[Ghostty](https://ghostty.org/), see
[`examples/hammerspoon/ghostty-fn.lua`](examples/hammerspoon/ghostty-fn.lua)
for an optional global `Fn` key setup.

Behavior:

- Press `Fn` to send `ctrl+r` and start recording.
- Hold `Fn` for at least 0.5 seconds and release to send `leader+r`, which
  stops recording, normalizes, and submits the prompt.

Notes:

- It assumes OpenCode is using the default leader key, `ctrl+x`.
- It assumes OpenCode is running in Ghostty terminal `1`.
- It is best used as a push-to-talk flow: hold `Fn` while speaking, then
  release to submit.
- Adjust `APP_NAME`, `TARGET_TERMINAL`, and `LONG_PRESS_THRESHOLD_SECONDS` to
  fit your setup.

### Release process

Manual releases via opencode; see [RELEASE_PROCESS.md](RELEASE_PROCESS.md).

## License

This project is licensed under the [MIT License](LICENSE).
