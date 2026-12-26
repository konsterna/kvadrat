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

## The piano roll

### W9

The pure piano roll layer, tested without a browser. Notes have no
identifiers in the domain, so a selection is indexes within one clip
revision: every edit returns the clip, the selection that survives
it, and the one replace-clip command the gesture means, and a stale
selection is refused by name or pruned where a reading only needs
what stands. Geometry: pitch rows over the domain's whole pitch
range, grid lines, snapping (off, bar, beat, eighth, sixteenth,
thirty-second - no triplets, stated rather than implied), hit
testing in clip order so a later note stands on top, marquee, drag
deltas that state the same tick at any zoom, and the velocity lane.
Edits: add clamped to the clip, group move and resize stopping as
one group at the clip and pitch bounds, delete, velocity,
duplicate refused whole where the copies do not fit, quantize, and
clip bars refused where notes would fall past the end. The computer
keyboard is two rows by physical code, and step input is a state
machine whose cursor advances, rests, backs, and deletes before
itself. Around the clip: a new empty clip, preset options with empty
slots stated, the loop plan (a placed clip loops its placement's
window through the one transport; an unplaced clip has no loop, as
data), the first free bar-aligned placement, the preset a track
sounds or its empty slot, a new project carrying the factory
presets in the first slots, the pitch a clip opens centered on, and
audition samples - the core's own voice, deterministic, bounded,
non-silent (ADR 0019). Limits: examples and the properties the pure
tests state, not a proof; none of it establishes that the drawn
roll is readable, a drag feels right, or a component wires a
gesture to the function that reads it

**Method:** Examples and properties, 76 tests

**Where:** `apps/web/tests/piano-roll-geometry.test.ts`,
`piano-roll-editing.test.ts`, `piano-roll-keyboard.test.ts`,
`piano-roll-clips.test.ts`, `piano-roll-ui-pure.test.ts`

### W10

The piano roll in headless Chromium over the static export, real
pointer and key events through the DevTools protocol, an analyser
tap on the destination. A chip placement double-clicked in the
example song opened its clip (12 notes, keyboard gutter, grid,
velocity lane, screenshot read); a note key auditioned non-silently
(RMS about 0.30) and wrote nothing. From an empty project: a new
note clip was added, placed on track 1, and opened in one gesture
(two undo steps, stated on the screen), the preset select stating
all 256 slots with the factory names first; a click wrote a note, a
drag moved it a beat and a semitone as one command, Control-Z
returned it, Delete removed it; step input wrote four notes with a
rest between, the cursor where the steps state it, brackets shifted
the octave, select-all and duplicate doubled the span; Loop clip
looped bars 1-2 through the transport, non-silent while notes sound
(peak RMS about 0.08) with the counter advancing; closing restored
the loop that stood before the editor (off); a reload restored the
written project from autosave. Limits: one off headless harness, not
a committed Playwright smoke test, so CI does not repeat it - that
obligation stays open; headless Chromium only, so Safari, Firefox,
touch, real-hardware audibility, latency, and feel are unchecked;
marquee selection, resize edges, the velocity lane drag, quantize,
zoom, wheel scroll, a trimmed placement's shaded window, an
unplaced clip, and the drum clip refusal were not driven in the
browser, though their pure readings are W9; the Canvas is labeled
and keyboard-operated, but notes are drawn, not listed, so a screen
reader cannot read or select a note - that gap is stated, not
closed

**Method:** Headless Chromium over the static export, DevTools
protocol pointer and key events, analyser tap, screenshot

**Where:** No committed test yet; the obligation is stated in
[obligations.md](obligations.md)

## The drum step sequencer

### W11

The pure drum layer, tested without a browser. The grid tiles every
one of the 96 legal meters exactly at sixteenths and thirty-seconds
(steps a bar times ticks a step is the domain bar, enumerated
whole), positions state bar, step in bar, and musical emphasis,
pages hold two bars and clamp, and a fractional clip tick reads as
the step it stands in or none. Accent, normal, and ghost are the
JSON velocities 127, 100, and 55; a cell reads empty, one hit with
its level or its custom number, or a stack whole, and off-grid hits
stand in the step they fall in and in the clip's list. A gesture is
read once from the cell pressed (the same level erases, anything
else paints, so a press never deletes music the brush did not
write), one drag is one replace-clip command with duplicates stated
once and no edit where nothing changed, cells past the clip end are
ignored, and a stated hit deletes as its own command. Over
generated clips, sounds, ticks, and velocities, no paint or erase
loses an off-grid hit, in order, and a painted cell holds exactly
the level stated. Around the clip: a new empty pattern, the drum
clips and the one drum track or its absence, the first free
bar-aligned placement on that track alone, the one loop plan stated
over a drum clip (window and coverage included), bars refused by
count where hits stand past the end, keyboard focus clamped to the
twelve sounds and the page, and audition channels - the core's own
hit for every sound, finite, non-silent, a ghost under an accent,
identical to the song render's hit at the default seed. Limits:
examples, one enumeration, and one property, not a proof; the
generated clips are two bars of 4/4, because the meter sentence is
the enumeration's and the gesture does not read the meter past the
clip end; none of it establishes that the grid is readable, a drag
feels right, or a component wires a gesture to the function that
reads it

**Method:** Exhaustive meters, examples, and a property (seeded,
300 runs, 30-second timeout), 26 tests

**Where:** `apps/web/tests/drums-steps.test.ts`,
`apps/web/tests/drums-clips.test.ts`

### W12

The step sequencer in headless Chromium over the static export,
real pointer and key events through the DevTools protocol, an
analyser tap on the destination, 42 assertions. A drum placement
double-clicked in the example song opened its pattern (twelve rows,
sixteen steps, the written kick, snare, and hat accent standing,
the sampled kit judged ready); a kick auditioned non-silently
through its sample (peak RMS about 0.12). An accent and a ghost
were painted, the same level pressed again erased; thirty-seconds
wrote a hit at tick 60, and back at sixteenths it stood off the
grid - marked in its step, listed by sound, tick, and velocity, not
lost. A drag painted four shaker steps and one Control-Z removed
the whole drag, redo reapplying it; arrows walked the grid focus, A
struck an accent, Delete erased, G struck a ghost. The kit switched
to electronic (a snare auditioned non-silently, the pattern
unchanged) and back to acoustic with its twelve samples ready;
swing was stated at 60 by the slider as one command; Loop pattern
looped the placed bar through the transport, non-silent (peak RMS
about 0.18) with the playing column lit; a reload restored hits,
accent, ghost, the off-grid hit, swing, and kit from autosave, the
pattern reopened from the palette. From an empty project a new
pattern was added, placed on the drum track, and opened (two undo
steps, stated), a beat written in it, and its loop played
non-silently (peak RMS about 0.20). Limits: one off headless
harness, not a committed Playwright smoke test, so CI does not
repeat it - that obligation stays open; headless Chromium only, so
Safari, Firefox, touch, real-hardware audibility, latency, and feel
are unchecked; a trimmed placement's dimmed window, an unplaced
pattern, a song with no drum track, a refused sampled kit (the
samples stood in this checkout), paging past two bars, right-drag
erase, clip bars, and deleting an off-grid hit from the list were
not driven in the browser, though their pure readings are W11; the
swing slider was stated through its input and release events, not
dragged pixel by pixel; swing's timing itself is the audio file's
proposition, not measured here

**Method:** Headless Chromium over the static export, DevTools
protocol pointer and key events, analyser tap, screenshot

**Where:** No committed test yet; the obligation is stated in
[obligations.md](obligations.md)

### W13

The pure preset layer, tested without a browser. A new project
reads as 256 slots - 64 factory with their categories, 192 empty,
the chip tracks naming slot 0 stated - and editing a factory preset
drops its catalog category to custom, because category is not song
data. Search reads slot number exactly, name, voice, and filing;
empty, occupied, custom, and category filters hold their counts.
Envelope geometry states the domain ranges, frames clamp to the
frames that stand, a pointer states a whole 4-bit level, one of the
four real duties, and pitch to ten cents, and painting stated frames
loses no unpainted frame or length over generated drags. Edits go
through the domain parsers with refusals as data (a level of 16, 129
frames, a duty between cycles, duty on noise), insert and delete
follow the loop start and keep it inside the frames over generated
edits, leaving the pulse drops duty whole, and arpeggio and vibrato
are judged by their parsers. Rename refuses a non-identifier and the
domain refuses a duplicate name; a duplicate lands whole in the
first empty slot under a fresh copy name, an empty source and a full
project refusing as data; a referenced slot clears in the domain, so
the screen's warning is a warning, not an invented refusal; a
factory slot edits in the project. Limits: examples and two
properties, not a proof; the generated envelopes are volume-shaped,
because painting and loop following do not read the kind; none of it
establishes that the surface is readable, a drag feels right, or a
component wires a gesture to the function that reads it

**Method:** Examples and properties (seeded, 300 runs each,
30-second timeouts), 23 tests

**Where:** `apps/web/tests/presets.test.ts`

### W14

The preset browser and editor in headless Chromium over the static
export, real pointer and key events through the DevTools protocol,
an analyser tap on the destination, 47 assertions. The example song
opened on 256 slots; search found `square-lead` alone and its
audition sounded non-silently through the core's voice (peak RMS
about 0.35), the preview limits stated. A real drag painted the
volume frames and one Control-Z removed the whole drag, redo
reapplying it; the numeric route set a frame, inserted one, stated
the loop, and stated pitch to one cent; a duty frame took 12.5
percent; triangle dropped the duty tab with the drop stated, pulse
and a 25 percent base duty returned; an arpeggio was added and its
step made minor, vibrato depth stated and an out-of-range rate
refused in the domain's words. Duplicate landed in slot 64 as a
copy, rename held, a duplicate name was refused, the preset was
assigned to track 1, and a reload restored preset, envelope,
arpeggio, and assignment from autosave; the song then played
non-silently with the assigned preset (peak RMS about 0.18). An
empty slot took a new preset and cleared; clearing the referenced
slot warned of silence and offered clear-anyway without clearing.
From a new project: 256 slots, 64 factory, 12 leads, 192 empty, the
factory slot editable and its audition non-silent (peak RMS about
0.37). Limits: one off headless harness, not a committed Playwright
smoke test, so CI does not repeat it - that obligation stays open;
headless Chromium only, so Safari, Firefox, touch, real-hardware
audibility, latency, and feel are unchecked; a 128-frame envelope, a
full project, Escape mid-drag, delete-frame and remove-envelope in
the browser, and audition at every pitch were not driven there,
though their pure readings are W13; that an edited preset sounds
right in a mix is listening, not measured here

**Method:** Headless Chromium over the static export, DevTools
protocol pointer and key events, analyser tap, screenshot

**Where:** No committed test yet; the obligation is stated in
[obligations.md](obligations.md)

### W15

Standing note, ADR 0030: W15 remains true of the retained pure loop
grid reading, and W16 is true of the run it describes, over a screen
whose code has since been removed (ADR 0030, addendum 2026-12-21;
git history preserves it). Loop is not in the v1 interface - four
composition modes ship, performance is v2 - so nothing below
describes a screen v1 offers, and no v1 acceptance rests on it.


The pure loop screen layer, tested without a browser (ADR 0024). The
grid reads eight tracks by scenes off a project and a stated position -
clips where assigned, no rows where no scenes, a playing clip with its
phase on every scene holding it, queued, restart-queued, stop-queued,
and armed separated, a stop queued against silence stating nothing, the
mixer the performance's with a solo silencing the rest, and a scene
playing, queued, or armed only where the whole band matches it. A press
means one engine command: launch, restart, cancel a queue, or stop a
track on an empty cell; every state is labeled in words; performance
mute and solo toggle as engine commands; a digit launches a scene the
song holds and zero stops everything. The bar between reports
interpolates on the context clock and clamps at the next boundary, so a
late report never draws the next bar or applies a queue, paused stands
still, and the counter states the last beat at the boundary rather than
one past the meter; a drawing key moves with transport, bar, a waiting
edit, and the tracks, never with the sample. Scene edits are domain
commands judged through the domain: compatible clips a track kind, a
new scene under an unused name, assign, replace, and unassign leaving
the rest of the scene whole, a kind mismatch and an empty name refused
by the domain, rename keeping the clips. Limits: stated positions and
one fixture song, not generated performances - the scheduler's own
state space is A16 to A19, and this layer only reads what it states;
none of it establishes that a component wires a press to the function
that reads it, or that the grid is readable at a glance

**Method:** Examples, 20 tests

**Where:** `apps/web/tests/loop-grid.test.ts`

### W16

