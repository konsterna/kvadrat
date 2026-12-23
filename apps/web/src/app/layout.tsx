import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import './globals.css';
import { PwaRegistration } from './pwa-registration';

/**
 * Page metadata for the static export, installability included
 * (ADR 0037).
 *
 * The manifest is a plain file in `public/`, not a `manifest.ts` the
 * framework renders: nothing in it is computed, the static export
 * copies it beside the document where the service worker's precache
 * finds it by walking the directory, and a fork on plain hosting can
 * read and edit the file its visitors actually fetch. Its addresses,
 * and the two stated here, stand relative to the document, as the
 * worklet, demo, and sample fetches do.
 *
 * Stating any icon here stands the file convention down whole -
 * checked in a built export, where the favicon link vanished beside
 * the touch icon - so the favicon beside this layout is named again
 * by the address the export already writes it to, with the touch icon
 * iOS takes instead of the manifest's.
 *
 * The one absolute address the page states is the link-preview
 * origin below. Open Graph and Twitter cards are read by other
 * sites' crawlers, which take no relative address for the page or
 * its image, so those two fields alone are absolute - the manifest,
 * the icons, and every fetch the page itself makes stay relative to
 * the document, as they must for a fork on plain hosting. The image
 * is the repository's social preview, copied beside the document by
 * the prepare step from its committed home in `docs/assets/`. The
 * origin is the preview deployment's; the custom domain (issue #52)
 * changes this one constant and nothing else.
 */

/** The origin link previews name, absolute because crawlers take nothing else. */
const LINK_PREVIEW_ORIGIN = 'https://kvadrat-5fo.pages.dev';

/** What the page is, in one sentence, stated once for every reader of it. */
const DESCRIPTION =
  'Kvadrat is an 8-track chiptune DAW in the browser: sounds, clips, sections, and song, with a validated JSON format for AI composition.';

export const metadata: Metadata = {
  title: 'Kvadrat',
  description: DESCRIPTION,
  applicationName: 'Kvadrat',
  openGraph: {
    title: 'Kvadrat',
    description: DESCRIPTION,
    type: 'website',
    url: `${LINK_PREVIEW_ORIGIN}/`,
    images: [
      {
        url: `${LINK_PREVIEW_ORIGIN}/social-preview.png`,
        width: 1280,
        height: 640,
        alt: 'An illustration, not a screenshot: an 8-track song timeline in Kvadrat whose chorus section appears twice.',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Kvadrat',
    description: DESCRIPTION,
    images: [`${LINK_PREVIEW_ORIGIN}/social-preview.png`],
  },
  manifest: 'manifest.webmanifest',
  icons: {
    icon: [{ url: 'icon.svg', type: 'image/svg+xml' }],
    apple: [{ url: 'icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    title: 'Kvadrat',
    statusBarStyle: 'black-translucent',
  },
};

/**
 * The window, stated rather than inherited. `viewportFit: 'cover'` is
 * what lets the page under a notch and a home indicator at all, and
 * without it the safe-area insets the shell pads by stand at zero on
 * iOS and the padding does nothing (ADR 0036); with it, the insets are
 * the platform's own numbers and the shell keeps its controls clear.
 * No maximum scale and no `userScalable: false`: a timeline a person
 * may not pinch is an accessibility refusal, whatever an instrument
 * would prefer. The theme color is the panel token, so an installed
 * window and a browser's chrome stand in the page's own ground rather
 * than in the red, which is an accent and not a surface.
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#16161a',
};

/**
 * Root layout: one static document, English. Its one client leaf is
 * the service worker's registration (ADR 0037), which stands down
 * outside production and holds no project state; the instrument
 * arrives as the page.
 *
 * @param props - The page to render inside the document body.
 * @returns The document element.
 */
const RootLayout = (props: { readonly children: ReactNode }) => (
  <html lang="en">
    <body>
      {props.children}
      <PwaRegistration />
    </body>
  </html>
);

export default RootLayout;
