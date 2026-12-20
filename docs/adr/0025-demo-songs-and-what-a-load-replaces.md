# ADR 0025 - Demo songs are JSON, and a load replaces the autosave at once

Status: Accepted, 2026-12-20

## Context

The page opened on the format fixture, Neon Commute, which says in
its own comment that it is not the built-in demo song. Two original
songs now exist, one per drum kit, and a picker owes an honest
answer to a question autosave makes awkward: every accepted edit
is autosaved (ADR 0018), so there is no unsaved project to warn
about - there is a stored one a load would replace. Loading
without touching the autosave until the first edit sounds gentler
and is incoherent: a reload before that edit would resurrect the
project the user just replaced. Marking a chosen demo in storage
would fix that and add a second stored format to version. New and
Open already replace the autosave at once, New after a
confirmation.

## Decision

The demos are ordinary Kvadrat JSON in `demos/`, their one
committed home, copied beside the page by the build with a missing
file refused by name, fetched and parsed through the public format
like any song. Provenance and license stand beside them: original,
AI-composed for this project, MIT like the code. A first run opens
on Soda Pop Heart, the poppier song; the build refuses to ship
without the acoustic samples it sounds, and a sample that still
does not arrive is refused by name at play, never replaced
quietly. Nothing is written for an untouched first run, playing
included.

What a load may replace is a pure decision over a standing and the
editor's history. An untouched demo - no snapshot either way, so
an undone edit counts as work, its redo branch being what a load
would lose - switches freely, and the demo already standing goes
nowhere, stated. Everything else is guarded and asks first, in
the confirmation New already uses, naming both songs and the
autosave: an edited demo, a restored autosave, an opened or new
project, a refused autosave still stored beside the fallback. A
cancel, and a demo file that does not arrive, leave the project
and the autosave exactly as they stood. A load that happens
replaces the autosave at once, so a reload shows the song that was
chosen.

## Consequences

One rule covers New, Open, and demos, and the demos prove the
composition format by being written in it - the tests hold the
catalog against the directory and parse both songs whole. The
costs, plainly: the autosave states a project, not where it came
from, so a demo chosen last time and restored this time is guarded
and switching asks, where an untouched demo in the same session
would not. Guessing from a title or a hash would risk real work
for one click; asking is the honest price. There is one autosave
slot still (ADR 0018), so a confirmed load is final for the
project it replaced, which the confirmation says and Save
`.kvadrat` answers. The demo files are stated in the prepare
script beside the catalog, for the type-stripping reason that
script already names; the build refusing a missing file is what
catches a rename done in one place only.