The loop machine in headless Chromium over the static export, real
pointer and key events through the DevTools protocol, an analyser tap
on the destination, 44 assertions and no console or page errors. The
example song entered loop mode stopped on its own two scenes, eight
tracks by sixteen cells; the verse armed while stopped, in words, and
played non-silently (peak RMS about 0.18 at 44100 hertz, every window
non-silent) with the bar line moving. A clip queued just after a bar
entry stated Queued while the old clip played on, and landed playing
on the next bar with the bass untouched; pressing a queue again
cancelled it. The chorus launched by its digit key, queued then
playing, the arp in and the drums switched. Performance mute and solo
pressed and released with the clip playing on underneath and no undo
standing, because neither is project data. A clip assigned to the
chorus while playing stated the edit waiting for the next bar, the mode
never left, and the edited clip launched and played after the boundary
with the indicator cleared (chorus and pad peak RMS about 0.19). A scene
was added, renamed, given the drum fill, and launched, its empty tracks
stopping; stop armed the band, play started it again, stop-all stated
its stops and landed idle, and pause froze the bar for over a bar's
length before resuming. A reload restored the three scenes from
autosave, stopped - the performance is not saved - the added scene was
removed, and the arrangement played non-silently again after loop mode
(peak RMS about 0.16). From an empty project the grid stated no scenes
and no clips, offered the first scene with its eight pickers, and an
empty scene played bars without error. Limits, plainly: one off
headless harness, not a committed Playwright smoke test, so CI does not
repeat it - that obligation stays open; headless Chromium only, so
Safari, Firefox, touch, and feel are unchecked; the analyser proves the
output is not silence, not that a switch is inaudible, and dropouts
under load, message and output latency, the three-millisecond release
and five-millisecond ramp as heard, a dense clip's cost a block, 32
scenes, a refused launch in the browser, and preset editing
mid-performance were not measured or driven here. M4's acceptance is
audible and is not established by this check

**Method:** Headless Chromium over the static export, DevTools
protocol pointer and key events, analyser tap, screenshot

**Where:** No committed test yet; the obligation is stated in
[obligations.md](obligations.md)

## The demo songs

### W17

The demo catalog and the load decision, pure (ADR 0025). The
catalog holds exactly the JSON files committed in `demos/`, no
more and no fewer, and both songs parse whole through the public
JSON format with the factory catalog the page ships: Soda Pop
Heart acoustic at 148 BPM, Square Heart electronic at 138, eight
tracks, 60 bars, five scenes, note and drum clips placed, the
catalog's titles held against the parsed files so neither can
drift. A first run opens on Soda Pop Heart. The decision: an
untouched demo switches freely and the demo already standing goes
nowhere; an edit, and an undone edit with its redo branch, ask
first; guarded work asks first in words naming both songs and the
autosave; and an opening is pristine only where a first run
actually opened a demo - a restore, a refused autosave still
stored, and an empty fallback are all guarded. Limits: the songs
are judged as projects, not as music - that either sounds good is
the maintainer's audition, not a test; the acoustic binaries are
A20 in [audio.md](audio.md), and Soda Pop Heart sounding its kit is
the browser check below, not this one; and a demo file renamed in the catalog alone
is caught here, while the prepare script's own copy of the names
is caught by the build refusing the missing file

**Method:** Examples, 7 tests, the committed demo files read whole

**Where:** `apps/web/tests/demos.test.ts`

### W18

The demos in headless Chromium over the static export, real
pointer events through the DevTools protocol, an analyser tap on
the destination, 25 assertions and no console or page errors. A
fresh profile opened on Soda Pop Heart (148 BPM, acoustic, 60
bars, eight tracks, 88 placements) with no autosave written, and
played non-silently through the sampled kit (peak RMS about 0.18
at 44100 hertz), playing writing no autosave either. Loading the
demo already standing stated so with no dialog; switching to
Square Heart untouched asked nothing, replaced the autosave, and
played non-silently (peak RMS about 0.27); a reload restored the
chosen Square Heart, not the song it replaced. A mute edit made
the next switch ask, naming both songs and the autosave, and the
cancel preserved the title, the edit, and the stored autosave
text byte for byte; confirming loaded Soda Pop Heart, which
played again and stood after a reload. A restored autosave asked
before switching even though it held a demo, and a refused
autosave opened on the demo beside its refusal with the stored
text guarded, not destroyed. The build refusing a missing demo
file by name was checked by removing one. Limits, plainly: one
off headless harness, not a committed Playwright smoke test, so CI
does not repeat it - that obligation stays open; headless Chromium
only, so Safari, Firefox, and touch are unchecked; the analyser
proves the output is not silence over the opening bars, not that a
whole song plays without dropouts, that the mix is right, or that
anything was heard - M2's acceptance is a demo song listened to on
real hardware and is not established by this check

**Method:** Headless Chromium over the static export, DevTools
protocol pointer events and dialogs, analyser tap, screenshot

**Where:** No committed test yet; the obligation is stated in
[obligations.md](obligations.md)

## The committed browser smoke test

### W19

The one-off harnesses above, committed at last as one narrow run
(ADR 0026): `pnpm smoke:browser` serves the static export as plain
files on 127.0.0.1 at a chosen-by-the-system port and drives an
installed Chromium through the DevTools protocol with Node's
built-ins only - no dependency, no browser download, no test hook
in the page. In a fresh profile it states, in order: a first run
opens on Soda Pop Heart, eight tracks with the demo placed and no
autosave written; Play sounds the arrangement non-silently at an
analyser tap injected before any page script (a peak root mean
square well above the floor over a stated span of 50-millisecond
windows, so a boundary click cannot pass for a song) and the
counter moves; a real pointer edit, muting a track, stands as
project data with undo offered and the autosave written, Control-Z
as real key events takes it back, and redo reapplies it; the loop
machine arms the chorus while stopped, plays it non-silently, and
lands the verse launched while playing; a reload restores the edit
from the autosave; and no console error, uncaught exception,
browser log error, or unexpected dialog stands in the whole run,
with no allowlist. Every wait polls a stated condition to a stated
timeout, ports are zero both, the profile is temporary and removed,
and the exit codes separate a failed page (1) from a missing export
or browser (2), a failure leaving a screenshot of the page as it
stood. The pure readings under it - Chromium candidates, static
paths refusing to leave the export, content types, the announced
endpoint, protocol messages, and what counts as a page error - are
14 ordinary tests inside the coverage floor. First committed run,
headless Chrome on a Linux machine: 13 checks in about six seconds,
the arrangement at peak RMS about 0.17 and the looped chorus about
0.21, both at 44100 hertz, no errors; the failure path was also
seen whole (a timed-out condition, its words, a screenshot, exit 1)
and both setup refusals at exit 2. Limits, plainly: this repeats
the paths that matter, not W8 to W18 whole - drags, trims, the
piano roll, the drum grid, the preset editor, scene editing, the
demo picker, the file picker, downloads, and the lossy export offer
still stand as one-off checks and pure propositions, and growing
the run toward them is the shape change ADR 0026 names. Chromium
only, at whatever version is installed, so Safari, Firefox, touch,
real-hardware audibility, dropouts under load, latency, and feel
are unchecked, and M2 and M4 acceptance is still listening, not
this. `pnpm verify` does not run it, because a clone promises Node
and pnpm, not a browser; CI is to run it after the static build,
and until the workflow step below lands no document may claim CI
repeats it yet. The first CI run is also the first proof that a
hosted runner's headless Chrome sounds an audio context with no
sound card; the run's failure words state the context's state and
rate either way

**Method:** Headless Chromium over the static export, DevTools
protocol pointer and key events, injected analyser tap, stated
conditions polled to stated timeouts; examples for the pure
readings

**Where:** `scripts/browser-smoke.mts`,
`scripts/browser-smoke-helpers.mts`,
`scripts/tests/browser-smoke-helpers.test.mts`

The workflow step, exact, to stand in `.github/workflows/ci.yml`
after the static export is checked. Hosted Ubuntu runners carry
Google Chrome installed (the runner image states it under Browsers
and Drivers), so nothing is downloaded or cached; the version is
printed because the browser is the runner's, not the lockfile's,
and the stated path means a runner without Chrome fails by name
instead of testing something else:

```yaml
      - name: Browser smoke test (static export in headless Chrome)
        timeout-minutes: 5
        run: |
          google-chrome --version
          CHROMIUM_PATH="$(command -v google-chrome)" pnpm smoke:browser
```

## Song and mixer settings

### W20

The settings readings, pure, and the one domain command they needed.
A field is read into the one command its gesture means or refused in
words: tempo 40 to 240 as written, never clamped or rounded; title
judged by the domain, an empty author or comment clearing it; a
meter whose change under chord slots written to the old bar line the
domain refuses whole; a stated key and no key. Sections: a fresh
four-bar marker at the end or after a section under the first name
nobody holds, rename, and a resize whose stated chords follow the
bars in the same command - bars gained continuing the state before
them, bars lost taking their chords, an unstated section unstated.
The chord lane is the JSON notation's own parser, one bar a field:
one slot whole or one per beat, slash bass and sharps round-tripping
through the lane spelling, a flat read as the sounding chord and
shown sharp, two slots in 4/4 and garbage refused in the notation's
words naming the section, an unstated section and a bar it does not
hold refused here because no command states them. One mixer or
effect field at a time, the rest as it stood, roles and delay
divisions read from their pickers and nothing else. Clips: duplicate
whole under a fresh name, a rename refused where no identifier holds
the name, uses counted over placements and scenes, and a delete in
use refused by those uses rather than by the dangling reference
validation would report. `rename-clip` itself is domain-tested: the
clip and every placement and scene reference move in one command,
the material untouched, an unknown clip and another clip's name
refused exactly, and the stateful command generator states it too,
its completeness left to the compiler. Open joins ADR 0025's rule as
a pure decision: freely over an untouched demo, asking first over an
edit, an undone edit, or guarded work, naming the file, the song,
and the autosave. Limits: readings, not screens - that a field
commits once, a slider on release, and a refusal puts the field back
is W21; the file picker itself is not driven, so Open's confirmation
is the decision tested here and the same `window.confirm` New and the
demos already use, not a picked file end to end

**Method:** Examples, 16 settings tests and 3 file-load tests, domain
examples and the stateful command property

**Where:** `apps/web/tests/settings.test.ts`,
`apps/web/tests/demos.test.ts`, `packages/domain/tests/commands.test.ts`,
`packages/domain/tests/verification-stateful.test.ts`

### W21

The panels in headless Chromium over the static export, 31 checks on
the demo and 5 from empty, no console or page errors. Playing Soda
Pop Heart non-silently at an analyser tap, the transport tempo moved
148 to 132 by field and Enter while it played and it kept sounding; a
tempo of 300 was refused in words and the field put back. The Song
panel retitled the song, stated author, comment, and A minor, and a
meter change to 3/4 under the written song was refused naming the
clip a note would fall outside, the meter standing. A section was
added (60 to 64 bars), renamed, resized to two bars, its chords
stated whole and one bar written per beat (`Am . F G7`); `Am F` was
refused in the notation's words and the field put back, and undo and
redo walked the chord. The Mixer panel stated volume, pan, both
sends, a track name the arrangement then showed, a role, the delay
division, feedback, and the reverb level, still playing. A clip in
use refused deletion by its placement and scene, duplicated
unplaced, and renamed. Credits named the MIT code and demos,
Virtuosity Drums, VCSL, CC0, and the modifications. A reload restored
title, tempo, bars, key, clip, mixer, and effects from the autosave.
From empty: 3/4, then 6/8 with six chord slots a bar (a flat shown
sharp), and deleting the last section refused. Limits, plainly: a
one-off headless harness, not yet a path in the committed smoke run
of W19, so CI does not repeat it; fields were stated through the DOM
with real key events for Enter, not a person's typing and dragging
whole, and a slider's feel is unchecked; non-silent after a tempo
change is not inaudible, dropouts and tail cuts are listening still
owed; Chromium only, so Safari, Firefox, and touch are unchecked

**Method:** Headless Chromium over the static export, DevTools
protocol, analyser tap, screenshot

**Where:** No committed test yet; growing W19 toward these paths is
the shape change ADR 0026 names

### W22

The application shell (ADR 0027), and who owns the keyboard. The pure
guard is stated exhaustively over its two small unions: Space toggles
the transport in exactly one of the twenty-four focus and overlay
pairings (the page itself, nothing open), an open menu or dialog
stands every screen shortcut down whole, typing, a select, editable
content, and a menu item are never intercepted, and a button, a tab,
and a link still answer the other shortcuts, so undo right after a
pointer press works. In headless Chromium over the static export, a
one-off DevTools harness (21 checks, no console or page errors)
drove the real controls: the five menus in order, mode-loop a real
button carrying the tab role, every transport button visible, Space
from the page playing, Space on a focused mute button muting and not
playing with Control-Z from that button undoing it, the File menu's
items with lossy export disabled until offered, Space under an open
menu and under an open dialog not playing, Escape closing both, the
shortcuts and credits dialogs stating their content, Song and Mixer
docked with the transport reachable and no dialog standing, the
presets in a docked frame whose close returns to the arrangement, a
tooltip on hover, and the demo submenu switching Soda Pop Heart to
Square Heart. The committed smoke run of W19 passed unchanged, 13
checks, which is the claim that the shell change preserved its
contract rather than renegotiating it: the title in the header, play,
stop, undo, redo, and mode-loop always visible, the play button's
word in its text, the position by its label. Limits, plainly: the
shell harness is one-off and not committed, so CI repeats W19 only;
arrow-key travel through the menubar, typeahead, focus trapping
under Tab, and a screen reader's reading of the menus, tabs (whose
triggers name no panel element, ADR 0027), and dialogs are Radix's
behavior taken on trust and unchecked here; the piano roll and drum
frames were not driven, only the presets'; Chromium only, so Safari,
Firefox, and touch are unchecked, and no person has used the shell.

**Method:** Exhaustive unit tests over the guard's unions; headless
Chromium over the static export, DevTools protocol, real pointer and
key events; the committed smoke run unchanged

**Where:** `apps/web/tests/keyboard-guard.test.ts`;
`scripts/browser-smoke.mts` for W19; the shell harness is not
committed yet

### W23

