import {
  ACOUSTIC_KIT_ASSETS,
  acousticKitFromBytes,
  renderAcousticKitError,
} from '@kvadrat/audio-core/acoustic-kit';
import type { AcousticKitBytes } from '@kvadrat/audio-core/acoustic-kit';
import { parseSampleRate } from '@kvadrat/audio-core/dsp-options';
import { FACTORY_PRESETS } from '@kvadrat/audio-core/factory-presets';
import type { RenderPlan } from '@kvadrat/audio-core/plan';
import { compilePlan, defaultPlanOptions } from '@kvadrat/audio-core/plan';
import type { WorkletCommand, WorkletEvent } from '@kvadrat/audio-core/protocol';
import { parsePlanRevision } from '@kvadrat/audio-core/protocol';
import { sampleToTicks } from '@kvadrat/audio-core/timing';
import { barTicks, beatTicks } from '@kvadrat/domain/music';
import type { Project } from '@kvadrat/domain/project';
import { songBars } from '@kvadrat/domain/timeline';
import { createFactoryPresetCatalog } from '@kvadrat/project-format/factory-catalog';
import { parseJsonSongBytes } from '@kvadrat/project-format/json-song';
import { renderSongErrors } from '@kvadrat/project-format/song-errors';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';

import type { AudioEnvironment } from './audio-support';
import { checkAudioSupport, renderAudioSupportError } from './audio-support';
import { formatPosition } from './display';

/**
 * The page side of the audio shell: one `AudioContext`, one worklet
 * node, the example song fetched as the JSON a composer would write
 * and parsed by the same pure parser the CLI runs, the sampled kit
 * fetched and assembled by the core's own contract, and a plan
 * compiled at the context's rate and sent whole. It lives outside
 * React by standing rule; React hears coarse state, and the position
 * counter is written directly per frame, never through React state.
 * ADR 0017 states the mutable handles this shell may hold.
 */

/** What the screen may state about the song, once it has loaded. */
export type SongSummary = {
  readonly title: string;
  readonly tempo: number;
  readonly bars: number;
  readonly kit: string;
};

/**
 * The coarse state React renders: loading the song, standing ready
 * or playing, or failed in words a person can act on. The position
 * is not here, on purpose.
 */
export type PlayerStatus =
  | { readonly kind: 'loading' }
  | { readonly kind: 'stopped'; readonly song: SongSummary }
  | { readonly kind: 'playing'; readonly song: SongSummary }
  | { readonly kind: 'failed'; readonly message: string };

/**
 * The player a screen holds: load the song, play, stop, and hand
 * over the element the position counter is written into.
 */
export type Player = {
  readonly load: () => Promise<void>;
  readonly play: () => Promise<void>;
  readonly stop: () => void;
  readonly bindPosition: (element: HTMLElement) => () => void;
};

/**
 * The processor name `worklet.ts` registers. Stated on both sides,
 * because the two are bundled apart and a shared import would carry
 * the worklet's globals into the page.
 */
const PROCESSOR_NAME = 'kvadrat-engine';

/**
 * A generated asset beside the page, stated relative to it so the
 * static export works on plain hosting and under a fork's subpath
 * alike. The build places these files; see `scripts/prepare-web.mts`.
 */
const assetUrl = (path: string): string => new URL(path, document.baseURI).href;

/**
 * This page as playback finds it, observed without constructing
 * anything: a worklet is stated on the context's prototype and its
 * node beside it, or neither stands and the support check names
 * why. An insecure context carries the first shape without the
 * second, which is the defect this observation exists for.
 */
const observedEnvironment = (): AudioEnvironment => ({
  protocol: window.location.protocol,
  origin: window.location.origin,
  contextSecurity: window.isSecureContext ? 'secure' : 'insecure',
  webAudio:
    typeof AudioContext === 'undefined'
      ? 'absent'
      : 'audioWorklet' in AudioContext.prototype && typeof AudioWorkletNode !== 'undefined'
        ? 'with-worklet'
        : 'without-worklet',
});

/** One file fetched whole, or the refusal naming it and its status. */
const fetchBytes = async (path: string): Promise<E.Either<string, Uint8Array>> => {
  try {
    const response = await fetch(assetUrl(path));
    return response.ok
      ? E.right(new Uint8Array(await response.arrayBuffer()))
      : E.left(`${path}: ${String(response.status)}`);
  } catch (error) {
    return E.left(`${path}: ${error instanceof Error ? error.message : String(error)}`);
  }
};

/** The example song, parsed through the public JSON format. */
const loadSong = async (): Promise<E.Either<string, Project>> => {
  const bytes = await fetchBytes('example/neon-commute.json');
  if (E.isLeft(bytes)) {
    return bytes;
  }
  const catalog = createFactoryPresetCatalog(FACTORY_PRESETS);
  if (E.isLeft(catalog)) {
    return E.left(`factory presets: ${catalog.left.kind}`);
  }
  const project = parseJsonSongBytes(catalog.right, bytes.right);
  return E.isLeft(project) ? E.left(renderSongErrors(project.left)) : E.right(project.right);
};

/**
 * The sampled kit's bytes, every asset the core names. A file that
 * did not arrive is absent rather than fatal here, so the core's
 * assembly names every missing sample at once.
 */
