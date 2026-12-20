# Verification - web shell state

Overview and methods: [verification README](README.md).

## Editor state, autosave, and files

### W1

Undo and redo over command sequences: undoing an accepted command
returns the snapshot before it (the same value, not a rebuild),
redoing returns the one after, a new command after undo discards
the redo branch, refused commands change nothing and state the
domain error in words, history is bounded at 100 snapshots, and
loading a project resets history whole. Stated statefully over
generated sequences mixing accepted tempo and swing commands with
a refused empty title, plus examples for the branch, the bound,
and the ends. Limits: the generator states song-level commands,
not the whole command algebra - the domain's own stateful
propositions judge command validity, and history is snapshot
walking that cannot see which command made a snapshot; a sequence
longer than the bound is judged by example, not property

**Method:** Stateful property (seeded, 60 runs, 30-second
timeout) and examples

**Where:** `apps/web/tests/editor-state.test.ts`

### W2

Autosave loads what it wrote or refuses it by name: the canonical
binary round-trips exactly through the versioned base64 envelope
(ADR 0018), and unreadable text, another kind, an unsupported
version, broken base64, and a refused binary are each their own
named refusal. The opening decision carries a project in every
case, so corruption opens on the fallback beside the refusal.
Limits: the `localStorage` adapter itself is not unit tested -
quota and private-browsing throws are converted to words by
inspection, and a real browser check is owed with the UI slice;
binary exactness itself is the binary file's propositions, not
restated here

**Method:** Examples

**Where:** `apps/web/tests/autosave-files.test.ts`

### W3

Web file operations are the CLI's layers: bytes open by content
(binary magic, JSON otherwise) and a binary download reopens
identical; exact JSON export succeeds where representable and
refuses a placement moved one tick off the grid, lossy export
only on request and stating its changes; WAV bytes are RIFF at
the fixed rate, and a sounding acoustic kit nobody supplied is
refused rather than replaced. Limits: downloading, picking, and
fetching the bundled kit are browser effects checked with the UI
in a real browser, not here; the WAV render is synchronous, so a
long song blocks the calling thread; sample consistency is the
audio file's propositions

**Method:** Examples

**Where:** `apps/web/tests/autosave-files.test.ts`

## Arrange geometry and gestures

The pure geometry and gesture reading of the arrangement timeline
(`apps/web/src/arrange/geometry.ts` and `gestures.ts`), tested
without a browser. Snapping is a screen behavior over a domain that
allows any tick, so none of these propositions is a domain rule,
and none of them establishes that the drawn timeline is readable,
that a pointer feels right, or that a component wires a gesture to
the function that reads it - those are the UI slice's browser
checks.

### W4

Scale and grid: pixels to fractional ticks to pixels is the
identity within floating point tolerance at every zoom level, in
both directions; the grid of all 96 legal meters is enumerated
whole - a bar line a bar, a beat line for each beat after the
first, one song end, ticks exact and in order - and section spans
and the chord lane are read from the domain's own resolution, a
label where a chord or no chord starts, silence where it
continues, unstated kept distinct. Limits: three bars a meter in
the enumeration, not every song length; the lane examples are one
project in 4/4, because continuation itself is the domain's
proposition and only the labeling is judged here; chord labels are
sharp-spelled display names, deliberately not the JSON export's
key-aware spelling

**Method:** Property (seeded, 300 runs, 30-second timeout),
exhaustive meters, and examples

**Where:** `apps/web/tests/arrange-geometry.test.ts`

### W5

Snapping is idempotent, stands on its grid, and moves a tick at
most a half step, in every snap mode over sampled legal meters; a
half step goes to the later line, off still states a whole tick,
and nothing snaps before the song. The song end is deliberately
not a bound: a block dragged past it states that command and the
domain refuses it by name, one copy of the rules. Limits: the
half-step sentence is stated for ticks at or after zero, where
clamping cannot widen it; snapping holds the stated tick
absolutely, so an off-grid block lands on the grid when dragged,
and dropping a press that never became a drag is the component's
threshold, untested here

**Method:** Property (seeded, 500 runs, 30-second timeout) and
examples

**Where:** `apps/web/tests/arrange-geometry.test.ts`

### W6

Gestures state one domain command each, and the same musical drag
states the same tick at any zoom: a move snaps the start and takes
the row stated; a start trim keeps the placement end and the clip
window's end exactly, an end trim keeps start and offset, both
stay inside the clip material and at or above the minimum length
(one snap step, or the block's own length when it is shorter than
the grid), over generated spans on and off the grid in meters of
each denominator shape. Duplication, pointer zones (thirds when a
block is narrow), seeking, and bar reading are examples. Limits:
overlap and song-boundary refusals are the domain's propositions,
not restated - what is judged here is that the gesture does not
pre-empt them; the zoom sentence is for a drag stated in ticks and
converted to each zoom's pixels, because a real pointer states
whole-ish pixels and a coarser zoom genuinely cannot say a finer
tick; generated spans are valid placements by construction, so a
placement no project would hold is not judged

**Method:** Properties (seeded, 300 and 500 runs, 30-second
timeouts) and examples

**Where:** `apps/web/tests/arrange-gestures.test.ts`

### W7

A loop selection of bars is nonempty, bar-aligned, inside the
song, and the same either way round, over generated selections
reaching past both ends of generated song lengths; a pixel drag
over the ruler selects the bars its ends stand in. Limits:
bar-aligned loops only, which is what the ruler gesture states; a
transport holding the range is the audio file's proposition

**Method:** Property (seeded, 300 runs, 30-second timeout) and
examples

**Where:** `apps/web/tests/arrange-gestures.test.ts`

## The arrange screen in a browser

### W8

The static export, served as plain files and driven in headless
Chromium through the DevTools protocol with real pointer and key
events, opens on the example song (eight rows, sections, chord lane,
58 placements, no autosave written before the first edit), and the
paths that matter were exercised end to end: a block dragged across
rows moves by one command, undo returns it and redo reapplies it, an
end trim shortens it by the snapped bar, a drag onto a neighbor and
an arrow nudge into the drum track are refused in the domain's words
with nothing moved, a palette clip placed on an empty track,
duplicated, and deleted, mute toggled as project data, the ruler
clicked to seek and dragged to a bar loop, zoom doubling a block's
width, Control-Z undoing, exact JSON export downloading, playback
non-silent at an analyser tap (every 100 ms sample above the floor,
peak RMS about 0.16) with the counter and the directly drawn
playhead advancing, a mute edit while playing, pause and stop, and a
reload restoring the edited project from `localStorage` whole.
Limits: this was a one-off headless harness, not a committed
Playwright smoke test, so nothing in CI repeats it yet - that
obligation stays open in [obligations.md](obligations.md); headless
Chromium only, so Safari, Firefox, touch, real-hardware audibility,
dropouts, latency, and whether a drag feels right in a hand are
unchecked; the file picker, binary save, WAV download, lossy JSON
offer, and a new empty project were not driven in the browser (their
pure layers are W3); option-drag copy, start trim, snap modes other
than bar, and Escape mid-drag were not exercised there either,
though their gesture reading is W6

**Method:** Headless Chromium over the static export, DevTools
protocol pointer and key events, analyser tap, screenshot

**Where:** No committed test yet; the obligation is stated in
[obligations.md](obligations.md)