The arrange dialogs (ADR 0027, addendum): nothing musical is typed.
The pure picker module is tested over the choices and the commands:
the twelve pitch classes sharp with the flat name beside, every
domain quality exactly once, an absolute bar read into its section,
a whole-bar slot expanded to beats without changing what sounds and
folded back where every later beat continues, one slot set whole or
a beat at a time with a slash bass, an unstated section stated
around the pick, no chord and continuation as states, a section,
bar, or beat that is not there refused in words, a stepper stopping
at its bounds, a new clip named or fresh with a taken name, an
illegal name, and bars past a clip refused, the first free gap on
the track picked and only there, a block moved and resized by bars
keeping its place inside the bar, and a section's name and bars in
one command with the chords following. Commands are applied through
the domain in the tests, so a picker reading the domain would refuse
fails there. In headless Chromium over the static export, a one-off
DevTools harness (22 checks, no page errors) drove the real controls
with pointer and key events: 240 chord-lane beats and the section
markers as buttons, the transport tempo a stepper stepping 148 to
149, the picker opened from the lane with twelve roots, nineteen
qualities, a bass grid, and no text input, F sharp m7 over C sharp
previewed and set and then labeled in the lane, Space under the
dialog not playing, a beat press opening that beat and setting
N.C. there, a section renamed and grown in one save, deleting a
used clip refused in the dialog in the domain's words, Escape
closing, a four-bar clip created unplaced under the name written, a
block dialog whose +1 bar was refused in the dialog for the overlap
it would make, the Song panel's only text inputs title, author, and
comment, and the loop machine standing after. The committed smoke
run of W19 passed unchanged, 13 checks. Limits, plainly: the dialog
harness is one-off and not committed, so CI repeats W19 only; the
harness's Control-A did not select the section name, so the rename
it proved appended to the standing name rather than replacing it
whole; insert before and after, section deletion, clearing a
section's chords, clip duplicate and rename, a placed new clip, a
drum pattern dialog, and an accepted block move were not driven in
the browser, only tested purely or not at all where the command is
the domain's own; a chord is not auditioned in the picker and no
person has used the dialogs; focus trapping under Tab and a screen
reader's reading are Radix's behavior and the buttons' names,
unchecked with a reader; the chord lane is a tab stop a beat, stated
as a cost in ADR 0027; Chromium only, so Safari, Firefox, and touch
are unchecked.

**Method:** Unit tests over the pure picker module, commands applied
through the domain; headless Chromium over the static export,
DevTools protocol, real pointer and key events, screenshots; the
committed smoke run unchanged

**Where:** `apps/web/tests/arrange-pickers.test.ts`;
`scripts/browser-smoke.mts` for W19; the dialog harness is not
committed yet

### W24

The window whole and the clip dock (ADR 0027, second addendum). The
pure dock reading is tested: every clip by name whatever order it
was added in, uses counted over placements and scenes, the earliest
placement's track as the row's color and none where nothing places
the clip, the filter by a piece of a name with case and spaces aside,
by kind so a pattern not named drums is found, and nothing for a
song with no clips. In headless Chromium over the static export, a
one-off DevTools harness drove the real controls with pointer and
key events at 1440 by 900 and 1280 by 720, measuring the document
against the window at every step: the page scrolls neither way in
the arrangement, the piano roll, the drums, the presets, the loop
machine, with the Song and Mixer panels open, or under a dialog
(document scroll height the window's exactly, both sizes). At 1440
by 900 the demo's 34 clips stand whole - five columns of 27-pixel
one-line rows, no name truncated, the dock and the timeline each
showing everything they hold, eight tracks and all; at 1280 by 720
four columns and both frames scrolling inside themselves. A click
picked a clip up for placing beside a selected block's verbs in the
dock's bar; the ellipsis opened place, edit, duplicate, rename, and
delete and Escape closed it; double-clicking the picked clip opened
the piano roll with placing put down; the filter left the seven drum
patterns; Enter opened the step sequencer; duplicate added the copy
unplaced and said so; deleting a used clip was refused in the status
line with its uses; the clip dialog stood inside a 720-pixel window;
and the timeline scrolled 163 pixels down and 600 across with the
section, chord, and bar lanes standing at its top and the track
headers at its left. No page errors. Limits, plainly: the harness is
one-off and not committed, so CI repeats W19 only, and W19 states no
layout; two window sizes in one Chromium, so Safari, Firefox, a
phone, a window shorter than 720, and browser zoom are unchecked,
and `100dvh` under a phone's moving toolbar is the platform's
promise, not a measurement here; a song of a hundred clips was not
stood in the dock, only the cap and the internal scroll it would
meet; rename from the menu was opened, not committed; the ellipsis
menu's roles say menubar, unchecked with a screen reader; and no
person has yet worked in the dock.

**Method:** Unit tests over the pure dock reading; headless Chromium
over the static export, DevTools protocol, real pointer and key
events, measured layout at two window sizes, screenshots; the
committed smoke run unchanged

**Where:** `apps/web/tests/clip-palette.test.ts`;
`scripts/browser-smoke.mts` for W19; the dock harness is not
committed yet

## The modes (five when written, four since ADR 0030)

### W25

The modes' pure readings (ADR 0029), commands applied through the
domain where a reading states one, so a screen reading the domain
would refuse fails in the test. The modes: five in hierarchy order,
only Loop routed to the loop engine, a tab value parsed and anything
else refused, breadcrumbs with and without a subject. Sounds: all
eight tracks stated, preset slots for chips and the kit for drums;
save-as a named copy in the first empty slot with the source
untouched, an empty source, a taken name, and an unparsable name
refused as data. Clips: a temporary sound defaulting a note clip to a
chip track and its own slot and a pattern to the drum track and the
project kit; a two-pass audition copy holding only the clip, unplaced
included, through the temporary preset, every track unmuted in the
copy only; a note clip on the drum track and a pattern on a chip
track refused; an empty temporary slot stated as silence. Sections:
each part with its bars, placements, and where it returns by
position, bar, and label; fresh identifiers avoiding definitions,
instances, and definition placements; a part created and duplicated
with globally fresh placement identifiers; deleting a used part
refused naming its uses, an unused one deleted; rename and resize in
one command with the chords following the bars; placement relative
to the part and drag commands translated into the part, never
dispatched as absolute edits; a two-pass part-only audition that
never rewrites the song. Song: rows carrying labels, start bars, and
exception badges; instances inserted and duplicated after the source,
exceptions copied; labels, empty text clearing; silencing a track
clearing its overrides first, so a drop is one press; per-bar
replacement and silence overrides stated, no bar refused; expanded
blocks badged by provenance, and one instance kept standing across
the reading. The domain commands under them - definition and instance
CRUD, overrides, silences, clear-all - are the domain file's
propositions, stateful sequences included. Limits, plainly: examples
over stated songs, not properties over every song; the readings are
judged, not the pixels, the drag feel, or whether a person finds the
level they meant; audition copies are stated as data here and were
not measured sounding in this slice.

**Method:** Unit tests over the pure mode, sound, audition, part, and
sequence modules, commands applied through the domain

**Where:** `apps/web/tests/modes.test.ts`,
`apps/web/tests/sections-parts-sequence.test.ts`

### W26

The five modes in a browser. The committed smoke run of W19 grew two
paths and no allowlist: after the edit, undo, and redo, the sequence
stands with its instances, the first instance selects into its
inspector with eight silence presses, Sections lists the parts, the
first part opens on its relative timeline with eight tracks, and the
run returns through Song to the loop machine as before - 15 checks,
no page error, selection only, so the autosaved mute the reload
restores is still the one edit. Beside it, a one-off DevTools harness
drove the static export in headless Chromium at 1440 by 900 with real
pointer events and screenshot every mode in an informative state:
Sounds with the eight-track strip over the slots and the envelope,
the clip library whole (34 clips, one-line rows), `lead-chorus` open
in its frame (temporary track and preset stated not saved, Play clip,
a large Close), the parts list with usage, the chorus part open (x3
in song, chords, eight tracks, the clips under it), Song with the
chorus instance selected (badges in the strip, the inspector's drop
tracks, bar exception, and the standing drums fill), and Loop as it
stood. The document measured the window exactly in every state - no
page scrolling either way - internal frames holding what overflowed
(the slot list, the sequence strip past its seventh chip, the
expanded timeline), and no page error. Two layout faults the
screenshots showed were fixed in the same change: the envelope no
longer stands so tall that vibrato is buried under it at 900 pixels,
and the sequence strip states a thin scrollbar, because chips past
the window with no visible way to them is a song that looks shorter
than it is. Limits, plainly: the screenshot harness is one-off and
not committed, so CI repeats W19's 15 checks only, and those select
rather than edit - no override, silence, part drag, clip audition,
part loop, track assignment, or save-as was committed in the browser
in this slice, only tested purely (W25) and seen standing; clip and
part playback were not measured non-silent; one window size in one
Chromium, so 1280 by 720, a phone, browser zoom, Safari, Firefox,
and touch are unchecked for the new modes; screenshots were inspected
by the agent that made them, which is not a person working in the
modes, and focus order and a screen reader's reading are the buttons'
names and Radix's behavior, unchecked with a reader.

**Method:** The committed smoke run, grown; headless Chromium over
the static export, DevTools protocol, real pointer events, measured
document against window, screenshots inspected

**Where:** `scripts/browser-smoke.mts` for the committed paths; the
screenshot harness is not committed yet

## Four modes, transport ownership, selection versus toggle

ADR 0030: v1 composes in four modes, performance is v2, the song
transport belongs to Song, and state has one visual language. W15
above remains true of the retained pure grid reading; W16 and the
loop paths inside W19 and W26 are true of the runs they describe,
over a screen whose code has since been removed (ADR 0030, addendum
2026-12-21). They do not describe the v1 interface, and a smoke run
still pressing a Loop mode is stale against this section, not
evidence for it. The loop core's own propositions, A16 to A19 in
[audio.md](audio.md), are untouched: the domain and audio code is
kept and tested, scenes reserved, acceptance not claimed.

### W27

Four modes, purely. The mode list states exactly Sounds, Clips,
Sections, and Song, in hierarchy order, with those labels; parsing
a mode value accepts those four and refuses anything else as data,
the retired `loop` and the older `arrange` included, so no stored
or typed value can reopen a mode v1 does not ship. Scenes are not
this proposition's to re-prove: their model, binary, and JSON
round-trips stand in the domain, binary, and JSON files, unchanged
by the interface losing them, and the demos keep the scenes they
carry. Limits, plainly: a pure list and parser, not pixels - that
mode selection stands at the far left, that no scene grid, scene
editor, or digit launching is reachable in the built page, and that
a clip a reserved scene uses is refused deletion naming that use,
are browser facts no unit test here establishes; the committed smoke
run owes those presses, and until it makes them this proposition is
the reading, not the screen

**Method:** Unit tests over the pure mode module, examples over the
whole finite list and refused values

**Where:** `apps/web/tests/modes.test.ts`

### W28

Transport ownership, purely. Over all four modes, the song
transport stands in Song alone and hidden in Sounds, Clips, and
Sections. A mode change stops song playback exactly when it leaves
Song for another mode - every destination stated - and keeps
playback state on Song to Song and on changes between the other
modes, where no song can be sounding to stop. Space gives the
standing mode its own sound and never an invisible song: the song
transport in Song, preset audition in Sounds, clip audition where a
clip editor stands open and nothing where none does, part audition
where a part stands open and nothing where none does. The Song
settings and Mixer panels are Song's the same way (ADR 0030
addendum): rendered by the Song screen alone behind its own Settings
button, a selection under it, no global menu or control-row route,
and an open panel closes on leaving Song for every destination,
kept only in Song itself - that closing pure and unit-tested, the
committed smoke pressing Settings, switching to Mixer, and reading
neither transport nor settings in Clips and no panel on return.
Limits,
plainly: decisions as data, not sound. That the components render
the transport only where the reading says, that leaving Song while
actually playing silences the worklet rather than merely deciding
to, that BPM and position travel with the transport, and what any
of it sounds like, are not established here; a browser run with an
analyser tap - play in Song, leave, measure silence - is owed, and
real-hardware listening stands owed beside everything else

**Method:** Unit tests over the pure mode module, the finite mode
and change space stated by example

**Where:** `apps/web/tests/modes.test.ts`

### W29

Selection versus toggle, by construction and not yet by a committed
check. The shell holds the two shapes in one place: a segmented
control for one-of-many, segments connected in an inset track with
the standing one filled and radio semantics stating exactly one
stands, and a standalone toggle button carrying an LED, lit when on,
with `aria-pressed` saying the same; a plain action takes neither,
because the components offer it no track and no LED to take.
Content is not a control family: clip rows, preset slots, instances,
blocks, and drum steps keep their own dress, and a long named list
stays a native select. Limits, plainly, and they are most of it: no
committed test renders these components, walks a segmented control
by arrow key, reads `aria-checked` or `aria-pressed` back out of a
browser, or checks that every state-holding button in every mode was
classified into the right family - a control dressed wrong would
pass everything written here. Legibility of the fill and the LED at
real sizes, in color-vision diversity, and to a screen reader is
unchecked. This proposition is owed a browser path in the committed
smoke run and a person's eyes; until then it states the construction
and claims no more

**Method:** Construction in one shell module, read against ADR 0030;
no committed rendering or browser test yet

**Where:** `apps/web/src/app/shell.tsx`; the owed check is stated in
[obligations.md](obligations.md)