const loadKitBytes = async (): Promise<AcousticKitBytes> => {
  const fetched = await Promise.all(
    ACOUSTIC_KIT_ASSETS.map(async (asset) => ({
      sound: asset.sound,
      bytes: await fetchBytes(`samples/acoustic-kit/${asset.fileName}`),
    })),
  );
  return Object.fromEntries(
    fetched.flatMap((entry) => (E.isRight(entry.bytes) ? [[entry.sound, entry.bytes.right]] : [])),
  );
};

/** The summary a screen states for a loaded project. */
const summaryOf = (project: Project): SongSummary => ({
  title: project.title,
  tempo: project.tempo,
  bars: songBars(project),
  kit: project.drumKit,
});

/**
 * Creates the player. Audio starts only in {@link Player.play}, which
 * a screen calls from a user gesture; loading the song touches no
 * audio API. The context and node stand for the page's life once
 * made, and stop is a transport command, not a torn-down graph.
 */
export const createPlayer = (onStatus: (status: PlayerStatus) => void): Player => {
  let project: Project | undefined;
  let context: AudioContext | undefined;
  let node: AudioWorkletNode | undefined;
  let plan: RenderPlan | undefined;
  let report: Extract<WorkletEvent, { readonly kind: 'position' }> | undefined;
  let playing = false;

  /** Posts one typed command to the audio thread, where one stands. */
  const send = (command: WorkletCommand): void => {
    node?.port.postMessage(command);
  };

  /** The coarse status the screen should now state. */
  const announce = (): void => {
    if (project !== undefined) {
      onStatus({ kind: playing ? 'playing' : 'stopped', song: summaryOf(project) });
    }
  };

  /**
   * Builds the graph once: context, worklet module, node, the kit,
   * then the plan compiled at the context's own rate. Every refusal
   * is the core's words or the file that did not arrive.
   */
  const ensureGraph = async (song: Project): Promise<E.Either<string, 'ready'>> => {
    if (node !== undefined && context !== undefined) {
      await context.resume();
      return E.right('ready');
    }
    const support = checkAudioSupport(observedEnvironment());
    if (E.isLeft(support)) {
      return E.left(renderAudioSupportError(support.left));
    }
    const made = new AudioContext({ latencyHint: 'interactive' });
    context = made;
    const rate = parseSampleRate(made.sampleRate);
    if (E.isLeft(rate)) {
      return E.left(`sample rate ${String(made.sampleRate)}: ${rate.left.kind}`);
    }
    const compiled = compilePlan(song, defaultPlanOptions(rate.right));
    if (E.isLeft(compiled)) {
      return E.left(`plan: ${compiled.left.kind}`);
    }
    plan = compiled.right;
    const kit = acousticKitFromBytes(await loadKitBytes());
    if (song.drumKit === 'acoustic' && E.isLeft(kit)) {
      return E.left(kit.left.map(renderAcousticKitError).join('; '));
    }
    await made.audioWorklet.addModule(assetUrl('worklet/kvadrat-worklet.js'));
    const madeNode = new AudioWorkletNode(made, PROCESSOR_NAME, {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    node = madeNode;
    madeNode.port.onmessage = (event: MessageEvent<WorkletEvent>) => {
      const message = event.data;
      switch (message.kind) {
        case 'position':
          report = message;
          if (playing !== (message.transport.kind === 'playing')) {
            playing = message.transport.kind === 'playing';
            announce();
          }
          break;
        case 'ended':
          playing = false;
          announce();
          break;
        case 'refused':
          playing = false;
          onStatus({ kind: 'failed', message: `audio: ${message.error.kind}` });
          break;
        case 'ready':
        case 'plan-applied':
          break;
      }
    };
    madeNode.connect(made.destination);
    send({ kind: 'set-acoustic-kit', kit: E.isRight(kit) ? O.some(kit.right) : O.none });
    const revision = parsePlanRevision(0);
    if (E.isLeft(revision)) {
      return E.left('plan revision 0 was refused');
    }
    send({ kind: 'set-plan', revision: revision.right, plan: compiled.right });
    await made.resume();
    return E.right('ready');
  };

  return {
    load: async () => {
      onStatus({ kind: 'loading' });
      const song = await loadSong();
      if (E.isLeft(song)) {
        onStatus({ kind: 'failed', message: song.left });
        return;
      }
      project = song.right;
      announce();
    },
    play: async () => {
      if (project === undefined) {
        return;
      }
      try {
        const ready = await ensureGraph(project);
        if (E.isLeft(ready)) {
          onStatus({ kind: 'failed', message: ready.left });
          return;
        }
      } catch (error) {
        onStatus({
          kind: 'failed',
          message: error instanceof Error ? error.message : String(error),
        });
        return;
      }
      send({ kind: 'transport', command: { kind: 'play' } });
    },
    stop: () => {
      send({ kind: 'transport', command: { kind: 'stop' } });
    },
    bindPosition: (element) => {
      let frame = 0;
      /** One counter write: the last report, interpolated on the context clock. */
      const draw = (): void => {
        if (project !== undefined) {
          const tick =
            report === undefined || plan === undefined || context === undefined
              ? 0
              : report.transport.kind === 'playing'
                ? report.tick +
                  sampleToTicks(
                    context.currentTime * context.sampleRate - report.contextFrame,
                    plan.tempo,
                    plan.sampleRate,
                  )
                : report.tick;
          element.textContent = formatPosition(
            tick,
            barTicks(project.timeSignature),
            beatTicks(project.timeSignature),
            songBars(project),
          );
        }
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
      return () => {
        cancelAnimationFrame(frame);
      };
    },
  };
};
