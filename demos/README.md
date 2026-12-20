# Demo songs

The two built-in demo songs, as ordinary Kvadrat JSON - the same
composition format an AI agent or a person writes by hand, judged
by the same parser. The page copies them beside itself at build
time (`scripts/prepare-web.mts`, refusing a missing file by name);
this directory is their one committed home. They also work
headlessly, like any song:

```sh
pnpm kvadrat validate demos/soda-pop-heart.json
pnpm kvadrat render demos/square-heart.json square-heart.wav
```

- **Soda Pop Heart** (`soda-pop-heart.json`) - bright technopop in
  C major at 148 BPM, sampled acoustic drums, 60 bars, five loop
  scenes. The song a first run opens on.
- **Square Heart** (`square-heart.json`) - chiptune pop in D major
  at 138 BPM, synthesized electronic drums, 60 bars, five loop
  scenes.

Both use all eight tracks, section parts sequenced with per-appearance overrides (ADR 0028; rewritten from copies with byte-identical renders), a chord lane, and factory
presets, so the four composition modes all have something real
to show; the scenes stay reserved data for the v2 performance axis
(ADR 0030). The picker and what a load may replace are ADR 0025.

## Provenance and license

Original songs, AI-composed in Kvadrat JSON for this project in
December 2026 and auditioned and approved by the maintainer before
landing. No existing song, artist, or commercial product was
copied or imitated; the chord progressions are common pop
progressions, which nobody owns, and the melodies, parts, and
arrangements were written for Kvadrat. No samples are in these
files: the acoustic drums Soda Pop Heart sounds are the CC0 kit in
`packages/audio-core/assets/acoustic-kit/`, with its own manifest.

The demo songs are licensed under the [MIT License](../LICENSE),
the same license as the code. Use them, remix them, ship the
remix, sell it - the MIT terms are the whole of it. (Bundled
third-party assets stay CC0 in principle, per the repository rule;
these songs are the project's own work, so they carry the project's
own license instead of a second one.)

`Neon Commute`, the earlier example song, stays where it always
was - `packages/project-format/fixtures/json/valid/neon-commute.json`,
a format fixture the CLI and the tests read. It is not a demo and
the page no longer opens on it.
