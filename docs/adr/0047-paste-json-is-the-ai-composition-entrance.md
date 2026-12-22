# ADR 0047: Paste JSON is the AI composition entrance - a document entrance, judged where it lands

- Status: Accepted
- Date: 2026-12-22
- Extends: [ADR 0025](0025-demo-songs-and-what-a-load-replaces.md)
  (a load parses before it asks, and a confirmed load replaces the
  autosave at once)
- Direction it takes: [docs/future.md](../future.md) section 5

## Context

The format is the strength no comparable editor has: a strict
schema, compact notation, and errors that name the path and the
fix. What was missing is the doorway (future.md section 5). An
agent - the person's own, on the person's own machine - writes a
song as one JSON document; until now the document could only
arrive as a file, which made the loop save, pick, open, read the
refusal in a note at the foot of the window, and start over. The
page stays static and accountless: Kvadrat is the instrument and
the judge of the document, never the agent's host.

One standing rule had to be read carefully. The interface keeps
the JSON notation out of editing fields: arrange input is picked,
not typed, because a field that parses notation is an editor
inside the editor (the web-ui skill). A paste box is not that.
It does not edit the standing song, state a command, or accept a
fragment; it offers a whole document to the same judge a file
faces, exactly as Open does. It is a document entrance, not an
editing surface, and the distinction is this record's to state.

## Decision

- **File > Paste JSON...** opens one modal dialog: one text field
  for the whole document, one committing press, Open song. The
  dialog is modal because it is one short question about one
  document, the ADR 0027 shape; nothing is worked in while it
  stands.
- **The judging is the file import's, unchanged.** Pasted text is
  parsed by `parseJsonSongText` - the bytes entry point, so the
  size bound, duplicate keys, and every layer judge a paste
  exactly as they judge a file - behind the web shell's
  `openPastedJson`, which adds one refusal of its own: an empty
  paste, refused before the parser in words that say what to do.
  No second parser, no lenient mode, no repair.
- **A refusal stands in the dialog.** Every error, one per line,
  in the author's own names - the path, the layer, what was found,
  what was expected - where the text stands and can be corrected,
  not in a snackbar the text has already left (the ADR 0045
  weighting is about outcomes and failures of the standing work;
  a document that never opened has its own surface, as the
  arrange dialogs already show their refusals in place). The
  standing song and the autosave are untouched, and editing the
  text clears the refusal it answered.
- **A valid paste opens as Open opens.** Parsed before anything
  is asked, so a document that does not open never asks; then the
  demo rule (`fileLoadDecision`) decides - freely over an
  untouched demo, after the same confirmation over edited or
  stored work, the confirmation naming the pasted JSON. A declined
  confirmation closes the dialog and changes nothing, as a
  cancelled Open does. An accepted paste goes through `openSong`:
  fresh history (a load is not an undoable edit, here as with a
  file), no selection, and the autosave replaced at once by the
  commit, so a reload shows the pasted song.
- **File > Copy JSON** runs the loop the other way: the exact
  export's text on the system clipboard, for handing a song to an
  agent as text. Exact only - a refusal states what JSON cannot
  say, as Export JSON's does, and nothing is copied; the lossy way
  stays a file a person chose in the menu, never a quiet
  clipboard. A clipboard the browser refuses is stated as a
  warning, with Export JSON named as the same text by another
  route.
- **The prompt lives in the guide, not the page.** The AI
  composition guide gains a copy-ready prompt template an author
  hands their own agent - the format essentials, the schema's
  address, the minimal song, and the instruction to return one
  document and nothing else. The page carries no prompt text of
  its own: a prompt in the app would drift from the guide, and
  the guide is the one document an agent is already told to
  read. The dialog states the loop in its own description and
  nothing more.

## Consequences

The agent loop is now paste, read, correct, paste - no file
round trip - while every judgment stays the file import's, so
the page, the CLI, and a file can never disagree about a
document. The costs are stated: the confirmation is the native
one Open uses, so the dialog closes before it is asked and a
declined paste is re-pasted, not resumed; the pasted text is the
dialog's own state, never autosaved, so closing loses it - the
document's home is the agent's side or a file, as it was. Copy
JSON depends on the browser's clipboard permission, which a
denied press surfaces as a warning rather than a silent nothing.
What a paste sounds like is the author's hearing, as with any
load; validation is stated as validation, never as listening.
