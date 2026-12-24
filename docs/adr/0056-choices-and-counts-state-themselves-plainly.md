# ADR 0056: Choices and counts state themselves plainly

- Status: Accepted
- Date: 2026-12-24

## Context

Three surfaces stated less than they knew.

The Song bar's snap was a segmented strip: three values in a
row, stating which stood and nothing of what any of them does.
The same choice, made in a dialog, can carry its meaning on its
face - the shape the temporary sound already takes (ADR 0054),
where each source is a row stating what it is. A strip in the
bar also spent the bar's width on a control a hand touches
rarely.

The clip library ordered its rows one way only, by name - a
fine order that is nobody's only question. A person returning
to a song asks where a clip stands in the project, and a person
hunting a pattern asks for the patterns together. The order is
a fact about the looking, not about the song: the project holds
no order but its own, and no library order may write one into
it.

And use counts stood as a multiplier: `x3` beside a part, `x2`
in Song settings, a bare `x5` on a clip row. A multiplier
states a number and hides its unit - three whats is the
reader's guess, and the guess differs by surface.

## Decision

**The Song bar's snap is one button and a dialog.** The magnet
and the standing word stand in the bar; the dialog holds the
three choices as rows - Bar, Beat, Off - each stating what a
drag or a scrub lands on under it, the standing one pressed,
in the temporary sound dialog's dress. One press states the
mode and closes. The button stands at every window size: the
compact form the strip used to take in a small window - one
button a tap cycled, a long press opening the choices - is
retired with the strip, so no size makes a person cycle to a
value or discover the long press to see every choice. The
editors keep their own snap controls as they stand - a part's
and the roll's grids are worked in, and their strips stay -
and the View menu keeps its route to the same state. Snapping
remains view behavior over the domain's ticks; nothing here
reaches the domain.

**The clip library's order is a view choice.** Its bar states
a sort - Project, Name, Category - held as screen state in the
library, never saved and never the project's. Project is the
order the project holds its clips in; Name is the name order
the dock has always stated; Category groups the note clips
before the drum patterns, each kind keeping the project's
order inside itself, because the grouping is the only thing
that choice claims. The reading is pure, beside the palette
rows it reorders, and a row states the same uses and color
under every order.

**Use counts are words.** A part's row and its editor state
how many times it stands in the song, in words - "3 times in
song", "3 times in the song" - and Song settings states a
part's standing as "used 3 times", "unused" where it never
stands. A clip row states its count the same way, in uses:
"3 uses". No surface states a bare multiplier for a count of
uses again; the multiplier keeps its musical meanings -
a velocity suffix, a stated repetition in notation - where
the unit stands beside it.

## Consequences

The snap's choice costs a second press where the strip cost
one, and buys the meaning of each value at the moment of
choosing; the bar is narrower by a strip. The library opens in
the project's order, which for a song whose clips were stored
by name - both demos among them - is the order it always
opened in; a hand that wants the name order states it once per
visit, and the choice is deliberately not remembered, because
a remembered view is a setting and this application keeps its
settings few and stated. Counts in words are wider than a
multiplier; the columns that carry them are sized for the
words, and a count past two digits simply takes its room.