## Two hierarchies, and entering a loop range

ADR 0031: SONG over SECTION over CLIP, and SONG over TRACK over SOUND.
W25's eight-track strip reading and W26's screenshot of it, and the
assignment inside W13 and W14, remain true of the code and the runs
they describe; they do not describe the interface now. The strip
reading is deleted with the strip, its test replaced by the track
sound command below - the specification changed, stated here rather
than a test quietly bent. The engine's loop propositions in
[audio.md](audio.md) are untouched: a position at or past the loop end
still never loops, because an explicit seek there is a hand asking for
what stands there.

### W30

The two readings, purely, both seen failing first. Entering a loop
range: a playhead inside the half-open range stays - at the start, in
the middle in fractional ticks, a hair before the end - and one before
it, at its end, past it, or no finite tick at all seeks to the start,
the tick carried in the standing rather than a flag beside it. A
property over starts, lengths, and fractional playheads either side:
the playhead always lands inside the range, and only a playhead
outside it is moved, judged against the half-open interval stated in
the test rather than the code's own comparison. A track's sound: a
chip track and a slot state `set-track-preset`, an empty slot included;
the drum track and the other kit state `set-drum-kit`; the sound
already standing states no command, so confirming it is never an undo
step; a preset for the drums and a kit for a chip track state none,
rather than a guess. Limits, plainly: readings as data, not gestures.
That the toggle and the ruler drag take the one route through the
entry, that the seek goes before the loop so a refusal leaves the
standing loop untouched, that a dialog commits only on its one press,
and what the jump into a range sounds like while playing, are not
established here; W31 presses what a browser can press, and the
sounding cut is real hardware's.

**Method:** Unit tests and one seeded property over the pure gesture
and sound modules, examples at every boundary of the half-open range

**Where:** `apps/web/tests/arrange-gestures.test.ts`,
`apps/web/tests/modes.test.ts`

### W31

The paths in a browser, in the committed smoke run, no allowlist and
nothing weakened: 30 checks where 22 stood. The Help menu opened by a
real pointer holds exactly one GitHub item and no anchor of that word
stands anywhere, the status strip included; Credits and its
attribution links are not open and not this check's. Stopped at bar 9
by a real ruler press - past the first four bars, the counter stating
009.1 - the loop toggle stands pressed over bars 1-4 with its column
in the timeline and the counter at 001.1, then off again. The first
track's header opens its dialog beside mute and solo, slots, search,
and an audition standing; another occupied slot stated, **Audition
C4** measured non-silent at the analyser tap (peak RMS about 0.25),
**Use this sound** closing the dialog over a header stating the new
preset. The drum header states one kit for the whole project, two kit
radios, and a kick measured non-silent (about 0.30), cancelled
unchanged. Sounds stands with its slots and no assign press, no assign
select, and no track strip. A reload restores the mute and the track
sound both. The opening window is construction and the static export's
own markup - the centered wordmark, the stepping squares, `aria-busy`,
reduced motion stilling them by the shell's rule - not a smoke check,
because the demo opens before a poll could state the wait honestly.
Limits, plainly: the loop entry is pressed stopped, where the counter
states the cue exactly; enabling it while playing, the ruler drag
route, a playhead inside left sounding, and the audible cut are the
pure reading, the one shared route, and real hardware, in that order.
One slot of 256, the occupied filing, no search typed, no empty slot
used, no kit actually switched, no refusal earned in the dialog; one
window size in one headless Chromium, so the dialog at a phone size,
browser zoom, Safari, Firefox, touch, focus order with a screen
reader, and whether a person finds the header a button at all are
unchecked. Non-silent is a measured floor, never a claim anything was
heard.

**Method:** The committed smoke run, grown; headless Chromium over the
static export, DevTools protocol, real pointer and key events, an
analyser tap, no page error

**Where:** `scripts/browser-smoke.mts`

### W32

The ADR 0031 addendum, purely and in the committed smoke run: the
pattern editor's kit temporary, and used sounds first. W12's kit
switched in the editor and restored from autosave, and W25's pattern
defaulting to the drum track and the project kit with nothing to
switch, remain true of the runs they describe; they no longer
describe the editor. The pure readings, seen failing first (four
tests): a pattern's temporary sound defaults to the project kit -
electronic stated, so the acoustic default cannot pass it by
accident - and the two-pass audition copy holds the temporary kit
either way, an electronic song previewed acoustic and an acoustic
song previewed electronic, the song itself untouched and a note
clip's copy keeping the song's kit. That copy is the loading case by
construction: the player's clip playback fetches the samples where
the copy states acoustic, and its drum audition takes the kit stated,
so a temporary acoustic kit in an electronic song is fetched, judged,
and refused by name on the same routes the project kit always was.
The grouping: used first in slot order, the empty slot the other chip
tracks still name counted used, each slot's tracks carried on its
view, 256 slots whole across both groups; under a search landing on
either side alone and under the empty filing, no empty group stated,
and no match stating no group.

The browser paths, in the committed smoke run, 36 checks where 30
stood. The first track's dialog stands **Used in this song** before
**Not used** - seven sounds in use in the demo, every one stating its
tracks, no unused slot stating any, exactly one current, in the used
group, stating its track - and the drum dialog marks acoustic, and
only acoustic, **(in use)**. A drum pattern in Clips opens at the
project kit labeled **Temporary kit, not saved**; switching to
electronic leaves the autosave text identical whole and the undo and
redo standings as they were, undo then takes back the track sound
edited before it with the temporary kit still electronic, and redo
restores the autosave text exactly - the switch was never an undo
step, judged by the stored bytes rather than a button's word. A kick
through the temporary kit is non-silent (peak RMS about 0.12), the
clip loop through it non-silent (about 0.29), the drum header in Song
still states acoustic, and a reload restores it acoustic beside the
real edits. Limits, plainly: non-silence does not identify a kit -
which kit the buffer holds is the pure copy above and the one
temporary sound both routes read, not a measurement; the temporary
acoustic kit in an electronic song, a refused sample, picking
another pattern resetting the kit, and a search typed into the dialog
are the pure readings and construction, not browser presses; one
demo, one window size, one headless Chromium, so the grouped list at
a phone size, focus order with a screen reader, Safari, Firefox, and
whether a person reads "temporary" as it is meant are unchecked.

**Method:** Unit tests over the pure audition and sound modules, seen
failing first; the committed smoke run, grown - headless Chromium
over the static export, DevTools protocol, real pointer and key
events, an analyser tap, the autosave compared whole, no page error

**Where:** `apps/web/tests/modes.test.ts`, `scripts/browser-smoke.mts`

## Basic editing operations

### W33

The basic editing operations (ADR 0032), purely and in the committed
smoke run. The pure readings, seen failing first (twenty tests, the
clipboard and drag modules absent at the red): selected notes copied by
relative offset and pasted whole at a stated tick with pitches standing
and the copies the selection, a fragment past the clip end or before it
refused by name with nothing pasted, an empty and a wrong-kind clipboard
each refused as itself; a drum bar anchored to the bar, a row and the
pattern anchored to the clip, hits replacing their own cell at the
copied velocity while hits nobody copied over stand, a bar, a row, and
the pattern cleared, a bar duplicated to the next and refused at the
last; a clip pasted as new unplaced material under a fresh identity;
blocks pasted at a tick and track as one shape, fresh identities past
the project and past the fragment itself, the part end and the eight
tracks refused whole, overlap left to the domain on the one command, a
copied clip placing the clip itself and refused by name where it was
deleted since; an instance pasted with its exceptions under a fresh
identity, its label the first fresh copy, a deleted part refused; a
part pasted unused with fresh placement identities; clipboard keys read
only under the command modifier, and the native menu kept in fields,
selects, and editable text by the same guard that owns Space. The drag
readings: a threshold before a press is a drag, insertion places from
chip centers with the dragged chip's own place no command, drop rows by
the pointer alone, cues held inside their timeline, and a ghost judged
by the domain itself - legal standing, an overlap refused - so no
screen keeps a second copy of the rules to color a preview.

The browser paths, in the committed smoke run, 47 checks where 36 stood,
every gesture real pointer and key events and nothing weakened: a
right-click on a sequence chip stands the instance's own menu with Copy
and Paste after this, Escape closes it, Copy then Paste after this takes
the demo from ten instances to eleven, and one undo takes the paste back
whole; the first chip dragged past the second reorders the sequence and
undo restores the order whole; the playhead handle dragged in the ruler
stopped stands at tick 5760 with the counter stating 004.1, the bar snap
governing it as the ruler's; in a fresh part a four-bar note clip dragged
from the dock lands placed on the first track, its block copied from its
menu and pasted on the track below exactly where that track's menu
pointed; the part ruler dragged moves the part's cue; the clip opened
from the block's menu, select all, copy, and paste by keyboard taking it
from sixteen notes to thirty-two; and a right-click on the roll itself
stands its menu, Escape closing it, no page error in the whole run.
Limits, plainly: the sounding scrub, a part or clip audition restarted
under a drag, a drum step's menu against its right-drag erase, a refusal
earned at a drop, the ghost's colors, a menu at a window edge, the
ContextMenu key, a field's native menu, and focus order with a screen
reader are the pure readings, construction, and the primitive, not
browser presses here; the menus say menubar in their roles; one demo, one
window size, one headless Chromium, so a phone size, Safari, Firefox,
touch, a drag under load, and whether a hand finds the playhead handle
grabbable are unchecked, and nothing has been heard: a scrub measured by
its tick is never a claim about its sound.

**Method:** Unit tests over the pure clipboard and drag modules, seen
failing first; the committed smoke run, grown - headless Chromium over
the static export, DevTools protocol, real pointer and key events
including right-clicks and held drags in steps, no page error

**Where:** `apps/web/tests/editing-clipboard.test.ts`,
`apps/web/tests/editing-drag.test.ts`, `scripts/browser-smoke.mts`

## The synth panel

### W34

Sounds as a synth panel (ADR 0033), purely and in the committed smoke
run. The pure readings, seen failing first (eighteen tests, the panel
module absent at the red): every slider bound proven inside the domain
parsers with one step past it refused, so a slider can state nothing
the model would refuse, and the track fill held at the edges; a pulse
drawn high for exactly its duty share of two cycles, a triangle through
its peaks, noise one fixed held-step shape inside the frame; envelope
axes at the levels, octaves of cents with zero the axis, and the four
real duty cycles and nothing between them; time ticks sparse whatever
the frame count (a seeded property over 1 to 128 frames: at most nine
ticks, every one inside the frames), frames while short and seconds
while long; values worded in their own units with signs stated; the
arpeggio surface reading whole semitones, zero in the middle, every
semitone round-tripping through its pixel height (seeded); the vibrato
curve flat through the delay and leaving phase zero, its swing the
depth's share, inside the frame over generated delay, rate, and depth
(seeded); and the audition keyboard - pitches named with middle C C4,
two octaves and the C over them, blacks at the boundaries they
straddle and none where the keyboard has none, keys past the domain's
pitch range dropped.

The browser paths, in the committed smoke run, 53 checks where 47
stood, nothing weakened: the panel whole in Sounds - 256 slots, the
scope, the volume envelope, twenty-five keys, a native range slider,
the page itself unscrolling; the arpeggio powered on by its LED toggle
at 0, 4, 7, 12 and taken back by one undo; the vibrato rate moved one
step by a real arrow key on the focused slider, committed once, and
undone whole to the values that stood; a computer-keyboard note
non-silent at the analyser tap with the last note stated, an on-screen
key pressed by real pointer sounding its own pitch; and a slot's
right-click standing its menu with Duplicate in it, Escape closing it,
no page error in the whole run. Limits, plainly: an envelope or
arpeggio drag, a slider dragged by pointer rather than key, the glide
across keys, the loop region's dress, a short window's internal
scroll, and focus order with a screen reader are the pure readings and
construction, not browser presses here; the audition is a fixed buffer
with no note-off, measured non-silent and never heard; one demo, one
window size, one headless Chromium, so Safari, Firefox, touch, a phone
size, and whether the panel feels like an instrument are unchecked.

**Method:** Unit and seeded property tests over the pure panel module,
seen failing first; the committed smoke run, grown - headless Chromium
over the static export, DevTools protocol, real pointer and key events
including a right-click, an analyser tap, no page error

**Where:** `apps/web/tests/presets-panel.test.ts`,
`scripts/browser-smoke.mts`

## Held keyboards, MIDI, and settings

### W35

The keyboards holding, a MIDI keyboard split for writing, and the
settings drawn as the keyboard (ADR 0035), purely first. The pure
readings, seen failing first (28 tests, the three modules absent at
the red): MIDI bytes parsed whole - note on and off by channel,
velocity zero a note off, control change, bend and clock stated and
passed by, empty, running-status, truncated, and corrupt bytes refused
by name, a seeded property over arbitrary bytes never throwing and
never inventing a velocity outside the domain; note values whole to
thirty-second exact at PPQ 480 dotted and triplet; the full split one
function octave, a velocity register 24 to 127, pitch over it, the
octave moving with a dragged point and points held playable in order;
a duration key starting plain, touch ignored in the split, a chord
gathered until every pitch key is released and committed once, a pitch
pressed twice standing once, rest, tie, back, and erase at the current
duration; twenty-five keys as nine functions, three velocities, and C
to C, the modifier cycling; the regular layout at touch velocity; a
chord written as one command, refused at the clip end by the editing
module's name, a tie resizing only the notes ending at the cursor and
never past the clip; settings defaulting plain, round-tripping whole,
a wrong shape or version refused and stored corruption falling to the
defaults, impossible split points held, each layout keeping its own.

