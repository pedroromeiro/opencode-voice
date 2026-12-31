// Writes dictated text into the focused prompt input.
//
// The plugin API has no composer access, so this edits the focused OpenTUI
// editor directly. Offsets come from the editor's own cursor because they are
// display-width based, not string indexes.

export function createComposerWriter(renderer) {
  let editor = null;
  let start = 0;
  let end = 0;
  let written = "";
  let detached = false;

  function begin() {
    editor = renderer?.currentFocusedEditor ?? null;
    if (!editor || editor.isDestroyed) return false;
    start = editor.cursorOffset;
    end = start;
    written = "";
    if (start > 0 && !/\s/.test(editor.getTextRange(start - 1, start))) {
      editor.insertText(" ");
      start = editor.cursorOffset;
      end = start;
    }
    return true;
  }

  // Replaces the current segment. Returns false when no input can take it.
  function update(text) {
    if (detached) return true;
    if (!written) {
      if (!text) return true;
      if (!begin()) return false;
    } else if (editor.isDestroyed || editor.getTextRange(start, end) !== written) {
      // The user edited, sent, or left this text: never overwrite it. The next
      // segment starts at the cursor.
      detached = true;
      return true;
    }
    if (text === written) return true;
    if (written) editor.setSelection(start, end);
    if (text) editor.insertText(text);
    else editor.deleteSelection();
    end = editor.cursorOffset;
    written = text;
    return true;
  }

  function commit() {
    editor = null;
    written = "";
    detached = false;
  }

  return { update, commit };
}
