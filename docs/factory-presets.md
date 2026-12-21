# Factory presets

The 64 built-in presets, slots 0 to 63 of a project's 256, as data in
`packages/audio-core/src/factory-presets.ts`. A JSON song may name any of
them without defining a preset of its own
([json-format.md](json-format.md) section 7); slots are editable, so this
is a starting point, not protected content.

**Status: heard in use, not yet tuned as a set.** The set was designed
before the DSP could be listened to, and it has since been heard: both
demo songs auditioned in Chrome on a Mac, one complete song made end to
end, the page used on a real phone. That is listening in use, not a
systematic tuning pass over all 64 - no preset-by-preset level and
decay check against the rest of the set has been done, and levels,
decay lengths, and vibrato depths remain partly reasoned from the
domain model rather than measured. The names and the shape of the set
are the part meant to last; the numbers are the part meant to be tuned.
**They may change during 0.x, and any change is stated in the release
notes that makes it** ([releasing.md](releasing.md)): a binary project
carries the preset data it was made with, so a saved song keeps its
sounds, while a JSON song naming a factory preset plays the numbers of
the release that reads it. What has not been checked is stated at the
end.

## Direction

Technopop chiptune pop: an inorganic backing of arpeggios, short basses,
and chip percussion under a melody meant to be sung along to. That decides
most of the set.

- The leads are lines, not effects. They settle below their attack and
  take vibrato only after a delay, the way a sung note starts straight
  and moves once held. Novelty attacks (an octave blip, a long glide) are
  present but are the minority.
- Chip character stays in the middle. Stepped 4-bit volume, frame
  envelopes, and duty cycles are the sound; constant blips, sirens, and
  glitch arpeggios are filed under effects, where a song states them once.
- Levels are set so a song that states no mixer settings still has a
  melody in front: leads and basses peak near 15 and settle below it,
  arpeggios sit around 10, pads below that.
- An arpeggio preset decides the chord quality of every note written
  through it, so major and minor are never the only choices: octave,
  fifth, and suspended shapes can run under a whole progression.
- Written patterns and automatic arpeggios are different tools. Envelope
  frames and arpeggio steps do not follow the tempo, so the plucks exist
  for sixteenth sequences the song writes out, and the arps for the blur
  a chip does on its own.

## What the numbers mean

From the domain model (`packages/domain/src/preset.ts`):

- One envelope frame is 1/60 second, whatever the tempo. A decay here is
  a duration, not a note value: a short preset stays short in a slow song,
  and the riser is 128 frames at any tempo, so it is placed by where it
  should end.
- Without a loop start, the last envelope value holds while the note is
  held. There is no release in the model, so a sustained preset ends
  where the note ends, and a percussive one decays to zero on its own.
- Volume is 4-bit, 0 to 15. Pitch envelopes are cents. Arpeggio steps are
  frames: 2 frames a step is the classic blur, 3 and 4 let the notes be
  counted, 6 is a slow cycle, 1 is a shimmer or a glitch.
- Duty is pulse only. A 75 percent pulse alone has the spectrum of a 25
  percent one, phase aside, so no preset spends a slot on it as a plain
  timbre; it appears inside duty envelopes, where the movement is the
  point.

## The set

Voice is the waveform and, for pulse, the duty cycle in percent. Intent is
what the preset is for, not a promise about how it sounds yet.

### Lead, slots 0 to 11

| Slot | Name | Voice | Intent |
| --- | --- | --- | --- |
| 0 | `square-lead` | pulse 50 | The default melody, and slot 0, so a default track sounds like something. Firm attack, settles, delayed vibrato. |
| 1 | `singing-lead` | pulse 25 | The most vocal line: a small pitch scoop into the note, softer attack, later and deeper vibrato. |
| 2 | `bright-lead` | pulse 12.5 | Narrow and cutting, for a chorus melody over a full backing. |
| 3 | `soft-square` | pulse 50 | Slow, low, and round, for a verse line or a counter-melody that must not compete. |
| 4 | `reed-lead` | pulse 25 | Duty opens from 12.5 at the attack, a reedy onset on a sustained line. |
| 5 | `flute-lead` | triangle | The one triangle lead: breathy attack by envelope, wide delayed vibrato. |
| 6 | `octave-blip-lead` | pulse 50 | Two frames an octave up, then the line. The classic chip lead, stated once. |
| 7 | `echo-lead` | pulse 25 | Decays to silence in 15 frames, made to be fed to the dotted-eighth delay. |
| 8 | `staccato-lead` | pulse 50 | Seven frames and gone, for riffs and answers. |
| 9 | `glide-lead` | pulse 25 | Slides up two semitones into every note, vibrato after it lands. Expressive, easy to overuse. |
| 10 | `trembling-lead` | pulse 50 | Early, fast, deep vibrato, for a nervous or retro line. |
| 11 | `raw-square` | pulse 50 | No envelope, no vibrato, nothing. A reference, and a blank to edit. |

