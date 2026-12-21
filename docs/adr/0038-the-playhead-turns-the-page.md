# ADR 0038: The playhead turns the page - follow by page, never under a hand

- Status: Accepted
- Date: 2026-12-21
- Extends: [ADR 0036](0036-a-phone-window-not-parity.md) (dense grids
  keep their size and scroll inside their own frames, which is what
  makes a playhead able to leave), [ADR 0030](0030-four-modes-transport-ownership-selection-vs-toggle.md)
  (a toggle is a standalone LED button; each level auditions alone),
  [ADR 0035](0035-midi-split-keyboard-and-settings.md) (the
  application's settings live in the browser, never in a song), and
  [ADR 0020](0020-drum-grid-is-a-reading.md) (the drum page never
  jumps under a hand, kept whole below)

## Context

ADR 0036 decided that a dense timeline keeps its size and scrolls
inside its own frame rather than squeezing to fit. That is right for
reading a bar and wrong, unassisted, for hearing a song: at a phone
width the visible timeline is a few bars, so the playhead walks out
of the window within seconds and the rest of the song plays to a
screen showing its beginning. Playback is the first thing a phone is
for there, and playback you cannot watch is half of it - which
section stands, where the chorus arrives, whether the block you
came to hear is the one sounding. A desktop window has the same
problem later in the song and at a closer zoom, so this is not a
phone feature; the phone is only where it stops being tolerable.

The familiar answers pull in different directions. Continuous
centering - the playhead pinned mid-window, the music flowing under
it - is smooth to watch and hostile to work in: nothing on the
screen holds still, a block cannot be aimed at while the song
sounds, bar numbers are a stream rather than a place, and every
frame states a scroll, which on the Canvas roll would mean the
scroll in React state per frame, the per-frame state this project
refuses for the playhead itself. A page flip - the view stands until
the playhead reaches its edge, then turns to the page the playhead
is entering - keeps the screen still most of the time, keeps a place
a place, and costs one scroll a page. Its own failure is the flip
that arrives unasked: a person who scrolled back to look at the
intro while the chorus sounds has said where they want to look, and
a view that drags them forward again at the next bar line has
overruled them. So does a flip in the middle of a drag, which moves
the music out from under the gesture that holds it.

Three surfaces sound and scroll: the Song timeline and a part's
relative timeline in Sections, both DOM scrollers with sticky
headers, and the piano roll, a Canvas whose scroll is view state and
whose keyboard gutter is painted, not sticky. The drum sequencer is
a fourth sounding surface and a different shape: two bars a page of
real buttons, the page a choice a hand made, its code already
stating that the page never jumps under a hand. And where the
standing lives matters: following is how a person watches, not what
a song is, so a song sent to somebody else must not rearrange their
window any more than their keyboard (ADR 0035).

## Decision

The view follows the playhead by the page, a hand always wins, and
the standing is the application's.

- **A page flip, not centering.** While playback sounds and follow
  stands, the view is left alone while the playhead is inside it,
  with a margin of look-ahead at the edge it travels toward - 64
  pixels, or 15% of the music area where that is less, so a phone's
  few hundred pixels are not a quarter unread at the flip - and
  turns once when the playhead leaves that window: to the page that
  lands the playhead a 12% lead-in into the music area, what just
  sounded still in sight and nearly the whole page ahead new,
  held inside the content at both ends, so the last page is the end
  of the song rather than a window past it. A playhead that starts
  or loops to somewhere far outside the window - a seek stated while
  stopped, a loop returning, a clip audition wrapping - is the same
  reading, not a special case: outside is outside, and the page
  turns to it. The reading is one pure function over pixels alone -
  the playhead, the scroll, the viewport, the sticky header, the
  content - shared by every surface, because a timeline and a roll
  differ in where their pixels come from, not in what a page is.
  Horizontal only, everywhere: the tracks and the pitches a person
  scrolled to are theirs, and no playback moves them.
- **A hand suspends it for the run.** Scrolling a surface sideways
  by hand while it sounds suspends following on that surface until
  the run ends. The next play follows again, and so does the switch
  turned on again - the presses that say "show me the music"
  plainly. Nothing is asked, no message stands, and no timer resumes
  it behind the person's back: a suspension that expires on its own
  is the view overruling the hand on a delay. A vertical scroll
  suspends nothing, because looking at another track is not looking
  at another place in the song. A scroll the follow itself stated is
  not a hand: it is known by its corridor, between where the view
  stood and the page it was sent to and travelling that way, so its
  own smooth travel never reads as the hand and a hand grabbing the
  view mid-travel, out of the corridor or back along it, still does.
  Where no scroll event says whose it was - the roll's wheel and its
  time slider - the gesture states the suspension itself.
- **Never mid-gesture.** A drag, a scrub, a marquee, a note held by
  its edge: while a gesture stands on a surface, that surface does
  not flip. The playhead may leave; the gesture ends where the hand
  put it, and the next frame after the release reads the window
  again like any other.
- **One switch, the application's.** `playheadFollow` in the
  application settings, on by default, in the browser beside the
  autosave and in no project file, no command, no undo step. It
  joins settings version 1 without a new version, because the
  addition is safe in both directions: text an older build stored
  has no field and absent reads as the default, and an older build
  never reads a field standing beside the ones it knows, where a
  version 2 would make each build refuse the other's settings whole
  and lose a keyboard arrangement to a switch. On by default because the failure it fixes - a song playing
  off the edge of a phone - is the first visit's, and a person who
  wants the view still has one press. It is stated where it is used:
  an LED toggle, **Follow**, in Song, in a part, and in the piano
  roll, the same switch in three places rather than three standings
  to keep true, aria-pressed stating it as every toggle here does.
- **Motion is the platform's, or none.** A DOM timeline turns its
  page with the browser's own smooth scroll, and instantly where
  the reader prefers reduced motion - the preference asked at the
  flip, not cached at load. The piano roll flips instantly for
  everyone: its scroll is React view state, and animating it would
  state that state per frame for the length of a transition, which
  is the per-frame React state the playhead rule exists to refuse,
  bought for a few hundred milliseconds of glide on a Canvas that
  redraws whole every frame anyway. An instant flip is also what
  reduced motion asks for, so the roll needs no second behavior.
  The playhead itself is still read per frame by drawing code and
  never stored; what React hears is a page turn, a coarse change at
  the rate pages turn.
- **The roll's coordinates are the clip's.** The gutter is painted
  and the clip area beside it is the viewport, so the roll states
  the pure reading in clip pixels with no sticky header: the
  playhead as the drawing places it, the scroll as clamped, the
  clip's width as the content. It follows what sounds there - the
  clip audition looping alone, or the song transport where the
  placement plays - and a playhead in another part of the song is
  absent, not a place to scroll to. Paused counts as stopped: a
  resume is a new run, and following resumes with it.
- **The drums are excluded, on purpose.** The sequencer is paginated
  by choice, two bars of real buttons a page, and its standing rule
  is that the page never jumps under a hand; a pattern is also short
  enough that the page a person chose is the page they are working
  on. No toggle stands there, and this ADR is where that absence is
  a decision rather than an omission. Sounds has no playhead and
  nothing to follow.

## Consequences

A song can be watched whole at a phone width and at a close desktop
zoom: the view stands still while the music is in it, turns once a
page, and gives way the moment a hand scrolls, drags, or turns the
switch off. No domain, format, or audio change; one pure reading,
one shell hook, one settings switch, and the surfaces state their
own pixels.

The costs, plainly:

- **A flip is a jump.** The screen changes whole at the edge, and a
  person reading the last bar of a page loses it to the next page
  where continuous centering would have carried it. The margin puts
  the flip before the playhead reaches the edge rather than at it,
  which trades some of that bar for never watching the playhead
  leave; whether the margin and the page feel right is a person's
  judgment, and no test here makes it.
- **Suspension is invisible.** A hand that scrolled once, perhaps by
  accident - a trackpad brushed sideways - stops the following for
  the run with the LED still lit, because the switch is on and the
  run is suspended, two standings and one lamp. The routes back are
  the next play and the toggle, and the user guide says so; a third
  lamp state was refused as interface narrating itself, at the price
  of a person wondering once why the page stopped turning. A view
  clamped sideways by a zoom or a window resized under it reads as
  the hand too - a scroll event says no more than that the place
  changed - and leaving the view where it landed for one run is the
  smaller wrong.
- **Smooth scroll is the browser's to keep.** A DOM flip asks the
  platform for a smooth scroll and believes it: a browser that
  interrupts it, a scroll that lands short, a sticky header measured
  a pixel off, and the next frame reads the window as it stands and
  may flip again. The reading is stated so a page it turned to does
  not immediately turn again, but the feel - and Safari's smooth
  scroll in particular - is unverified, as is every real phone.
- **The roll flips harder than the timelines.** Instant on Canvas,
  smooth in the DOM, is two feels in one application, chosen for the
  per-frame state it refuses rather than for the watching. If the
  roll's flip proves unpleasant in use, the honest fix is a drawing
  shell that animates its own offset outside React and states the
  settled scroll once - a new decision with its own gesture
  questions, not a setting.
- **Following can fight a small window's other work.** A dialog open
  over a playing timeline, a panel being read, a sequence being
  browsed while the timeline under it turns pages: the flip is under
  the work, not instead of it, and only a gesture on the surface
  itself holds it. Turning Follow off is the answer offered; nothing
  here guesses that a person is busy.
- **What is verified is the reading and the wiring, not the
  watching.** The pure page reading is tested whole, the toggle and
  its persistence and a page turning in headless Chromium are in the
  smoke run where they can be stated without timing luck
  (verification W38), and a real phone, Safari, touch scrolling
  against a flip, and whether any of it feels right remain owed
  real hardware and a person.
