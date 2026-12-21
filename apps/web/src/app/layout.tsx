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
 */
export const metadata: Metadata = {
  title: 'Kvadrat',
  description:
    'Kvadrat is an 8-track chiptune DAW in the browser: sounds, clips, sections, and song, with a validated JSON format for AI composition.',
  applicationName: 'Kvadrat',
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