The committed smoke run grew the browser path - a fake MIDI input
injected through the protocol beside the analyser tap, the page still
carrying no test hook: settings stating the device, the split worn on
the keyboard, a split point walked by arrows and kept in storage, then
real bytes in the roll, a duration key, an accent key, a chord writing
nothing partway and two notes on the last release, the cursor one
quarter later, a rest advancing without writing; the Sounds computer
key check now holds the key down, as the note is held. Limits, plainly:
that grown run has not been executed in the environment this slice was
written in - no Chromium there could start - so the browser path is
code and construction, not a run, until CI or a maintainer's machine
repeats it; and even run, a fake input establishes bytes to notes and
nothing about a real device, permission as a browser asks it, hot-plug
as hardware does it, Safari (no Web MIDI, stated on the screen), or
latency as a hand feels it. No real MIDI device, no listening, and the
settings screen has not been seen rendered.

**Method:** Unit and seeded property tests over the pure MIDI and
settings modules, seen failing first; the committed smoke run grown,
not yet executed for this slice

**Where:** `apps/web/tests/midi-message.test.ts`,
`apps/web/tests/midi-split-step.test.ts`,
`apps/web/tests/app-settings.test.ts`, `scripts/browser-smoke.mts`

## A phone window

### W36

The narrow layout (ADR 0036: a 48rem breakpoint with 30rem
refinements, CSS over the same page, playback, browsing, and
basic edits rather than desktop parity), judged where a layout
can be judged - measured in a browser, because the slice adds no
pure module and a media query has no unit test to write. The
committed smoke run of W19 grows a last pass, after every desktop
path so none of them depends on it, and no allowlist with it: the
window set through the DevTools protocol to 390 by 844 CSS pixels
at a device scale factor of two, mobile and touch emulated, and
the page reloaded there, so it opens at that size over the
autosave as a phone opens it rather than being squeezed
mid-session. Twelve checks, measurements and not screenshots. In
Song as it opens, then Sounds, Clips, and Sections each reached by
a real press on its tab, then Song returned to: the page itself
never overflows sideways (the window stating 390 exactly, and the
document's and the body's scroll widths at most a pixel of
rounding past it), and the four mode tabs stand whole inside the
window, the smallest of them at a touch target's height. Play in
Song stands whole in the window at the same height. The 44 pixels
ADR 0036 states are judged at 43, so subpixel rounding cannot
fail a target that stands, and the measured sizes are printed
either way. Layout failures are checks, not waits, so one mode
overflowing still reports the others; every wait still polls a
stated condition. Last, playback at that window: Play pressed,
the transport stating Pause, the song non-silent at the desktop
run's own analyser floor (a stated span of 50-millisecond windows,
peak well above the floor, at least half of them non-silent), and
Stop stopping it. No counter is read there, because what the
transport may put away at this width is the layout's to decide
and the sound is not. What the page states comes back as numbers
judged in the run's own process, never interpolated into evaluated
code, as everywhere in that file.

Limits, plainly, and they are most of it. The grown run was
executed in headless Chromium over the built export and passed
whole - 71 checks, the phone pass among them, every mode at 390
exactly, tabs and Play at 44 pixels, the song non-silent - which
also ran W35's grown checks in the same environment. Even run and
passing: one window, 390 upright,
under both breakpoints, so the widths between 30rem and 48rem, a
phone on its side, a small tablet, a shorter phone, browser zoom,
and a larger reader font size (which the rem breakpoints follow
by construction) are unmeasured. The modes are measured as they
land - Song, the Sounds panel, the clip library, the parts list -
so a piano roll, a drum pattern, a part, the Song and Mixer
panels, the chord picker, and every other dialog and menu open at
a phone width are not measured here, and a dialog standing past
the edge would not be caught. No page overflow is not reachable:
dense grids scrolling inside their frames is the decision, but a
frame that clipped its content with no way to it would pass these
checks whole, and nothing here scrolls a timeline to its last bar
or a slot list to slot 255. Only the tabs' and Play's heights are
judged, their widths printed; the rest of the main controls, and
the dense grid cells ADR 0036 excepts, are unmeasured, as is
whether anything is readable, pleasant, or findable - a
measurement is not a person. The presses are the protocol's
pointer events with touch emulated beside them, not a finger: no
real touch, drag, long-press (not implemented), pinch zoom (not
implemented), or canvas under a thumb. Chromium emulating a size
is not a phone, so Safari and iOS whole - `AudioWorklet` as a
phone grants it, the silent switch, sample rates, a context
interrupted by a call or a lock screen, `100dvh` under a real
moving toolbar - Android hardware, dropouts and latency on a
phone, and opening and saving through a phone's picker and
downloads are unchecked. Non-silent at an analyser tap is still
not heard, and playback on a real phone remains owed real
hardware.

**Method:** The committed smoke run grown with an emulated phone
window - DevTools protocol device metrics and touch emulation, a
reload, measured layout in every mode, the injected analyser tap;
executed headless, 71 checks passing

**Where:** `scripts/browser-smoke.mts`

### W37

One release, whole, offline; an update offered, never taken
(ADR 0037). The pure plan is tested in
`scripts/tests/service-worker-plan.test.mts`: shell and samples
separated and sorted, the worker never precaching itself, order
deciding nothing, either cache renamed by its own bytes alone and
by a rename, an export missing its document, manifest, worklet,
demos, or samples refused by name. The icons are tested in
`scripts/tests/pwa-icons.test.mts` by decoding the PNG chunks and
pixels, not by trusting the encoder: sizes, opacity, determinism,
the maskable artwork inside the safe zone, the committed SVG held
to the geometry whole. In headless Chromium over the built export,
the worker activated with 35 shell files and 12 samples; with the
server stopped and the network offline, a reload opened the
instrument whole, the worklet, both demos, and the samples
answered 200 from cache, and localStorage stood untouched. A
simulated second release installed beside the first, offered
Reload without taking the page, and on that press served the new
document, deleted the old shell cache, and kept the samples.

The addendum's defect and fix stand here too. The smoke server is a
clean-URL host now - every `.html` name redirected 308 to its
extensionless address, that address served from the file beside it,
the route pure in `scripts/browser-smoke-helpers.mts` and tested in
its tests (index to its directory, the 404 and not-found pages to
their clean names, exact file before the `.html` beside it, nothing
leaving the export) - and the committed run, before any edit, waits
until the worker controls the page, states the precached document
not redirected, and reloads under the worker into the instrument
again. Seen red first, against the worker that shipped on that same
server: the document redirected, the reload opening nothing to its
timeout, which is the failure the real deployment showed. The
recovery exception was exercised in a one-off headless harness over
a synthetic shell and the real worker bundled over it: a standing
shell kept redirected by the old install failed its reload, the
first reload after the fixed worker was deployed still showed the
failed page while the browser's update check installed it, and the
next reload opened the new release unasked, the broken cache
deleted; beside a healthy standing shell the same worker installed,
waited, and a reload still served the standing release, so the
exception takes nothing a page could have been offered.

Limits: this does not establish a real phone, an installed
window, Safari or iOS, eviction under storage pressure, audibility
offline, or an update across two real deployments; the second
release was simulated by renaming its cache and changing its
document, not built, and the recovery's broken and healthy shells
were synthetic, on a local clean-URL server rather than the host
that taught the defect. The offline, update, and recovery passes
were one-off harnesses; the clean-URL reload is the committed smoke
run's.

**Method:** Pure plan, icon, and clean-URL route tests; the committed
smoke run on a clean-URL server, red against the shipped worker and
green after; one-off headless Chromium passes over the built export,
offline and across a simulated update, and over a synthetic shell
for the broken-shell recovery and the healthy shell still waiting

**Where:** `scripts/tests/service-worker-plan.test.mts`,
`scripts/tests/pwa-icons.test.mts`, `scripts/emit-service-worker.mts`,
`scripts/browser-smoke-helpers.mts`, `scripts/browser-smoke.mts`,
`apps/web/src/pwa/service-worker.ts`

## The playhead followed

### W38

The view turns the page, a hand wins, and the drums are left alone
(ADR 0038). The reading is pure and tested whole in
`apps/web/tests/playhead-follow.test.ts`: a playhead comfortably
visible moves nothing; at the trigger - 64 pixels from the edge, or
15% of the music area where that is less, a phone's few hundred
pixels stated as their own example, header and all - the page flips
to the 12% lead-in; a loop wrap and a seek back to the left of the
music area are followed the same way, outside being outside; the
end of the song clamps and never oscillates, the playhead crossing
the trigger with no page left being no move; content that fits, a
header swallowing the viewport, and a non-finite measurement in any
field move nothing. Two properties, seeded, 500 runs each, over a
window a real scroller could stand in (a viewport of 240 to 1600
pixels, a sticky header of at most 200, content from exactly
fitting to 5000 pixels past it, the scroll and the playhead
anywhere a browser and a song would leave them; a swallowed
viewport, a scroll past the end, and a playhead outside the
content it cannot produce, and those stand as examples): every move
lands in range with the playhead in the music area of the page it
asked for, and the same standing asked again asks for nothing, so
no chase and no oscillation at either end; and a playhead in the
first four fifths of the music area never moves the view at all.
The switch is in the settings tests: on by default, text stored
before the field stood there read as following, on and off read as
stated, and a boolean, a third word, or a null refused by name -
version 1 whole, as ADR 0038 states it.

The wiring is in the committed smoke run, where it can be stated as
conditions rather than durations. At a first run, Follow stands on,
a toggle in Song. At the phone window of W36, where the timeline
holds a few bars: a cue walked eight bars in by the focused
handle's arrows, each seek waited for in the tick the handle
states, the view put back at the start while stopped, then Play,
and the scroller waited for well past the start - the page turned
to the sounding playhead, however the browser eased it there. Stop
returns to the cue, so the same standing states the refusal:
Follow off, the view at the start, Play, the tick waited for well
past the cue, and the scroller still where it was put. Last, the
switch off over a reload and on again by its toggle, because it is
the application's and kept in the browser. The grown run was
executed over the built export in headless Chromium in the change
that wrote these checks: 77 checks, all passing, the timeline
turning to a sounding playhead at the phone window and standing
still with Follow off among them. One thing that run taught: the
press that starts a run can nudge the scroller a few pixels -
focus or anchoring, not following - so the refusal puts the view
back once the run stands and judges the run, not the press.

Limits, plainly. The pure tests establish the reading, not a
surface: that Song, a part, and the roll state their pixels
consistently with it - sticky headers inside the scrollers, the
roll in clip pixels with the gutter beside the viewport and no
header in the reading - is construction and, for Song at one phone
window, the smoke checks above; a part's timeline and the roll's
instant flip have no browser check, and a header measured a pixel
off would flip a pixel early rather than fail anything. A hand
scrolling mid-run suspending the follow, its own smooth travel
known by its corridor, a hand grabbing the view mid-travel, a
gesture holding a page, a vertical scroll suspending nothing, a
zoom's clamp read as the hand, and the next run following again
are untested in a browser: the hook is a shell over scroll events
and a clock, and a scripted scroll is the very thing it judges, so
a headless imitation would state the imitation. Reduced motion is
asked at the flip and not emulated here. Nothing establishes the
feel - whether 64 pixels, 15%, and a 12% lead-in are right, whether
a smooth scroll in Safari lands where it was sent, whether the
roll's instant flip is pleasant, a finger scrolling against a flip,
touch, a real phone, iOS, a trackpad brushed sideways, or a long
song watched whole at a close zoom. The drums not following is an
absence no check states; the sequencer's page is unchanged code,
which is the whole of that evidence.

**Method:** Pure page-reading tests and seeded properties; settings
tests for the switch and its absence; condition-based checks in the
committed smoke run at the emulated phone window, executed as
stated above

**Where:** `apps/web/tests/playhead-follow.test.ts`,
`apps/web/tests/app-settings.test.ts`, `scripts/browser-smoke.mts`

## Size and hand

### W39

The two axes apart (ADR 0039), and the operations each hand does
best. The contract is a test over the stylesheets themselves:
every width from the shared list in rem, no finger token - the
44-pixel target, a touch action, a safe-area inset, a pointer or
hover reading - inside any width block, the hand read only through
the shared input queries with coarse blocks across the surfaces,
and no hover rule outside its query. A token reading, plainly: it
proves no rule conflates the axes and nothing about how a window
looks. The gesture judgments are pure and tested whole: a long
press standing only after the hold and only still, travel judged
first however long the hold; a pinch crossing a doubling level at
half of one, in both directions, stating nothing with no span; the
scroll that keeps the music under an anchor under it, a fixed
header not zooming and the start a wall; a modified wheel gathered
into whole levels with its rest kept.

