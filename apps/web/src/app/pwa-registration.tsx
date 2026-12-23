'use client';

import { useEffect, useState } from 'react';

import styles from './pwa-registration.module.css';

/**
 * The service worker's page side (ADR 0037): register it, ask after an
 * update, and offer the reload when one stands waiting.
 *
 * A leaf of its own, holding no project state and knowing no song. It
 * stands down whole outside production - a worker cached over a dev
 * server serves yesterday's page to today's debugging - and where the
 * platform has no service worker or no secure context, which is the
 * same plain HTTP the AudioWorklet already refuses in words. A refused
 * registration is not an error surface: the page is the page, online,
 * exactly as it was before this file, and a status line about a cache
 * would be the instrument narrating its plumbing.
 *
 * The update never takes the page. A new release installs whole,
 * waits, and is offered here; Reload hands over and reloads, Later
 * leaves the standing release working until every tab closes, when
 * the browser activates the waiting one itself. Edits autosave as they
 * are made, in localStorage no cache can reach, so the reload loses
 * the undo history and the playhead and not the song - which is why
 * it is offered and never done unasked. The worker's one exception
 * (ADR 0037, addendum) stands outside this file: a standing shell
 * kept redirected opens no page for this banner to stand in, so that
 * install takes over alone, and this leaf neither knows nor needs to.
 */

/**
 * What the banner may stand in: nothing, a worker waiting to be let
 * in, or that offer declined for this page.
 */
type Standing =
  | { readonly kind: 'quiet' }
  | { readonly kind: 'waiting'; readonly worker: ServiceWorker }
  | { readonly kind: 'declined' };

/**
 * Registering, and watching for the worker after this one. The update
 * check is asked for plainly rather than left to the browser's own
 * schedule, and the worker script is fetched past the HTTP cache, so
 * a host that caches `sw.js` generously cannot hold a release back for
 * a day. A worker already waiting when the page opens - installed by
 * an earlier tab, declined there - is offered again here, because a
 * new page is a new decision.
 */
const watch = async (offer: (worker: ServiceWorker) => void): Promise<void> => {
  const registration = await navigator.serviceWorker.register(
    new URL('sw.js', document.baseURI),
    { updateViaCache: 'none' },
  );
  if (registration.waiting !== null && navigator.serviceWorker.controller !== null) {
    offer(registration.waiting);
  }
  registration.addEventListener('updatefound', () => {
    const installing = registration.installing;
    if (installing === null) {
      return;
    }
    installing.addEventListener('statechange', () => {
      // Installed beside a standing controller is an update waiting.
      // Installed with no controller is the first worker, which
      // activates itself and is nobody's decision.
      if (installing.state === 'installed' && navigator.serviceWorker.controller !== null) {
        offer(installing);
      }
    });
  });
  // Offline, the check refuses, and rightly: the standing release is
  // the whole point, and there is nothing to tell a person about it.
  await registration.update().catch(() => undefined);
  // A page left open across a release would otherwise never hear of
  // it: the browser's own schedule is a day, and the check above runs
  // once, at the page's birth. So the page asks again whenever it
  // comes back to the eye - a tab shown again, a window focused.
  // Those are a person's events, on a person's timescale, and the
  // browser coalesces update checks of its own; no page-side
  // throttle stands between them and the ask. A waiting worker found
  // this way is offered by the same updatefound path as one found at
  // birth (ADR 0037, 2026-12-24 addendum).
  /** One re-check, asked of the registration whole. */
  const askAgain = (): void => {
    void registration.update().catch(() => undefined);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      askAgain();
    }
  });
  window.addEventListener('focus', askAgain);
};

/**
 * The registration leaf, and the one banner it may show: docked at the
 * foot of the window, over the work and under a dialog, real buttons,
 * no timer and no dismissal by anything but a press.
 */
export const PwaRegistration = () => {
  const [standing, setStanding] = useState<Standing>({ kind: 'quiet' });

  useEffect(() => {
    if (
      process.env.NODE_ENV !== 'production' ||
      !window.isSecureContext ||
      !('serviceWorker' in navigator)
    ) {
      return;
    }
    void watch((worker) => {
      setStanding((current) =>
        current.kind === 'declined' ? current : { kind: 'waiting', worker },
      );
    }).catch(() => undefined);
  }, []);

  if (standing.kind !== 'waiting') {
    return null;
  }
  const { worker } = standing;
  return (
    <div className={styles['banner']} role="status">
      <span>A new version of Kvadrat is ready. Your song is autosaved.</span>
      <button
        type="button"
        className={styles['reload']}
        onClick={() => {
          navigator.serviceWorker.addEventListener(
            'controllerchange',
            () => {
              window.location.reload();
            },
            { once: true },
          );
          worker.postMessage({ kind: 'skip-waiting' });
        }}
      >
        Reload
      </button>
      <button
        type="button"
        className={styles['later']}
        onClick={() => {
          setStanding({ kind: 'declined' });
        }}
      >
        Later
      </button>
    </div>
  );
};
