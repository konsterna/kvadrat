# Acoustic drum kit samples

Twelve one-shot drum samples for the sampled acoustic kit: stereo,
48 kHz, 16-bit PCM WAV, one file per drum sound in the shared layout.
Total 3,494,928 bytes.

## License

The Kvadrat code is MIT. The recordings in this directory are not MIT
and are not relicensed: every source recording listed below is
dedicated to the public domain under CC0 1.0 Universal
(CC0-1.0, <https://creativecommons.org/publicdomain/zero/1.0/>), as
stated in the `LICENSE` file of each source repository at the pinned
commit. CC0 requires no credit and no royalties, including in
commercial software and in music made with these sounds. The credits
below are courtesy, and this manifest exists so the provenance of
every file stays checkable. No instrument manufacturer name is used
in the kit, the preset names, or this document.

## Sources

- Virtuosity Drums, a contemporary jazz house kit played with sticks,
  performed by Austin McMahon and released by Versilian Studios:
  <https://github.com/sfzinstruments/virtuosity_drums>, pinned commit
  `9f04cf9a734527edfbb0a4eee1f674e45bbf71bc`. Source files are 48 kHz 24-bit FLAC: stereo overheads, mono
  kick and snare close microphones.
- VCSL (Versilian Community Sample Library) by Versilian Studios LLC,
  whose README explicitly welcomes use in software of all kinds with
  no credit: <https://github.com/sgossner/VCSL>, pinned commit
  `c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e`. Source files are stereo 16-bit WAV.

Individual audio files were fetched at those pinned commits; no code
from either repository was run. The clap and shaker come from VCSL
rather than the drum library's auxiliary percussion, because that
auxiliary set is partly drawn from another product and VCSL's
provenance is cleaner. That also means the clap and shaker were
recorded in a different room from the kit; both are short, dry
percussion sounds, and the difference is a known limit, stated here
rather than hidden.

## Microphone perspective and processing

One coherent perspective for every kit piece: the three microphones of
the source library's own basic kit (the cross-stick comes from its full
kit, same microphones and defaults), namely the stereo overheads plus the kick close
microphone plus the snare close microphone of the same take, summed at
unity, with each mono close microphone centered at -3.01 dB per
channel (constant power). The three files of a take have identical
length and aligned onsets, and the library maps them to be triggered
together, so this is its intended mix, not an invented one. Overheads
alone were measured and rejected: the kick there peaks about 19 dB
below its close microphone and carries little low end, which is right
for a jazz overhead pair and wrong for a drum track that has to hold
up a pop arrangement. No room, mid, or lo-fi microphone is used, and
the natural stereo image is kept as recorded (hi-hat to one side,
ride well to the other), not narrowed or re-panned.

Per file, after the mix:

1. Medium-hard hits, chosen by the source mapping's velocity ranges
   (listed per sample), because the engine scales level by velocity
   from a single layer: a soft hit turned up still sounds soft.
2. Trimmed to 2 ms before the onset (first sample above -45 dB
   relative to the peak), so sounds trigger on the beat with a small
   pre-roll. The clap and shaker already start on the hit and are not
   trimmed at the head. A 1 ms raised-cosine fade-in (0.2 ms for the
   clap) prevents a click.
3. Tails are kept until they are well down (the crash keeps 5.0 s; its
   source is 14.1 s, most of it below -40 dB relative to its peak)
   and ended with the raised-cosine fade-out listed per sample, so
   nothing is cut off audibly and no file ends on a step.
4. One gain per sound for relative kit balance, listed below. Nothing
   is normalized to 0 dBFS: kick and snare peak near -3 dBFS, hats,
   ride, and shaker sit well below them, and the crash is raised
   because a cymbal's peak understates its loudness.
5. No equalization, compression, saturation, or reverb. The only
   pitch change in the kit is the derived mid tom.
6. Converted to 16-bit with triangular dither. 48 kHz throughout,
   except the shaker's 44.1 kHz source, resampled with FFmpeg.

Decoding, resampling, and the varispeed step were done with FFmpeg;
trimming, summing, gain, fades, and dither with a small script using
the numbers in this manifest. Measured peak and RMS below are of the
finished files; RMS is over the whole file, so long quiet tails pull
it down, and the first-100-ms RMS is given as the better loudness
guide. No finished file clips, is silent, or ends above one least
significant bit.

