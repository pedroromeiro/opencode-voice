import assert from "node:assert/strict";
import test from "node:test";

import { createComposerWriter } from "../lib/composer.js";
import { buildLiveSetup, buildLiveUrl, startLiveTranscription } from "../lib/gemini-live.js";

function fakeEditor(text = "") {
  let selection = null;
  return {
    text,
    cursorOffset: text.length,
    isDestroyed: false,
    getTextRange(start, end) {
      return this.text.slice(start, end);
    },
    setSelection(start, end) {
      selection = [start, end];
    },
    deleteSelection() {
      this.insertText("");
    },
    insertText(value) {
      const [start, end] = selection ?? [this.cursorOffset, this.cursorOffset];
      selection = null;
      this.text = this.text.slice(0, start) + value + this.text.slice(end);
      this.cursorOffset = start + value.length;
    },
  };
}

test("replaces interim text in place and appends the next segment", () => {
  const editor = fakeEditor("Oi,");
  const writer = createComposerWriter({ currentFocusedEditor: editor });
  writer.update("crie uma");
  writer.update("crie uma função");
  writer.update("Crie uma função.");
  writer.commit();
  writer.update("Rode os testes.");
  assert.equal(editor.text, "Oi, Crie uma função. Rode os testes.");
});

test("never overwrites text the user edited or sent", () => {
  const editor = fakeEditor();
  const writer = createComposerWriter({ currentFocusedEditor: editor });
  writer.update("crie uma");
  editor.text = "";
  editor.cursorOffset = 0;
  assert.equal(writer.update("crie uma função"), true);
  assert.equal(editor.text, "");
  writer.commit();
  writer.update("próximo");
  assert.equal(editor.text, "próximo");
});

test("reports when no input is focused", () => {
  assert.equal(createComposerWriter({ currentFocusedEditor: null }).update("oi"), false);
  assert.equal(createComposerWriter(undefined).update("oi"), false);
});

test("builds the Live URL and setup", () => {
  const url = buildLiveUrl("https://generativelanguage.googleapis.com/v1beta/", "a b");
  assert.match(url, /^wss:\/\/generativelanguage\.googleapis\.com\/ws\/.*\.v1beta\..*key=a%20b$/);
  const codes = (language) =>
    buildLiveSetup("m", language).setup.inputAudioTranscription.languageCodes;
  assert.deepEqual(codes("pt"), ["pt-BR"]);
  assert.deepEqual(codes("auto"), []);
});

test("queues early audio, then reports interim, final, and one end", async () => {
  const sent = [];
  const events = [];
  let socket;
  class FakeSocket {
    readyState = 1;
    constructor() {
      socket = this;
    }
    send(data) {
      sent.push(JSON.parse(data));
      if (sent.at(-1).realtimeInput?.audioStreamEnd) {
        this.emit({ serverContent: { inputTranscription: { text: "Olá." } } });
        this.onclose({ code: 1000, reason: "" });
      }
    }
    emit(message) {
      this.onmessage({ data: new TextEncoder().encode(JSON.stringify(message)).buffer });
    }
    close() {}
  }
  await new Promise((resolve) => {
    const control = startLiveTranscription({
      url: "wss://test",
      setup: { setup: {} },
      recorder: {
        command: process.execPath,
        args: [
          "-e",
          "process.stdout.write('abcd'); process.stdin.on('data', () => process.exit()); setTimeout(() => {}, 5000)",
        ],
      },
      WebSocketImpl: FakeSocket,
      onInterim: (text) => events.push(["interim", text]),
      onFinal: (text) => events.push(["final", text]),
      onEnd: (error) => {
        events.push(["end", error]);
        resolve();
      },
    });
    socket.onopen();
    setTimeout(() => {
      assert.equal(sent.length, 1);
      socket.emit({ setupComplete: {} });
      socket.emit({ serverContent: { interimInputTranscription: { text: "olá" } } });
      control.stop();
    }, 1000);
  });
  assert.equal(sent[1].realtimeInput.audio.data, Buffer.from("abcd").toString("base64"));
  assert.deepEqual(events, [
    ["interim", "olá"],
    ["final", "Olá."],
    ["end", null],
  ]);
});