The wiring is in the committed smoke run, size and hand emulated
separately through the protocol - device metrics for the window,
emulated media for the pointer and hover - because that separation
is the claim. The phone pass of W36 now states its coarse hand
beside its 390 pixels rather than letting a width imply one. Then a
tablet upright at 820 by 1180 under a coarse hand with no hover: no
page overflow, tabs and Play at 44 pixels, the track header the
wide 220 rather than the small 160, and Sounds with its slots
beside the panel, each slot 44 - the medium layout, not the phone's
stack, at a finger's density. A pinch scripted as the two touches
it is widens the Song timeline a level, judged by the scroller's
own width, and the run then waits for the zoom's anchor scroll to
be delivered and two frames past it before touching anything
else: the scroll is stated in an animation frame and its event
arrives in no order against the render, and a scripted pinch
standing in no time at all earns neither, where a real one earns
both while the fingers stand. A slow hosted runner proved the
race, delivering that scroll inside the long press after it, a
scroll cancelling a hold as it should and the menu never standing;
the wait is the gesture finishing, not a sleep tuned until a
runner passes. A long press scripted as a still touch then opens
the block's own menu, and Escape closes it. A tablet on its side at 1180 by 820
and a large window at 1400 by 900, both coarse, keep the targets;
a small window at 390 under a fine pointer with hover stacks at
the 160-pixel header with compact 40-pixel tabs, no finger density
and no overflow. The grown run was executed over the built export
in headless Chromium in the change that wrote these checks: 84
checks, all passing, the tablet tabs, Play, and slot at 44 pixels,
the pinch taking the timeline's scroll width from 5980 to 11740,
the small mouse window's tabs at 40.

Limits, plainly. Emulated media is the browser stating a query, not
hardware stating a hand, and scripted pointer events establish the
wiring - the timer, the cancellation, the levels - not a finger:
real touch timing and jitter, a platform's own long-press callout
and context menu, pinch as Safari grants pointer events, momentum
scrolling, a pen, a trackpad on a tablet and which hand its browser
calls primary, a touch laptop, and a reader's larger font are
unchecked. Only the Song timeline's pinch and one block's long
press stand in a browser; a part's timeline and the roll share the
shell and the pure readings by construction, and a note discarded
under a menu, a second finger discarding a preview, a modified
wheel have no browser check, and the anchor scroll is heard and
its pixels printed, never judged to the pixel. The modes are measured as they land, as in W36, so a dialog
crowded by coarse density in a medium window would not be caught.
No real phone, tablet, or Safari has verified any of it, and
playback on real hardware remains owed as ADR 0036 left it.

**Method:** A stylesheet contract test and pure gesture tests, seen
failing first; the committed smoke run grown with size and hand
emulated separately - tablet upright and on its side, large touch,
small pointer, a scripted pinch and long press - executed as stated
above

**Where:** `apps/web/tests/window-axes.test.ts`,
`apps/web/tests/touch-gestures.test.ts`, `scripts/browser-smoke.mts`

### W40

Compact chrome (ADR 0040): the music keeps the window. The judgments
are pure and tested whole, seen failing first: a toolbar selection
and an inspector compact by size alone, zoom buttons by the hand
alone at every size, tempo a dialog where space or a finger asks and
a stepper only wide under a fine pointer, a selection cycling both
ways and wrapping with a lone or unknown value standing, and a tempo
draft held whole inside 40 to 240 with no number leaving it standing.

The wiring is in the committed smoke run, after the axes of W39. A
small window under a mouse keeps its zoom buttons and compacts snap.
A phone at 390 by 844, coarse: the header measured at most a quarter
of the window with the timeline the rest (159 of 844, the timeline
571, in the run that wrote these checks; 352 and about 300 stood
before, measured on the prior export, and 159 and 467 at 360 by 740
beside it), no zoom buttons where pinch stands, the tempo one
readout, and the toolbar's visible words icons and readouts alone.
A tap cycles snap to the beat; a long press scripted as a still touch
opens every choice and cycles nothing, its release click the
suppressed one; the dialog states Off directly. The tempo slider
states a draft of 151 that is not yet the song, Done commits it, and
one undo takes it back whole. An instance answers in a half-modal
sheet, 439 of 844, over a timeline that keeps its height, and the
close puts it away; a placed clip in a part answers in the same
sheet, 192 pixels, its verbs whole, that part stating no zoom
buttons and snap one button. Last, a wide pointer window is checked
as the desktop it always was: three snap segments, no compact
control, the tempo stepper, zoom buttons, the mode words. The grown
run was executed over the built export in headless Chromium: 98
checks, all passing.

Limits, plainly. One phone size stands in the committed run; the
360-pixel measurement was made beside it, not gated. Only snap's tap
and long press, the Song tempo, and the two sheets stand in a
browser; the roll, drum, and panel selections share the one control
by construction, and a clip's bars opening the dialog on the tap, a
right press and the down arrow, Cancel discarding a tempo draft, a
sheet dragged down, and a tablet's tempo dialog and missing zoom
buttons have no browser check. Icon discoverability is not a thing a
smoke run measures. No real phone, tablet, finger, notch, home bar,
or Safari has verified any of it, as W36 and W39 left them.

**Method:** Pure compact-control tests, seen failing first; the
committed smoke run grown with the compact phone, its sheets, and the
desktop unchanged, executed as stated above

**Where:** `apps/web/tests/compact-controls.test.ts`,
`scripts/browser-smoke.mts`

The tempo branch stated above was retired on 2026-12-24: the
readout and its dialog stand at every size, no window keeps the
stepper, and `tempoControl` no longer stands in the pure module
or its tests (ADR 0055). The desktop check now states the readout
there and the stepper's absence. The compaction, the cycling
selection, the zoom rule, the sheets, and the tempo draft stated
here stand as written; the unified tempo is W56's claim.

### W41

Track headers above a small timeline (ADR 0041). The judgments are
pure and tested whole, seen failing first: the strip or the column
by size alone, the 28-pixel gutter small and each surface's own
column wide (220 in Song, 180 in a part), mute and solo as a letter
and nothing while on, and a chip's accessible name whole - number,
name, detail, standing in a word, and the press.

The wiring is in the committed smoke run. A small window under a
mouse reads the same eight chips at compact density, its header edge
the 28-pixel gutter, because the strip is the size's and not the
finger's. A phone at 390 by 844, coarse: eight chips in two rows of
four at 44 pixels, the gutter 28, no sound press standing in a lane,
and the music measured from the gutter's edge to the frame's at 353
pixels against a 96-pixel bar read off the ruler's own numbers -
3.68 bars, where 221 pixels and about 2.3 bars stood on the prior
export, measured the same way before the change - with all eight
44-pixel lanes whole in a 464-pixel timeline. The first chip opens
its track's sheet; Mute there stands on the chip as the letter, the
muted standing in its accessible name, and `aria-pressed`, Solo
beside it; mute again turns the track back on, and Choose sound
hands over to the one track-sound dialog with the sheet gone, never
stacked, Cancel leaving the sound standing. A part on the same
phone states the strip above and a 28-pixel gutter where 104 stood,
and its chip opens the track menu its header carried. Last, the wide
pointer window is checked whole beside W40's desktop: no strip, the
220-pixel column, 48-pixel lanes, all twenty-four header presses -
sound, mute, and solo on eight tracks - and track one's color from
the globals the four surfaces now share. The grown run was executed
over the built export in headless Chromium: 106 checks, all passing.
Beside it, not gated: 360 by 740 measured the music at 323 pixels
with five lanes whole, and a tablet at 820 by 1180 coarse kept the
220-pixel column and 56-pixel lanes.

Limits, plainly. One phone size stands in the committed run, and all
eight lanes whole at 844 holds by about five pixels of measured
slack, so a taller font on another runner could state it false -
which would be a fact about that window, not a flake to tune away
unread. Only the first chip's sheet, mute, and sound route and one
part chip's menu stand in a browser; solo pressed, the drum track's
kit through the sheet, a long press on a chip, one sheet putting
another down, a truncated long name, the strip under open Song
settings, and the playhead, follow, and zoom anchor counted from
the gutter to the pixel have no browser check - they read the one
header edge the column always stated, by construction. Whether two
rows read as tracks at a glance, and whether two presses for mute
is the right price for a bar and a third, are not things a smoke
run measures. No real phone, tablet, finger, notch, home bar, or
Safari has verified any of it, as W36, W39, and W40 left them.

**Method:** Pure track-strip tests, seen failing first; the committed
smoke run grown with the strip measured, a track's sheet, a part's
strip, and the wide column whole, executed as stated above

**Where:** `apps/web/tests/track-strip.test.ts`,
`scripts/browser-smoke.mts`

### W42

A tap answered on its release (ADR 0042). The judgment is pure and
tested whole, seen failing first: a finger letting go still acts on
the subject it landed on and no other; travel past the long press's
ten pixels refuses the click however it arrives, a release far from
the landing and a press that travelled back included; a second finger
spends the press whole, a finger still standing states no click, and
a cancellation - a scroll claimed or a long press menu - refuses it;
no finger standing, a keyboard click, and a verdict gone stale all
act as they always did, a collected verdict is spent, and the next
landing starts clean.

The wiring is in the committed smoke run, scripted as the touches
they are, each press one scripted word stating the click a platform
may state for its release, so no hold timer or scroll frame stands
between its events. On a tablet, one unselected Song block: a swipe
beginning on it selects nothing, a pinch beginning on it - no travel,
so no zoom or anchor scroll owed - selects nothing, and a clean tap
selects it on its release, read by `aria-pressed` after two frames.
On a phone, a swipe across a track chip, its click stated whole,
opens no sheet, and the chip pressed after it opens its sheet as W41
checked. The pinch that zooms, the long press menu, and the desktop
whole stand in the same run unchanged. The grown run was executed
over the built export in headless Chromium: 110 checks, all passing.

Limits, plainly. Scripted pointer events establish the wiring, not a
finger: no real phone, tablet, pen, or Safari, no platform's own
click, scroll, momentum, or callout behavior, and ten pixels of
stillness judged, not measured in a hand. Only a Song block and a
track chip stand in a browser; a part's block, row, chord, and dock
clip, a sequence chip, the roll's selection and audition on release,
a drum step's stillness, a ruler's cue, and a second finger ending an
envelope paint share the one gate and the one primary-pointer rule by
construction and have no browser check of their own. Audition on a
release is not heard in a smoke run, as no audible claim is.

**Method:** Pure tap-machine tests, seen failing first; the committed
smoke run grown with a swipe, a pinch, and a clean tap on one block
and a swipe across a chip, executed as stated above

**Where:** `apps/web/tests/touch-gestures.test.ts`,
`scripts/browser-smoke.mts`

## Structure templates and visible harmony (ADR 0044)

### W43

**Proposition:** The piano roll's chord marks are the part's own
lane, aligned and honest. Where the session names a placement, the
marks are its part's resolved lane read through the placement's
window - one mark per standing chord, labels spelled as the arrange
screen spells them, pitch classes from the domain's one table - and
a pitch is a chord tone exactly where the mark at its start names
its class. An unplaced clip, and a part stating no chords, state no
marks.

**Method:** Examples

**Where:** `apps/web/tests/piano-roll-chord-tones.test.ts`

Limits, plainly: the marks' drawing - lit tone rows, ruler labels,
dimmed notes - is canvas paint, judged by eye in a browser, not by
these examples; no browser run of the template dialog or the marks
was made in this change, and Actions' smoke stands as the first
browser judgment. Whether the dimming reads as guidance rather
than error is a person's eye, owed at the same audition as the
draft band's.

## The build stamp and the title's place

### W44

**Proposition:** The header states the build, and the title stands
beside the Song panel. The menu row's right hand is the build
stamp - the release version with the short hash the build stated,
or `dev` where it stated none - and no song title stands in the
header at any size. The song bar states the song as
`Song - <title>`, the title the project states, whole in its title
attribute where a long one is cut - as the strip's own label when
this was written, and on the bar's own title row since ADR 0045,
which W45 holds.

**Method:** Examples over the revision reading (a full hash
shortened, case and space normalized, a short hash kept, absence
and non-hashes stated `dev`); the committed browser smoke, which
derives the expected stamp from the same two sources the build
reads - the environment's stated revision, else the checkout's
`.git` - and holds the page's stamp to it, and holds the header
free of the demo's title while the strip states it.

**Where:** `apps/web/tests/version.test.ts`,
`scripts/browser-smoke.mts`

Limits, plainly: the smoke is Actions' judgment in this change, not
a local run; whether the stamp reads at a glance, and whether the
title beside the panel is found where a person looks for it, are a
person's eye on the deployed page.

## The song bar's two levels (ADR 0045)

### W45

**Proposition:** The Song screen states its two levels as two
named rows over one timeline. The title stands on its own row -
`Song - <title>` and the song's count, outside the structure
strip - with the bar's tools: the add press, and Song settings as
an LED toggle whose only content is its icon. The strip is named
Structure and its blocks stand at least half again the old chips'
height. The timeline stands under its own head row, named
Timeline, its accessible name Song timeline, the song's meter,
key, kit, and bar count at the row's right. What to add is the
add dialog's question: every part named with its bars, one press
sequencing it after the instance in hand or at the end as one
undo step, the structure template at the dialog's foot.

**Method:** The committed browser smoke, which holds the page to
each clause - the title outside the strip, both level names, a
block's measured height, the Settings toggle's empty text, and
the add dialog adding one instance and one undo taking it back.

**Where:** `scripts/browser-smoke.mts`

Limits, plainly: the smoke is Actions' judgment in this change,
not a local run - no Chromium stands in the working environment.
Whether half-again reads as blocks rather than merely taller
chips, and whether the two names teach the levels faster than the
layout alone did, are a person's eye on the deployed page. The
title row stands in a small window by decision (ADR 0045); the
phone timeline's floor in the smoke moved from 440 to 340 pixels
with the same decision, the rows being the work's frame, and
whether what remains is enough timeline is the same eye's to
judge on a real phone.

