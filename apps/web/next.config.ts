import type { NextConfig } from 'next';

/**
 * Next.js configuration: a fully static export.
 *
 * Kvadrat ships as a static page first (Cloudflare Pages, and GitHub Pages
 * for forks), so there are no API routes, Server Actions, middleware, or
 * runtime image optimization. See docs/adr/0007-static-first-electron-later-via-ports.md.
 */
const nextConfig: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
  transpilePackages: ['@kvadrat/audio-core', '@kvadrat/domain', '@kvadrat/project-format'],
};

export default nextConfig;
