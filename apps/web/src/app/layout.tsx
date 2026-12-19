import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import './globals.css';

/**
 * Page metadata for the static export.
 */
export const metadata: Metadata = {
  title: 'Kvadrat',
  description:
    'Kvadrat is a planned 8-track chiptune DAW in the browser: arrangement, loop machine, and rhythm machine, with a validated JSON format for AI composition.',
};

/**
 * Root layout: one static document, English, no client JavaScript of its
 * own. Interactive surfaces arrive with the sequencer milestones.
 *
 * @param props - The page to render inside the document body.
 * @returns The document element.
 */
const RootLayout = (props: { readonly children: ReactNode }) => (
  <html lang="en">
    <body>{props.children}</body>
  </html>
);

export default RootLayout;