## Notices stand by weight (ADR 0045)

### W46

**Proposition:** A notice's kind alone states its surface and its
lifetime. Information and warnings are snackbars: four and eight
seconds, a stack of at most three with a repeat stated once and
the oldest put down by a fourth, ids the queue's own count. An
error is never queued and never timed: it stands as the one
blocking dialog. In the running page, an outcome (a copy) stands
as an information snackbar at the foot of the window and leaves
by its close press; a refusal (a copy with nothing selected)
stands as a warning snackbar with no dialog beside it; and a
stored autosave that cannot be read opens the fallback under a
blocking dialog whose words state that the stored autosave
stays - dismissed by its press, after which the restored
autosave's return is information again.

**Method:** Examples over the pure routing and queue; the
committed browser smoke for the three standings in the page,
the corrupt autosave written and restored whole inside the run.

**Where:** `apps/web/tests/notices.test.ts`,
`scripts/browser-smoke.mts`

Limits, plainly: the smoke is Actions' judgment in this change,
not a local run. The timers themselves are not waited out in the
smoke - dismissal there is by the close press, and the lifetimes
stand on the pure examples. The callers' classification - which
failures are errors and which refusals are warnings - is stated
site by site in the studio and judged by reading, not by a test:
the routing is mechanical once the weight is stated, and the
weight is a judgment this file records rather than proves. A
snackbar that leaves unread is gone; no history stands behind
it, by the same decision.

### W47

The song bar's rows do not spend the overview (ADR 0045,
addendum). At a phone window, 390 by 844, coarse, the music
keeps the strip's width - 353 pixels, about 3.7 bars read off
the ruler - and all eight track lanes stand whole in the
timeline the bar leaves, and the instance sheet stands over
that timeline at no more than its small cap with its top below
the timeline's head, the timeline's own height unstolen by the
sheet standing.

