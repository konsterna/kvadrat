# ADR 0030: Four modes, transport ownership, selection versus toggle

- Status: Accepted
- Date: 2026-12-20
- Supersedes in part: [ADR 0029](0029-five-modes-in-hierarchy-order.md)
  (the mode count, the one always-present transport, and Loop in the
  interface; the hierarchy, the levels, and the display-only song
  timeline stand)

## Context

ADR 0029 put five modes in hierarchy order over one transport, and
the maintainer then worked in the result. Three things did not hold
up in use.

First, Loop did not belong in the row. Sounds, Clips, Sections, and
Song are a hierarchy: each level is made of the one before it, and
where you stand says what an edit means. Loop is not parallel to Song
in that hierarchy, and it is not a level of it at all: it is a
different axis. Sounds, Clips, Sections, and Song are composition -
writing a fixed song, level by level. Loop is improvised
performance - launching material live, where the order is decided
while it sounds and no song is being written. Composition versus
performance is the real distinction, and standing Loop fifth in the
hierarchy row claimed the two axes were one stack, with performance
as its top. That is why its role was unclear beside Sections, which
already answers the practical composition question a loop grid was
being reached for: a part places clips together and loops alone, so
checking a combination needs no second surface. A performance
instrument may still be worth having someday; it is not what v1
needs to explain, and it is not a fifth hierarchy mode when it
comes.

Second, one transport everywhere lied by presence. Play, stop,
position, and BPM in Sounds or Clips invited starting the song from
a screen that cannot show it, and leaving Song while playing left
music sounding with no visible owner - invisible playback, stopped
only by hunting for a control whose subject was elsewhere. Each
level already has its own honest audition: a preset alone, a clip
alone, a part alone. The song's transport belongs to the song.

Third, controls did not say what kind of choice they were. A mode, a
snap value, a mute, and an ordinary action could all stand as
similar buttons with a highlight, so the screen had to be read
control by control to learn whether pressing one thing replaced
another, switched something on, or just did something. Hardware -
the panel this interface already dresses as - settled this long ago.

## Decision

### Four modes, mode selection at the far left

Four modes in hierarchy order: **Sounds, Clips, Sections, Song**.
Mode selection stands at the far left of the shell's control row,
before anything it governs: where you stand is read first, and the
controls to its right are that place's controls. Everything ADR 0029
decided about the four levels stands - one project, edits saved
immediately as commands, a clip's temporary unsaved sound, parts on
relative timelines, exceptions on instances, the expanded song
timeline displaying only.

### Loop is out of the v1 interface, and kept in the code

There is no Loop mode, scene grid, or scene editor in the v1
interface. The loop domain and audio code stay: the pure
bar-quantized scheduler, the grid plan, the engine, the worklet's
loop path, and their tests (ADR 0022 and 0023, verification A16 to
A19) are kept, not deleted, and scenes stay in the project model and
in both formats. Scenes are reserved data in v1: a project or JSON
song that states them keeps them, they round-trip through binary and
JSON unchanged, the demo songs keep the scenes they carry, and
nothing in the v1 interface shows, edits, or plays them. M4, the loop
machine milestone, is v2 work, as the separate performance axis it
is - joining v2.0.0 beside user-imported samples, which stay v2 as
decided before; neither displaces the other. When it returns in v2
it is framed as
that axis - compose versus perform, in whatever shape that decision
takes - and never appended to the hierarchy tabs as a fifth mode;
re-adding a Loop tab beside Song would re-earn exactly the confusion
this record removes, however good the grid behind it was. Its code exists and is
tested; it is not shipped in the interface, its acceptance - switches
heard on real hardware - is not claimed, and v1 acceptance no longer
asks anyone to launch anything.

Deleting the code was weighed and refused: the scheduler is the
hard, tested part, the formats are not yet frozen but scenes in them
cost little and keep a later performance view from being a format
break, and a reserved field stated honestly is cheaper than
re-earning bar-quantized launching. The price is stated below.

### The song transport belongs to Song

The song transport - play, stop, position, and BPM - stands in Song
mode only. Sounds, Clips, and Sections keep their own audition (the
preset alone, **Play clip**, **Loop part**) and carry no song
transport. Leaving Song stops song playback: there is no invisible
playback, ever. What sounds is always owned by the screen standing,
and a screen that cannot show the song cannot start it or keep it
running behind another level's work.

### The song's settings belong to Song (addendum, same day)