### Arp, slots 12 to 21

| Slot | Name | Voice | Intent |
| --- | --- | --- | --- |
| 12 | `pulse-arp` | pulse 25 | Major, 0-4-7-12, 2 frames a step. The default backing blur. |
| 13 | `minor-arp` | pulse 25 | Minor, 0-3-7-12, otherwise the same preset, so the pair matches. |
| 14 | `octave-arp` | pulse 50 | 0-12. Neutral, driving, works under any chord. |
| 15 | `fifth-arp` | pulse 25 | 0-7-12-19. Neutral and open, wider than the octave. |
| 16 | `sus-arp` | pulse 25 | 0-5-7-12. Suspended, for a progression that should not resolve yet. |
| 17 | `major7-arp` | pulse 12.5 | 0-4-7-11, 3 frames a step, quieter. The glossy one. |
| 18 | `minor7-arp` | pulse 12.5 | 0-3-7-10, the minor partner of `major7-arp`. |
| 19 | `slow-arp` | pulse 25 | Major at 6 frames a step, notes rather than a blur. Not tempo-synced; check it against the song. |
| 20 | `sparkle-arp` | pulse 12.5 | 0-12-16-19-24, high and quiet, decoration over a chorus. |
| 21 | `triangle-arp` | triangle | Minor, soft, for a verse where a pulse arp is too much machine. |

### Bass, slots 22 to 31

| Slot | Name | Voice | Intent |
| --- | --- | --- | --- |
| 22 | `triangle-bass` | triangle | The default bass: weight, little edge, holds. |
| 23 | `round-bass` | triangle | Decays further than `triangle-bass`, for a line that breathes. |
| 24 | `pulse-bass` | pulse 50 | Edge and harmonics, when the bass is also a hook. |
| 25 | `driving-bass` | pulse 25 | Falls most of the way in a few frames, so sixteenths stay separate. |
| 26 | `octave-bass` | pulse 25 | Automatic 0-12 at 3 frames a step. A chip gesture, not a written octave pattern. |
| 27 | `pluck-bass` | pulse 50 | Full decay to silence with a small pitch drop at the attack. |
| 28 | `sub-bass` | triangle | Full level, no shape. Under a pulse bass, or alone where only weight is wanted. |
| 29 | `hollow-bass` | pulse 12.5 | Narrow and nasal, audible on small speakers where triangle disappears. |
| 30 | `rubber-bass` | pulse 25 | Duty and pitch both bounce at the attack. The playful one. |
| 31 | `short-bass` | triangle | Nine frames to silence, for a tight, dry pattern. |

### Pad, slots 32 to 39

One chip voice is not a pad by itself. These are the slow attacks, low
levels, and moving duties that become one under held chords and a reverb
send.

| Slot | Name | Voice | Intent |
| --- | --- | --- | --- |
| 32 | `soft-pad` | pulse 50 | The default pad: 21-frame attack, low, shallow late vibrato. |
| 33 | `string-pad` | pulse 25 | Duty cycles 12.5-25-50-25 over 24 frames, the closest thing to pulse-width movement here. |
| 34 | `triangle-pad` | triangle | Warmer and plainer, no harmonics to fight the melody. |
| 35 | `airy-pad` | pulse 12.5 | The slowest attack in the set, 42 frames, and the quietest pad. |
| 36 | `detuned-pad` | pulse 50 | `soft-pad` eight cents sharp, to be doubled against it on a second track. |
| 37 | `vowel-pad` | pulse 25 | A wider, slower duty cycle than `string-pad`, through 75, for a formant-ish drift. |
| 38 | `dark-pad` | pulse 50 | Low, still, no vibrato. Background, not an event. |
| 39 | `shimmer-pad` | pulse 12.5 | A 0-12 arpeggio at 1 frame a step under a slow attack: an octave sheen rather than notes. |

### Pluck, slots 40 to 47