**Proposition:** The first smoke run under ADR 0045 failed
exactly these two clauses of the 123 checks (the music's width
stood; the lanes and the sheet's top did not). The fix is in
the stylesheets alone: under the strip a track lane stands 38
pixels and its block 34, the three heading lanes at their wide
26, the bar's padding and the work's gaps trimmed at the small
size, and a sheet's cap at 42dvh there. No check was weakened:
the lanes-whole clause and the sheet clause stand as written,
and the canvas arithmetic - 3 x 27 + 8 x 38 = 385 pixels of
canvas against the timeline the trimmed bar leaves - is stated
in the addendum for a later change to re-derive.

**Method:** The committed browser smoke, the same two checks
that failed, re-run in Actions over the rebuilt export; the
stylesheets read whole beside it. Locally, the targeted unit
suites and the typecheck and lint of the touched files, and a
fresh static build - no Chromium stands in the working
environment that the smoke can drive (its sandbox refuses a
debugging port), so the browser judgment is Actions' alone,
stated plainly rather than implied.

**Where:** `apps/web/src/app/studio.module.css`,
`apps/web/src/app/song-sequence.module.css`,
`apps/web/src/app/compact-controls.module.css`,
`scripts/browser-smoke.mts`

Limits, plainly: one phone size stands in the committed run,
as W41 left it, and the lanes' margin is of the same few-pixels
kind ADR 0041 recorded - a taller font on another runner could
state it false, which would be a fact about that window. The
38-pixel lane is a reading's height, not a target's: whether it
reads as comfortably as 44 under a real finger is the
maintainer's phone to judge, as the strip's own feel was.

## The pattern library dialog (ADR 0046)

### W48

**Proposition:** The Clips library states the pattern library as
one short question, and its answer is the domain's one command.
The dialog lists the seven patterns as a radio group with their
bar counts, offers the first free clip name of the chosen
pattern's own shape as its one text field, and its one committing
press states `add-drum-pattern` whole - one undo step, the clip
standing selected and unplaced on acceptance, a domain refusal
standing in the dialog where the name or pattern that caused it
can be changed. The library's own bar and its right-click menu
both offer the dialog beside the empty-pattern press, which it
does not replace.

**Method:** Examples over the domain and CLI statements of the
same command (domain D6, D7; cli C7); the dialog's own wiring by
typecheck and the web suites.

**Where:** `apps/web/src/app/pattern-library-dialog.tsx`,
`apps/web/src/app/clips-mode.tsx`, `apps/web/src/app/studio.tsx`

Limits, plainly: no browser run of the dialog was made in this
change - the working environment has no Chromium the smoke can
drive - and the committed smoke does not cover the draft or
template dialogs either, so this dialog joins them in owing a
browser judgment, in Actions or by hand. Whether a radio list of
seven reads as a library, and whether the offered name is the one
a person would have typed, are a person's eye on the deployed
page.

## The AI composition entrance (ADR 0047)

### W49

**Proposition:** The File menu states **Paste JSON...** and
**Copy JSON** beside Open and Export JSON. The paste dialog is
one document question - one text field, one committing press -
and its judging is the file import's own: pasted text is parsed
by the same JSON entry point a file takes, so a paste and a file
with the same text open or refuse identically, every refusal
standing in the dialog in the author's own names, one error per
line, with the standing song and the autosave untouched. An
empty paste refuses before the parser, in words that say what
to do. A valid paste opens as Open opens: parsed before
anything is asked, the demo rule deciding, a declined
confirmation changing nothing, an accepted paste standing with
fresh history and the autosave replaced at once, so a reload
restores the pasted song. Copy JSON puts the exact export's
text on the clipboard; where the project is not exactly
representable it copies nothing and states the refusal, and a
clipboard the browser refuses is a stated warning, never a
silent nothing.

**Method:** Examples over the shell's pure judging
(`openPastedJson`: a valid document opens, an empty paste
refuses by name, a preset typo refuses with the path in the
author's names and the closest spelling); the dialog's wiring
by typecheck and the web suites; the browser path by the
committed smoke, which pastes a refused document (the refusal
standing in the dialog, the song untouched), corrects it, opens
it over the run's one stated and accepted native confirmation,
and reloads to find the pasted song restored.

**Where:** `apps/web/src/app/paste-json-dialog.tsx`,
`apps/web/src/files/project-files.ts`,
`apps/web/src/files/browser-files.ts`,
`apps/web/src/app/studio.tsx`, `scripts/browser-smoke.mts`

Limits, plainly: the smoke's first run of the paste path is in
Actions - the working environment has no Chromium the smoke can
drive - and Copy JSON has no browser check at all in this
change: a headless clipboard permission is not the person's
browser answering, so the copy is judged by its pure halves
(the exact export's text, the port's stated refusal) and owed a
hand on the deployed page. Whether the dialog's size and the
refusal's lines read well at phone widths is likewise a real
device's judgment, not this change's.

## Pictograms and fixed control sizes (ADR 0051)

### W50

**Proposition:** The controls ADR 0051 names state no visible
word at any size: the mode tabs are their icons alone (the word
in the accessible name and the title, not in the page's text),
and the editor toolbars' verbs, the Clips palette's creation
verbs, the preset panel's duplicate, save-as, and new, and the
instance inspector's duplicate, edit, and remove are icon
buttons whose boxes are stated in the stylesheets - a fixed
square per size and hand - so no wording can size a control or
reflow its row. Every converted control keeps its accessible
name and a tooltip or title stating the same word.

**Method:** The stylesheets and components read whole beside
the ADR's list; the committed browser smoke over the rebuilt
export, which presses the converted controls by accessible
name and data-action as it always has.

**Where:** `apps/web/src/app/shell.tsx`,
`apps/web/src/app/piano-roll.tsx`,
`apps/web/src/app/drum-sequencer.tsx`,
`apps/web/src/app/sections-mode.tsx`,
`apps/web/src/app/clips-mode.tsx`,
`apps/web/src/app/preset-editor.tsx`,
`apps/web/src/app/song-sequence.tsx`, and their CSS modules.

Limits, plainly: whether each pictogram is learned as fast as
its word was read is a person's judgment on the real page, at
real sizes; the smoke states names and outcomes, not
learnability. The exceptions the ADR keeps in words - dialog
answers, field commits, menus, value selections - are unchanged
and unmeasured here beyond the smoke's standing checks.

## Menus only at the large window, dialogs whole (ADR 0052)

### W51

**Proposition:** Below the large window no menubar stands: at a
phone window (390 by 844) and at a tablet window (820 by 1180)
the element the bar states is absent, and in its row the four
file verbs stand as tool buttons - New, Open, Save .kvadrat,
Export WAV - with the one overflow menu that carries the rest of
the bar. From that overflow on the phone, Paste JSON opens its
dialog and Settings opens the settings screen and closes again,
so no verb the bar alone carried is lost. A modal dialog on the
phone is the whole window: its box stands at the window's edges,
measured, not a panel floating inside them. At the large window
the bar and the floating dialog stand as before.

**Method:** The committed browser smoke over the rebuilt export:
the standing read at the phone and tablet windows, the overflow
opened and its items pressed by their words and marks, the paste
dialog's box measured against the window it stands in, and the
settings screen opened and closed from the overflow.

**Where:** `apps/web/src/app/studio.tsx`,
`apps/web/src/app/use-window-axes.ts`,
`apps/web/src/app/studio.module.css`,
`apps/web/src/app/shell.module.css`.

Limits, plainly: the smoke states presence, reachability, and
geometry in an emulated window; whether the overflow's one menu
is as quick to a finger as the bar was to a mouse, and whether a
whole-window dialog reads better than the panel it replaced, are
a person's judgment on a real device, as W36 already owes.

## The structure map and the exception grid (ADR 0053)

### W52

**Proposition:** The Song screen's structure level is a map, not
a row of like buttons: its blocks are connected and share the
strip's width in proportion to their parts' bar counts - in the
demo song an eight-bar block stands twice as wide as a four-bar
one, within the tolerance the measured check states - and the
blocks stand tall, the part's name large inside. The instance
inspector states the exceptions as a grid of the eight tracks by
the part's bars, one cell per track and bar. A plain cell, pressed,
opens its picker; the picker's Silence states the override in the
cell itself, and its Part pick clears it back, both read off the
cell's stated state. A track's grid header drops the track for
the instance and sounds it again, its pressed state stating
which. The readings under the grid - a cell's standing and where
the part itself sounds - are pure and exampled without a browser.

**Method:** Examples over the pure readings; the committed
browser smoke over the rebuilt export for the map's measured
proportions and height, the grid's cell count for the part in
hand, and the set-and-clear and drop-and-sound presses above.

**Where:** `apps/web/src/sections/sequence.ts`,
`apps/web/tests/sections-parts-sequence.test.ts`,
`apps/web/src/app/song-sequence.tsx`,
`scripts/browser-smoke.mts`

Limits, plainly: proportional widths are stated at the desktop
window, where the blocks' least widths do not bind; at a phone
window they bind by design (ADR 0053) and the blocks read even,
which the smoke does not measure as a failure or a success. The
grid states an override at its first bar; a picked clip's full
span is the timeline's to show, not the grid's. Whether the
map's proportions teach the form faster, and whether the grid
reads at a glance under a finger, are a person's eye on the
deployed page and a real phone, as W45 and W36 already owe.
The picker named above is the exception dialog since
2026-12-24 (W54); the grid, the map, and the set-and-clear
readings stated here stand as written.

### W53

**Proposition:** The map stands as a panel beside the timeline
(ADR 0053 addendum). Its name stands on top in a head row whose
label carries the timeline head label's own dress - the same
computed letter spacing, transform, and size - above the strip,
with the song's counts at its right and none standing in the
title row. A start row over the blocks states each appearance's
first bar at its block's left edge, the first at 1, each start
cell's left edge within two pixels of its block's; a block
states its length as one unit cell per bar of its part, and no
bar count in numbers stands inside it. The instance's label is
edited from its title: no field or commit stands in the
inspector's line, the title's press opens the label dialog, its
commit restates the name on the inspector and the block, and an
empty commit gives the part's name back. A cell's picker stands
over the timeline - inside the overlay root over the lanes,
within the lanes' rectangle, and not inside the inspector - and
closes from its cell. An excepted cell stands colored behind its
mark: a silenced cell's computed background is the exception
red, a replaced cell's is its track's color, neither the plain
cell's ground. Each clip in the picker carries a hearing press:
pressed, it states the hearing and the clip sounds non-silently
through the track's song sound; pressed again, the hearing is
down. The hearing is view state on the clip audition's own
path, and states no setting.

**Method:** The committed browser smoke over the rebuilt
export: the head row's place and dress read off computed styles
beside the timeline head's, the start row's alignment and the
first block's unit count measured off the live map, the label
dialog driven end to end (set, seen on both surfaces, cleared),
the picker's place read off the overlay root and the lanes'
rectangle, the two exception colors read as computed
backgrounds, and the hearing measured as non-silent windows on
the smoke's analyser tap, as the clip audition is measured.

**Where:** `apps/web/src/app/song-sequence.tsx`,
`apps/web/src/app/song-sequence.module.css`,
`apps/web/src/app/studio.tsx`,
`apps/web/src/app/studio.module.css`,
`scripts/browser-smoke.mts`

Limits, plainly: the picker's overlay place and the head row's
dress are stated at the desktop window; in the small window's
sheet the picker stands in the sheet by design, which the smoke
does not measure as a failure or a success. The hearing is
measured as sound in headless Chromium, not judged as the right
sound by an ear; that a heard clip is the track's song sound and
not the Clips assignment is the pure audition copy's
proposition, not this run's. Whether the colors read at a
glance and the start row teaches position are a person's eye on
the deployed page and a real phone, as W52 already owes.

The picker's overlay placement stated above was retired on
2026-12-24: the choice is a dialog, and its placement, fit, and
columns are W54's claims. The head row, the start row, the
label dialog, the exception colors, and the hearing stated
here stand as written.

### W54

**Proposition:** The exception choice is a dialog, the fit is
stated in it before the choice, and the structure blocks' rows
line up (ADR 0053, second addendum). A cell press opens the
exception dialog in the page's dialog layer - never inside the
inspector, and the overlay root the picker once stood in no
longer stands in the page - its title stating the cell's track
and bar. In the dialog, each clip's pick stands disabled
exactly where the clip's bars outrun the bars left in the part
from that cell - the pure reading `clipFitsAt`, exampled
without a browser at an exact fit, one bar over, and a clip
longer than the part - and a disabled pick stands greyed, its
computed opacity under one, while the part and silence picks
are never disabled; at the part's last bar, only the one-bar
clips stand choosable. The dialog's clip rows are one grid:
the hearing presses at one left offset, the name picks at one
left offset, and the lengths at one right offset, each spread
within two pixels. A hearing pressed in the dialog sounds its
clip through the track's song sound and stops from its own
square, as W53 stated of the picker. An accepted pick closes
the dialog with the cell stating the choice; Escape closes it
with the cell untouched. Across the structure strip, every
block's unit grid starts at one height and every block's meta
row ends at one height, each spread within two pixels,
whatever label or badges a block carries.

**Method:** Examples over the pure fit reading; the committed
browser smoke over the rebuilt export for the dialog's place
and title, the per-pick disabled and opacity readings judged
against the grid's own part at two cells, the column spreads,
the hearing measured as non-silent windows as the clip audition
is measured, the pick-and-close and Escape readings off the
cell's stated state, and the blocks' row spreads measured off
the live map.

**Where:** `apps/web/src/sections/sequence.ts`,
`apps/web/tests/sections-parts-sequence.test.ts`,
`apps/web/src/app/song-sequence.tsx`,
`apps/web/src/app/song-sequence.module.css`,
`apps/web/src/app/studio.tsx`,
`scripts/browser-smoke.mts`

Limits, plainly: the dialog's place, fit, and columns are
stated at the desktop window; in the small window the dialog
stands full-modal over the sheet by ADR 0052, which the smoke
does not measure as a failure or a success. A standing override
whose clip a shortened part no longer fits keeps its place on
the grid - the dialog shows that clip disabled behind its
pressed state, and the part pick clears it - which is the
domain's standing data, not a new choice. Whether the greying
reads at a glance, and whether the dialog's one question is
quicker than the panel it replaced, are a person's eye on the
deployed page and a real phone, as W52 already owes.

## The temporary sound is one source (ADR 0054)

### W55

**Proposition:** The temporary sound is one source, and the clip
frame states and chooses it in one place (ADR 0054). W25's
temporary sound - a note clip defaulting to a chip track and its
own slot, a pattern to the drum track and the project kit - and
W32's kit switched in the pattern editor remain true of the runs
they describe; they no longer describe the model. The pure
readings, restated for the sum: a clip's default source is its
track - the preferred fitting track, else the first - for notes
and patterns alike. A track source's two-pass copy holds only
the clip, on that track, through the track's own preset and the
project's kit, every track unmuted in the copy only. A preset
source's copy seats the clip on the first chip track with the
slot in place of that track's preset and the default mixer in
place of its mixer, the song's own track keeping its place and
level untouched. A kit source's copy states the chosen kit
either way, an electronic song previewed acoustic and an
acoustic song previewed electronic, the song itself untouched,
and a track source's copy keeping the song's kit for either clip
kind. A source with no carrier - a note clip on the drum track,
a pattern on a chip track, a kit for notes, a preset for a
pattern - is refused as data. The standings: a preset states its
own slot, empty for silence; a track states the slot its chip
track carries; the drum track and a kit always sound.

The browser paths, in the committed smoke run: a pattern opens
at the project kit, its drum track stated on the frame's sound
button; the button opens the sound dialog, whose first line
states that the final sound is decided by the track and the
sound is temporary, over a track group and a kit group; the
electronic kit row states the button as Kit electronic and the
editor's effective kit electronic, the autosave text identical
whole and the undo and redo standings as they were, undo taking
back the edit before the choice and redo restoring the song -
the choice was never an undo step. A note clip's dialog states
the track and preset groups; a preset row states the button
with that preset's own words, and the clip sounds non-silently
through it; the track row the editor stands on states the
button as that track again.

**Method:** Unit tests over the pure audition module, restated
for the sum; the committed smoke run, grown - headless Chromium
over the static export, DevTools protocol, real pointer and key
events, an analyser tap, the autosave compared whole, no page
error.

**Where:** `apps/web/src/audio/clip-audition.ts`,
`apps/web/tests/modes.test.ts`, `apps/web/src/app/clips-mode.tsx`,
`apps/web/src/app/studio.tsx`, `apps/web/src/app/drum-sequencer.tsx`,
`scripts/browser-smoke.mts`

Limits, plainly: non-silence does not identify a preset or a
kit - which source the copy holds is the pure reading above and
the one temporary sound both routes read, not a measurement.
The neutral seat is stated as data (the carrier's preset and
mixer in the copy), not judged by an ear against the track's own
seat. The chosen empty slot's disabled row, a drum clip's track
row, and the dialog at a phone size are the construction and
ADR 0052's sheet, not browser presses in this run; one demo, one
window size, one headless Chromium, so focus order with a
screen reader, Safari, Firefox, and whether a person reads the
one button as one choice are unchecked.

## The tempo is one readout, and the transport states by icon color (ADR 0055)

### W56

**Proposition:** The tempo is one control at every size: the
readout and its slider dialog, with no inline stepper standing
in any window - the pure `tempoControl` branch no longer
exists, and the desktop window states the readout present and
the stepper absent, as the phone always did. The readout's own
up and down arrows step the standing tempo one beat, committed
at once: focused at the desktop, ArrowUp raises the stated
tempo by one and ArrowDown returns it, each read off the
readout's stated value. The transport's two toggles state by
their grounds (ADR 0055's addendum): the loop button carries
no lamp and no range text; while a range stands its ground
computes to the cream and its icon to the ink, and with it
down the ground computes transparent and the icon the dim
cream-dim, its box square - width equal to height - in both
standings, and its name stating the range; Follow states both
standings the same way in the phone run - the filled ground
and ink icon while on, the transparent ground and dim icon
once pressed off - no lamp, the icon tone stated on both. And no
transport control is sliced: at the desktop window the tempo,
loop, and follow boxes lie whole inside the bar's box, each
edge within it.

**Method:** The committed browser smoke over the rebuilt
export: the desktop whole restated (segments, the readout, the
stepper's absence, zoom buttons), the three boxes measured
against the bar's box, the readout focused and stepped by real
key events with the stated value judged in the harness, and
the loop's and Follow's computed colors read at their standings
beside the range and follow runs W38 and W40 already drive.

**Where:** `apps/web/src/app/compact-controls.tsx`,
`apps/web/src/app/shell.tsx`, `apps/web/src/app/shell.module.css`,
`apps/web/src/app/studio.tsx`, `apps/web/src/app/studio.module.css`,
`scripts/browser-smoke.mts`

Limits, plainly: the boxes and colors are stated at the one
desktop window the run visits and the phone window of W40; a
medium window's folds are the construction - groups wrapping
whole - not a measured line here. The arrow route is stated
for the vertical pair; the stepper's coarse tens have no
equivalent on the readout, by the decision's own terms, and
their route is the dialog's slider and field. Whether the
filled tile reads at a glance where dim and lit did not, and
whether the family's fold on a narrow desktop reads as one
row moving rather than chrome rearranging, are a person's eye
on the deployed page, as W40 already owes.

### W57

**Proposition:** A page left open asks for a service-worker update again when it comes back to the eye: the registration leaf re-checks on the document becoming visible and on the window focusing, and a worker found by a re-check is offered by the same waiting banner as one found at the page's birth. No re-check takes the page, and no standing changes but the offer.

**Method:** Reading of `apps/web/src/app/pwa-registration.tsx` (the one registration path; the listeners stand in `watch`, beside the birth check) against ADR 0037 and its 2026-12-24 addendum. The banner flow itself is the standing smoke's PWA run, unchanged.

**Where:** `apps/web/src/app/pwa-registration.tsx`

Limits, plainly: the re-check's effect - a second release actually arriving at a page that never reloaded - is not exercised here; it wants two real deployments in sequence, which no local run stands in for. What is established is the asking, in the one place the page registers, and that the offer path it feeds is the tested one. Safari's worker behavior remains unverified, as W-series PWA entries already owe.

### W58

**Proposition:** Choices and counts state themselves plainly
(ADR 0056). The Song bar's snap is one button stating its
standing - the magnet and the word - and its dialog holds the
three choices as rows, the standing one pressed; one press on
a row states the mode on the button and closes the dialog,
and the bar holds no snap segments at any size. The clip
library's order is the pure reading `sortedClipPaletteRows`:
the project's order as held, the name order by code point,
and the category order with every note clip before every drum
pattern, each kind keeping the project's order inside itself,
the filter composing with each; over the demo's clips the
smoke states the category order by the rows' kinds and the
name order ascending and changed from it. And the use counts
stand in words: a part's row and its editor state its times
in the song, Song settings states a part used or unused, and
a clip row states its uses - no surface states a bare
multiplier for a count of uses.

**Method:** The committed browser smoke: the shell contract
restated for the snap button (its standing read off the
button, no radios under it), the dialog opened, its three
rows counted with the standing one pressed, Beat chosen and
the button read again, then Bar restored so the arranging
runs stand as before; and in the clip library's visit, the
Category and Name sorts pressed and the row order read whole
and judged in the harness. The sort reading is unit-tested in
`apps/web/tests/clip-palette.test.ts` over a fixture whose
three orders all differ, including the filter's composition.
The counts' wording is established by reading the four
renderings against ADR 0056; their data hooks are unchanged,
and no browser assertion reads the words themselves.

**Where:** `apps/web/src/app/compact-controls.tsx`,
`apps/web/src/app/studio.tsx`,
`apps/web/src/arrange/clip-palette.ts`,
`apps/web/src/app/clips-mode.tsx`,
`apps/web/src/app/sections-mode.tsx`,
`apps/web/src/app/song-settings.tsx`,
`apps/web/tests/clip-palette.test.ts`,
`scripts/browser-smoke.mts`

Limits, plainly: the snap dialog is exercised at the desktop
window; at the small window the dialog is the whole-window
sheet of ADR 0052 by construction, its rows the same. The
sort's category claim is stated over the demo's clips and the
unit fixture; a project whose drum clips interleave its notes
in storage is the fixture's case, not a second song's. The
counts' fit in their columns is the CSS's stated widths, read
against the longest ordinary wording; a count past two digits
takes its room and shifts its row, by the columns' own terms.

## The real phone answers (ADR 0040, addendum 2026-12-26)

### W59

**Proposition:** Three standings from a real phone hold. At
the small window the instance inspector is a full modal: its
surface is a dialog, modal, covering the window edge to edge
with the exception grid inside it, no half sheet standing for
it; a cell inside it opens the exception dialog and a pick
closes that dialog with the modal still standing; and the
modal's close returns to the map with the instance put down -
the hint standing, no inspector in the page. At a wide window
the same inspector stays docked, as the arranging runs state.
The header rows stand off the small window's edge at the
shell's one inset: the logo's left edge measures the stated
half rem in, and the bar below shares that left edge exactly.
And a short window - 844 by 390, touch - is usable: the page
itself never scrolls, the transport's Play and the four mode
tabs stand inside the window and under the finger, Play sounds
and Stop stands it down there, the timeline frame's height is
at least 120 pixels, and the work column's scroll followed by
the frame's own scroll brings the last lane, drums, whole
inside the frame, the frame's foot inside the window.

**Method:** The committed browser smoke: in the phone run, the
instance press and the dialog measured whole (role, modality,
the window's own width and height, its cells counted), a cell
pressed and its exception dialog answered with the part pick,
then the close and the page read for the hint and the
inspector's absence; the compact read extended with the logo's
and the bar's left edges, judged equal and at the inset. A new
axes window states the landscape standings: the document's
scroll size against the window, the Play and tab boxes against
the window with a hit test at each center, Play and Stop
pressed for real, the frame's height read, then
scrollIntoView and the frame's scrollTop taken to its end and
the drums lane's box judged inside the frame's. The docked
inspector at the wide window is the standing arranging runs,
unchanged.

**Where:** `apps/web/src/app/compact-controls.tsx`,
`apps/web/src/app/compact-controls.module.css`,
`apps/web/src/app/song-sequence.tsx`,
`apps/web/src/app/studio.module.css`,
`scripts/browser-smoke.mts`

Limits, plainly: every window here is emulated Chromium with
scripted presses, as W39 already owes - the reports that
motivated the addendum came from a real phone, and whether
the modal reads better than the sheet did, whether the inset
reads as a margin, and whether a short window's column scroll
is workable under a real finger over real time, are that
phone's owner's eye again, not this run's. Safari stands
unverified, as the PWA entries owe. The landscape standings
are stated at the one measured size, 844 by 390; shorter or
narrower windows take the same rule by construction - the
height query and the floor - not by a second measurement.