The transport was not the only thing lying by presence. Song
settings and Mixer first stayed docked in every mode, reachable from
the global Song menu and the control row, on the argument that a
tempo is the project's and a mixer is a part's question too. In use
that only confused: a panel describing and balancing the song whole,
standing over a preset, claims the song is the subject when the
material in hand is. No other level needs them open to sound - a
clip or part audition reads the project's tempo and mixer as they
stand.

So the Song screen owns them outright. Its one entry is a
**Settings** button in the Song screen itself, beside the sequence;
under it, Song settings and Mixer are a selection, exactly one
standing. The global Song menu and the control row carry neither -
a redundant global route to a mode's own surface is the confusion
returning by another door. Leaving Song closes whichever stood
open, the rule the other levels already keep (leaving Clips closes
its editor, leaving Song stops its playback): returning starts from
the song, not from a panel remembered behind other work. The cost
is the same travel the transport already charges, and it is charged
for the same reason.

### Selection versus toggle: one visual language

Two kinds of state, two shapes, everywhere in the shell:

- **Selection** - one of many, exactly one standing - is a connected
  segmented control: the choices joined in one inset track, the
  selected one filled. Modes are the first instance; any control
  where pressing a choice replaces the standing one takes this
  shape.
- **Toggle** - an independent on or off - is a standalone button
  with an LED indicator, lit when on, stating `aria-pressed`. Mutes,
  solos, and panel and range switches are this kind: each stands or
  falls alone, and the LED, not a fill shared with neighbors, says
  so.
- A plain action is neither: no track, no LED, no standing state to
  read, because it holds none.

The shape is the explanation. No label, legend, or sentence in the
interface narrates the distinction; the user guide states it once,
briefly.

### The loop screen code is removed (addendum, 2026-12-21)

This record kept the loop code whole, and the interface then shipped
without the screen: the component and its stylesheet stood unmounted
and unreferenced, compiled and linted but reached by no route. Dead
screen code is not the reserved asset the decision above argued for.
The hard, tested part is the scheduler, the grid plan, and the
engine; a screen written for the five-mode shell would be rewritten
for whatever compose-versus-perform framing v2 takes anyway, and
keeping it charges every refactor of the shell, the dialogs, and the
player a consumer nobody can open.

So the screen component and its stylesheet are deleted. Git history
preserves them, and ADR 0024 and verification W15 and W16 preserve
what the screen decided and what its runs showed. Everything else
this record kept stays: the loop domain and audio code and their
tests, the pure grid reading, the worklet's loop path, and scenes
reserved in the project model and in both formats, round-tripping
unchanged, the demos keeping theirs. The v2 framing is unchanged:
improvised performance is a separate axis from composition, framed
as compose versus perform, never appended to the hierarchy tabs as a
fifth mode, beside user-imported samples. When it returns, its
screen is written for that framing, over the retained core, with the
deleted screen in history as a reference rather than a dependency.

## Consequences

- The row of modes is the composition hierarchy and nothing else:
  v1 composes, and improvised performance is a separate axis for a
  v2 to frame on its own terms, beside imported samples. The v1 goal
  is correspondingly one thing, whole: one complete song properly
  made end to end with the four composition modes alone - sounds,
  clips, parts, sequence, saved and exported - with no performance
  surface needed or promised. v1 is one surface smaller
  to learn, check, and accept. Combination checking
  is a part looped alone in Sections. What is lost is real: no
  bar-quantized performance, no launching clips against each other
  live, in v1. A person who wanted Kvadrat as a performance
  instrument is told so plainly rather than given a fifth hierarchy
  tab for something that was never in the hierarchy.
- Reserved scenes have a sharp edge, stated rather than hidden: a
  clip a scene uses is still used, so deleting it is refused naming
  that use, and v1 offers no scene editor to clear it. The routes
  are editing the song as JSON or keeping the clip. Removing the
  refusal instead would silently break data the formats promise to
  round-trip, which this project does not do.
- Hearing the song while editing a preset or a clip is gone on
  purpose. The levels audition alone, and context is one press away
  in Sections or Song. The cost is travel; the gain is that playback
  always has a visible owner and stopping it never requires
  remembering where it was started.
- New controls owe the language a classification before they owe it
  pixels: one-of-many, independent on/off, or plain action. A control
  that is genuinely none of the three - a slider, a stepper, a field,
  a menu - keeps its own honest shape; this record governs buttons
  that hold state, not every control on the panel.
- Verification W27 to W29 state the four modes, transport ownership,
  and the visual language with their limits. W15, W16, and the loop
  paths in W19 and W26 remain true of the code and the runs they
  describe; they no longer describe the shipped interface, and
  [web.md](../verification/web.md) says so where they stand.