The gains above are the kit's internal balance. The kit's level
against the electronic kit is a separate, later decision, and it
does not live in these files: assembly applies +4 dB to every sample
(`ACOUSTIC_KIT_GAIN_DB` in `packages/audio-core/src/acoustic-kit.ts`).
It was set by measurement (issue #68): renders of the same
drums-only patterns through the CLI put this kit 3.8 to 5.6 dB below
the electronic kit in RMS, and +4 dB closed most of the gap while
the loudest pattern peak stayed under the master limiter's ceiling.
Measured on the all-twelve-lanes pattern after the change, the
acoustic render stands 1.99 dB below the electronic in RMS and
0.01 dB below in peak. If the kit's level moves again, that constant
and this paragraph move together; the per-sample gains below do not.

## Per-sample manifest


### `kick.wav`

Kick, snares on, velocity layer 4 of 4 (MIDI 96-127 in the source mapping), round robin 1.


- Source: Virtuosity Drums, commit `9f04cf9a734527edfbb0a4eee1f674e45bbf71bc`, CC0-1.0.
- Original paths (same take, three microphones):
  - `Samples/oh/kick/oh_kick_snon_vl4_rr1.flac` (overheads, stereo)
  - `Samples/kickmic/kick/kickmic_kick_snon_vl4_rr1.flac` (kick close, mono)
  - `Samples/snaremic/kick/snaremic_kick_snon_vl4_rr1.flac` (snare close, mono)
- Processing: trimmed to 1.67 ms into the source (onset 3.67 ms, 2 ms pre-roll kept); gain +2.0 dB; 1.20 s; 0.30 s raised-cosine fade-out; 16-bit with triangular dither.
- Measured: peak -3.04 dBFS, RMS -21.20 dBFS (first 100 ms -10.93 dBFS), 230,444 bytes.
- SHA-256: `eba2e4ce3db47dc61c726f911554aef06608f79cb5d7afcdef89303a526b53b0`

### `snare.wav`

Snare center hit, snares on, velocity layer 30 of 36 (MIDI 103-105).


- Source: Virtuosity Drums, commit `9f04cf9a734527edfbb0a4eee1f674e45bbf71bc`, CC0-1.0.
- Original paths (same take, three microphones):
  - `Samples/oh/snare/oh_snare_center_vl30.flac` (overheads, stereo)
  - `Samples/kickmic/snare/kickmic_snare_center_vl30.flac` (kick close, mono)
  - `Samples/snaremic/snare/snaremic_snare_center_vl30.flac` (snare close, mono)
- Processing: trimmed to 3.12 ms into the source (onset 5.12 ms, 2 ms pre-roll kept); gain +2.0 dB; 0.80 s; 0.20 s raised-cosine fade-out; 16-bit with triangular dither.
- Measured: peak -2.80 dBFS, RMS -27.94 dBFS (first 100 ms -18.97 dBFS), 153,644 bytes.
- SHA-256: `81bae33a4e906e2e805df493692fc329a506943d378916b35805415c63c61506`

### `clap.wav`

Ensemble hand claps, round robin 1 (the take whose first clap lands on the start of the file, so it triggers on the beat).


- Source: VCSL, commit `c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e`, CC0-1.0.
- Original path: `Idiophones/Struck Idiophones/Claps/Clap_rr1.wav`
- Processing: head not trimmed (the hit is at the start of the source); gain -5.5 dB; 0.50 s; 0.15 s raised-cosine fade-out; 16-bit with triangular dither.
- Measured: peak -5.93 dBFS, RMS -32.25 dBFS (first 100 ms -25.31 dBFS), 96,044 bytes.
- SHA-256: `88f49f46ede6fb99b3b1f19b4c3b94562360c365ebbc9c46680c8f2150c7221e`

### `rim.wav`

Snare cross-stick (rim click), velocity layer 14 of 16 (MIDI 104-111).


- Source: Virtuosity Drums, commit `9f04cf9a734527edfbb0a4eee1f674e45bbf71bc`, CC0-1.0.
- Original paths (same take, three microphones):
  - `Samples/oh/snare/oh_snare_crossstick_vl14.flac` (overheads, stereo)
  - `Samples/kickmic/snare/kickmic_snare_crossstick_vl14.flac` (kick close, mono)
  - `Samples/snaremic/snare/snaremic_snare_crossstick_vl14.flac` (snare close, mono)
- Processing: trimmed to 2.35 ms into the source (onset 4.35 ms, 2 ms pre-roll kept); gain +0.0 dB; 0.50 s; 0.15 s raised-cosine fade-out; 16-bit with triangular dither.
- Measured: peak -6.82 dBFS, RMS -34.77 dBFS (first 100 ms -27.81 dBFS), 96,044 bytes.
- SHA-256: `f2fbbf48091780af795c27514e2d27d053b12d431a5ec1a74d251aeca1f1381e`

### `hat.wav`

Closed hi-hat, velocity layer 3 of 4 (MIDI 64-95), round robin 1.


- Source: Virtuosity Drums, commit `9f04cf9a734527edfbb0a4eee1f674e45bbf71bc`, CC0-1.0.
- Original paths (same take, three microphones):
  - `Samples/oh/hh/oh_hh_closed_vl3_rr1.flac` (overheads, stereo)
  - `Samples/kickmic/hh/kickmic_hh_closed_vl3_rr1.flac` (kick close, mono)
  - `Samples/snaremic/hh/snaremic_hh_closed_vl3_rr1.flac` (snare close, mono)
- Processing: trimmed to 1.98 ms into the source (onset 3.98 ms, 2 ms pre-roll kept); gain +6.0 dB; 0.35 s; 0.10 s raised-cosine fade-out; 16-bit with triangular dither.
- Measured: peak -12.15 dBFS, RMS -43.57 dBFS (first 100 ms -38.18 dBFS), 67,244 bytes.
- SHA-256: `e7430834a03db13d26d2837d0337857ec4e141e9f8ac4aee70e2271e9128f586`

### `open-hat.wav`

Open hi-hat, velocity layer 3 of 4 (MIDI 64-95), round robin 1.


- Source: Virtuosity Drums, commit `9f04cf9a734527edfbb0a4eee1f674e45bbf71bc`, CC0-1.0.
- Original paths (same take, three microphones):
  - `Samples/oh/hh/oh_hh_open_vl3_rr1.flac` (overheads, stereo)
  - `Samples/kickmic/hh/kickmic_hh_open_vl3_rr1.flac` (kick close, mono)
  - `Samples/snaremic/hh/snaremic_hh_open_vl3_rr1.flac` (snare close, mono)
- Processing: trimmed to 2.27 ms into the source (onset 4.27 ms, 2 ms pre-roll kept); gain +5.0 dB; 2.60 s; 0.60 s raised-cosine fade-out; 16-bit with triangular dither.
- Measured: peak -9.54 dBFS, RMS -45.12 dBFS (first 100 ms -34.33 dBFS), 499,244 bytes.
- SHA-256: `03288a9e98e5a63d4ddd8a39ad496e48fb80be877640ff6d443b17fe65dd8bac`

### `tom-high.wav`

High tom center hit, velocity layer 14 of 16 (MIDI 104-111). Measured fundamental about 182 Hz.


- Source: Virtuosity Drums, commit `9f04cf9a734527edfbb0a4eee1f674e45bbf71bc`, CC0-1.0.
- Original paths (same take, three microphones):
  - `Samples/oh/htom/oh_htom_center_vl14.flac` (overheads, stereo)
  - `Samples/kickmic/htom/kickmic_htom_center_vl14.flac` (kick close, mono)
  - `Samples/snaremic/htom/snaremic_htom_center_vl14.flac` (snare close, mono)
- Processing: trimmed to 1.92 ms into the source (onset 3.92 ms, 2 ms pre-roll kept); gain +1.5 dB; 1.10 s; 0.25 s raised-cosine fade-out; 16-bit with triangular dither.
- Measured: peak -4.94 dBFS, RMS -24.48 dBFS (first 100 ms -14.78 dBFS), 211,244 bytes.
- SHA-256: `5fe4c8b56475d7af46c8b1d378e05b16021a78b5914a665dc0129105738b1455`

### `tom-mid.wav`

Derived, not a separate recording: the source kit has two toms, so this is the high tom above varispeeded down 4 semitones (FFmpeg `asetrate=38097.63,aresample=48000`, so pitch and decay move together, as a larger drum would). Measured fundamental about 144 Hz, midway in log frequency between the high (about 182 Hz) and low (about 114 Hz) toms.


- Source: Virtuosity Drums, commit `9f04cf9a734527edfbb0a4eee1f674e45bbf71bc`, CC0-1.0.
- Original paths (same take, three microphones):
  - `Samples/oh/htom/oh_htom_center_vl14.flac` (overheads, stereo)
  - `Samples/kickmic/htom/kickmic_htom_center_vl14.flac` (kick close, mono)
  - `Samples/snaremic/htom/snaremic_htom_center_vl14.flac` (snare close, mono)
- Processing: trimmed to 2.92 ms into the source (onset 4.92 ms, 2 ms pre-roll kept); gain +1.5 dB; 1.35 s; 0.30 s raised-cosine fade-out; 16-bit with triangular dither.
- Measured: peak -4.94 dBFS, RMS -24.36 dBFS (first 100 ms -14.25 dBFS), 259,244 bytes.
- SHA-256: `422740fc6ae2e737220bd7f2f72d5131c99aaabb10bbd93337059d137fdee233`

### `tom-low.wav`

Low tom center hit, velocity layer 14 of 16 (MIDI 104-111). Measured fundamental about 114 Hz.


- Source: Virtuosity Drums, commit `9f04cf9a734527edfbb0a4eee1f674e45bbf71bc`, CC0-1.0.
- Original paths (same take, three microphones):
  - `Samples/oh/ltom/oh_ltom_center_vl14.flac` (overheads, stereo)
  - `Samples/kickmic/ltom/kickmic_ltom_center_vl14.flac` (kick close, mono)
  - `Samples/snaremic/ltom/snaremic_ltom_center_vl14.flac` (snare close, mono)
- Processing: trimmed to 3.00 ms into the source (onset 5.00 ms, 2 ms pre-roll kept); gain +1.5 dB; 1.90 s; 0.40 s raised-cosine fade-out; 16-bit with triangular dither.
- Measured: peak -4.36 dBFS, RMS -30.13 dBFS (first 100 ms -18.52 dBFS), 364,844 bytes.
- SHA-256: `78982463fad6fd22eb7078210a5d73eb7a45ec85bd55ca54ea5c6fe307336cf0`

### `crash.wav`

Crash cymbal, velocity layer 3 of 3 (MIDI 86-127), round robin 1.


- Source: Virtuosity Drums, commit `9f04cf9a734527edfbb0a4eee1f674e45bbf71bc`, CC0-1.0.
- Original paths (same take, three microphones):
  - `Samples/oh/crash/oh_crash_crash_vl3_rr1.flac` (overheads, stereo)
  - `Samples/kickmic/crash/kickmic_crash_crash_vl3_rr1.flac` (kick close, mono)
  - `Samples/snaremic/crash/snaremic_crash_crash_vl3_rr1.flac` (snare close, mono)
- Processing: trimmed to 2.23 ms into the source (onset 4.23 ms, 2 ms pre-roll kept); gain +6.0 dB; 5.00 s; 0.90 s raised-cosine fade-out; 16-bit with triangular dither.
- Measured: peak -8.49 dBFS, RMS -31.03 dBFS (first 100 ms -23.26 dBFS), 960,044 bytes.
- SHA-256: `55231bc0fa400185212f772c5f20a2c79574b400571fd811a3d2c15fb238cf3a`

### `ride.wav`

Ride cymbal bow, velocity layer 3 of 3 (MIDI 86-127), round robin 1. The softer layer was measured too and was mostly stick ping with almost no wash, so the harder layer is used and level is set by gain.


- Source: Virtuosity Drums, commit `9f04cf9a734527edfbb0a4eee1f674e45bbf71bc`, CC0-1.0.
- Original paths (same take, three microphones):
  - `Samples/oh/ride/oh_ride_ride_vl3_rr1.flac` (overheads, stereo)
  - `Samples/kickmic/ride/kickmic_ride_ride_vl3_rr1.flac` (kick close, mono)
  - `Samples/snaremic/ride/snaremic_ride_ride_vl3_rr1.flac` (snare close, mono)
- Processing: trimmed to 2.35 ms into the source (onset 4.35 ms, 2 ms pre-roll kept); gain +1.0 dB; 2.40 s; 0.60 s raised-cosine fade-out; 16-bit with triangular dither.
- Measured: peak -9.93 dBFS, RMS -48.05 dBFS (first 100 ms -36.67 dBFS), 460,844 bytes.
- SHA-256: `9fcdce3f4ee280cfc0d203efea9fdc05831fb14eb472cf0e680fb716c7bcda25`

### `shaker.wav`

Large shaker, single hit, round robin 1, mid position. Source is 44.1 kHz and was resampled to 48 kHz with FFmpeg.


- Source: VCSL, commit `c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e`, CC0-1.0.
- Original path: `Idiophones/Struck Idiophones/Shaker, Large/LShaker_Hit_rr1_Mid.wav`
- Processing: head not trimmed (the hit is at the start of the source); gain -2.0 dB; 0.50 s; 0.15 s raised-cosine fade-out; 16-bit with triangular dither.
- Measured: peak -14.60 dBFS, RMS -38.59 dBFS (first 100 ms -31.82 dBFS), 96,044 bytes.
- SHA-256: `a4e9f7777f53dd911fc0523c09594017d02e93632203a4f95d68ea13eaac8d27`

## Known limits

- One velocity layer and one round robin per sound, by design for a
  small static web app. Repeated identical hits, especially the
  closed hat and ride, can sound mechanical in a way a multi-layer
  library would not; velocity variation in the pattern is the
  mitigation the format already has.
- A jazz house kit in a live room: the kick fundamental measures
  about 83 Hz and the drums ring more than a damped studio pop kit.
  That is the character of the only clean CC0 kit found, and it is
  stated here so nobody mistakes it for a processing defect.
- The mid tom is a varispeeded high tom, so its stick attack and room
  are the high tom's, slowed. The clap is an ensemble take, so it has
  the natural spread of several hands over roughly 50 ms rather than
  one sample-accurate transient.
- Levels were set by measurement against the recorded balance, not
  by a listening test in a finished mix. If audition moves a gain,
  change the number here in the same change.
