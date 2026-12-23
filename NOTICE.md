# Notices

Kvadrat is copyright (c) 2026 konsterna and is licensed under the
MIT License; see [LICENSE](LICENSE). The two demo songs are MIT
like the code.

This file names the third-party material that ships inside the
distributed build — library code compiled into the static site, and
the sampled recordings — with the notices those licenses ask to
accompany copies. Development-only tooling is not distributed and
is not listed.

## Bundled libraries

The following libraries are compiled into the shipped static
bundle. Each is used under the license named beside it; the full
MIT and ISC texts follow the list, each reproduced once.

- React and React DOM — MIT License. Copyright (c) Meta Platforms,
  Inc. and affiliates.
- Next.js — MIT License. Copyright (c) Vercel, Inc.
- Radix UI primitives (dialog, menubar, tabs, tooltip) — MIT
  License. Copyright (c) WorkOS.
- fp-ts — MIT License. Copyright (c) 2017-present Giulio Canti.
- Lucide (lucide-react) — ISC License. Copyright (c) Lucide Icons
  and Contributors. Some Lucide icons derive from the Feather
  project (MIT License, copyright (c) 2013-present Cole Bemis);
  the derived set is listed in the Lucide package's own license
  file.

### MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### ISC License

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

## Sampled recordings

The acoustic drum kit's recordings are not MIT and are not
relicensed: every source recording is dedicated to the public
domain under CC0 1.0 Universal (CC0-1.0,
<https://creativecommons.org/publicdomain/zero/1.0/>), which
requires no credit, including in music made with Kvadrat. The
credits here are courtesy.

- Virtuosity Drums, performed by Austin McMahon and released by
  Versilian Studios: <https://github.com/sfzinstruments/virtuosity_drums>,
  pinned commit `9f04cf9a734527edfbb0a4eee1f674e45bbf71bc`.
- VCSL (Versilian Community Sample Library) by Versilian Studios
  LLC: <https://github.com/sgossner/VCSL>, pinned commit
  `c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e`.

The detailed manifest — per-sample provenance, processing, and
checksums — is
[packages/audio-core/assets/acoustic-kit/README.md](packages/audio-core/assets/acoustic-kit/README.md),
which stays the canonical record; this section mirrors its license
statement only.
