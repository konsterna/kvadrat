import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { NextConfig } from 'next';

/**
 * Next.js configuration: a fully static export.
 *
 * Kvadrat ships as a static page first (Cloudflare Pages, and GitHub Pages
 * for forks), so there are no API routes, Server Actions, middleware, or
 * runtime image optimization. See docs/adr/0007-static-first-electron-later-via-ports.md.
 */

/**
 * The commit this build is made from, read from the checkout's own
 * `.git` where one stands: the hash `HEAD` names, following the ref
 * where `HEAD` is one. A tree exported without its `.git`, or a
 * `.git` in a shape this does not read, states nothing, and the page
 * then calls its build `dev` (see `src/state/version.ts`) rather
 * than guessing. An explicit `NEXT_PUBLIC_KVADRAT_REVISION` in the
 * environment always wins over this, because CI knows the commit it
 * checked out better than a directory does.
 *
 * @returns The full hash, or undefined where none can be read.
 */
const revisionFromCheckout = (): string | undefined => {
  try {
    const gitDirectory = join(process.cwd(), '..', '..', '.git');
    const head = readFileSync(join(gitDirectory, 'HEAD'), 'utf8').trim();
    return head.startsWith('ref: ')
      ? readFileSync(join(gitDirectory, head.slice('ref: '.length)), 'utf8').trim()
      : head;
  } catch {
    return undefined;
  }
};

/** The revision the build states to the page, where one is known. */
const buildRevision =
  process.env['NEXT_PUBLIC_KVADRAT_REVISION'] ?? revisionFromCheckout();

const nextConfig: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
  transpilePackages: ['@kvadrat/audio-core', '@kvadrat/domain', '@kvadrat/project-format'],
  ...(buildRevision === undefined
    ? {}
    : { env: { NEXT_PUBLIC_KVADRAT_REVISION: buildRevision } }),
};

export default nextConfig;