| Slot | Name | Voice | Intent |
| --- | --- | --- | --- |
| 40 | `chip-pluck` | pulse 25 | The default for written sixteenth sequences. |
| 41 | `square-pluck` | pulse 50 | Hollower and a little shorter than `chip-pluck`. |
| 42 | `triangle-pluck` | triangle | Soft sequence, or a bass line with manners. |
| 43 | `chip-bell` | pulse 12.5 | One frame an octave up, then a 42-frame decay. Ornaments and intros. |
| 44 | `music-box` | triangle | The triangle bell, shorter and rounder. |
| 45 | `harp-pluck` | pulse 25 | Quieter attack, longer tail, for arpeggiated chords written out. |
| 46 | `muted-pluck` | pulse 50 | Six frames. Percussive rhythm guitar, chip edition. |
| 47 | `electric-keys` | pulse 25 | A pluck that does not quite die: it settles at 5, so chords can be held. |

### FX, slots 48 to 55

| Slot | Name | Voice | Intent |
| --- | --- | --- | --- |
| 48 | `riser` | pulse 25 | Two octaves up over the full 128 frames, growing as it goes. Place it by its end. |
| 49 | `pitch-fall` | pulse 50 | Two octaves down over 60 frames, fading out. |
| 50 | `siren` | pulse 50 | A looping 48-frame pitch cycle, seven semitones either way. |
| 51 | `laser` | pulse 25 | Three octaves down in 18 frames. |
| 52 | `chime-blip` | pulse 50 | The two-tone blip: the written note, then a fourth above it. |
| 53 | `noise-sweep` | noise | A 48-frame noise swell and fall, for a transition the drums should not mark. |
| 54 | `glitch-arp` | pulse 12.5 | An unmusical arpeggio at 1 frame a step. A fill, not a part. |
| 55 | `duty-wobble` | pulse 25 | Duty cycles every 6 frames. A held note that will not sit still. |

### Percussion, slots 56 to 63

Not the drum kits, which are the drum track's. These are the noise and
pitch-drop hits a chip track plays when a song wants the machine to show,
doubled under a kit or instead of one. Every one decays to silence on its
own, and the written note still matters: a kick is written low, a tom
where it should speak, a hat wherever the noise sounds right.

| Slot | Name | Voice | Intent |
| --- | --- | --- | --- |
| 56 | `chip-kick` | triangle | An octave of pitch drop in five frames, 12 frames of body. |
| 57 | `chip-snare` | noise | A 12-frame noise burst with a falling pitch envelope. |
| 58 | `noise-hat` | noise | Five frames. The closed hat. |
| 59 | `open-hat` | noise | The same idea at 22 frames. |
| 60 | `chip-tom` | triangle | A smaller pitch drop than the kick, so the written note is heard. |
| 61 | `chip-clap` | noise | Three bursts, then the decay. |
| 62 | `shaker` | noise | A soft attack instead of a click, quiet. |
| 63 | `crash-noise` | noise | 78 frames of noise. The long one. |

## Compatibility

The four names the repository examples already use — `square-lead`,
`pulse-arp`, `soft-pad`, `triangle-bass` — are slots 0, 12, 32, and 22,
so the examples do not change. The set is exactly 64 presets with no name
twice, which is all `createFactoryPresetCatalog` in project-format asks
of a catalog a shell injects, and every preset is built through the
domain parsers, so nothing here is a preset the domain would refuse.
`packages/audio-core/tests/factory-presets.test.ts` states those claims.

## Not yet checked

Honest limits. The set has been heard in use (above); what remains is
what only a systematic tuning pass would settle:

- **No tuning pass over all 64.** The demos and one complete song
  exercise a subset, in a mix, on one person's hardware. Levels and
  decays outside that subset are still reasoned guesses, and the
  balance between triangle and pulse across the whole set - triangle
  presets written hot on the assumption that triangle is the quieter
  voice - has not been checked preset by preset in either direction.
- **Noise pitch.** How a written note and a pitch envelope move the noise
  is the DSP's decision. `noise-sweep`, `chip-snare`, and the hats say
  which way the noise should move, not how far it will, and the hats may
  need a stated pitch envelope once the behavior is known.
- **Envelope steps and note ends.** Whether the DSP interpolates between
  frames, and what a note end does to a sustained preset with no release,
  decides whether the pads step audibly and whether held leads click off.
  The presets are written as if the steps are part of the sound and the
  note end is handled by the engine.
- **Arpeggio rates against tempo.** Two frames a step is a blur at any
  tempo, but `slow-arp` and `octave-bass` cycle at fixed rates that will
  agree with some tempos and fight others. They are in the set as chip
  gestures, and may not survive audition.
- **Polyphony and doubling.** `detuned-pad` and `sub-bass` assume a second
  track or a doubled part is a normal thing to write, and the pads assume
  held chords. If the voice limit makes that expensive, those slots are
  the first to reconsider.
- **Effects.** `echo-lead` is tuned for a delay send and the pads for a
  reverb send, neither of which could be heard while writing them.
