import {
  ACOUSTIC_KIT_ASSETS,
  acousticKitFromBytes,
  renderAcousticKitError,
} from '@kvadrat/audio-core/acoustic-kit';
import type { AcousticKitBytes } from '@kvadrat/audio-core/acoustic-kit';
import type { HeldNoteId } from '@kvadrat/audio-core/audition';
import type { SampleRate } from '@kvadrat/audio-core/dsp-options';
import { parseSampleRate } from '@kvadrat/audio-core/dsp-options';
import type { DrumChannels, DrumKitDefinition } from '@kvadrat/audio-core/drums';
import { electronicKit } from '@kvadrat/audio-core/drums';
import { FACTORY_PRESETS } from '@kvadrat/audio-core/factory-presets';
import type { LoopEngineCommand, LoopPosition } from '@kvadrat/audio-core/loop-engine';
import type { LoopPlan } from '@kvadrat/audio-core/loop-plan';
import { compileLoopPlan, defaultLoopPlanOptions } from '@kvadrat/audio-core/loop-plan';
import type { RenderPlan } from '@kvadrat/audio-core/plan';
import { compilePlan, defaultPlanOptions } from '@kvadrat/audio-core/plan';
import type { PlanRevision, WorkletCommand, WorkletEvent } from '@kvadrat/audio-core/protocol';
import { parsePlanRevision } from '@kvadrat/audio-core/protocol';
import { defaultRenderOptions, renderProject } from '@kvadrat/audio-core/render';
import { sampleToTicks, tickToSample } from '@kvadrat/audio-core/timing';
import type { LoopSetting, Transport, TransportError } from '@kvadrat/audio-core/transport';
import type { DrumKit, DrumSound } from '@kvadrat/domain/music';
import { barTicks, beatTicks } from '@kvadrat/domain/music';
import type { Preset } from '@kvadrat/domain/preset';
import type { Pitch, Tick, Velocity } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import { songBars, songTicks } from '@kvadrat/domain/timeline';
import { createFactoryPresetCatalog } from '@kvadrat/project-format/factory-catalog';
import { parseJsonSongBytes } from '@kvadrat/project-format/json-song';
import { renderSongErrors } from '@kvadrat/project-format/song-errors';
import * as E from 'fp-ts/lib/Either.js';
import * as O from 'fp-ts/lib/Option.js';
import type { Option } from 'fp-ts/lib/Option.js';

import type { AudioEnvironment } from './audio-support';
import { checkAudioSupport, renderAudioSupportError } from './audio-support';
import { AUDITION_GAIN, auditionSamples, drumAuditionChannels } from './audition';
import type { ClipAudition } from './clip-audition';
import type { LoopBarProgress } from '../loop/grid';
import { formatLoopCounter, loopBarProgress } from '../loop/grid';
import type { DemoSong } from '../state/demos';
import { formatPosition } from './display';
import { cueTickInside } from '../editing/drag';

/**
 * The page side of the audio shell: one `AudioContext`, one worklet
 * node, a demo song fetched as the JSON a composer would write
 * and parsed by the same pure parser the CLI runs, the sampled kit
 * fetched and assembled by the core's own contract, and a plan
 * compiled at the context's rate and sent whole. It lives outside
 * React by standing rule; React hears coarse state, and the position
 * counter is written directly per frame, never through React state.
 * ADR 0017 states the mutable handles this shell may hold.
 *
 * One mode stands at a time, held here and nowhere else on this side
 * of the thread (ADR 0024): a project revision compiles and travels
 * as the plan of the mode standing, so editing in loop mode is an
 * edit waiting for the next bar and never a quiet exit, and entering
 * or leaving loop mode is the other plan sent whole, stopped, as the
 * protocol states it. One revision count covers both.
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
  | { readonly kind: 'paused'; readonly song: SongSummary }
  | { readonly kind: 'failed'; readonly message: string };

/**
 * What revising the project did: stored, because no audio graph
 * stands yet and the plan compiles when one is made; or sent whole
 * under a new revision, to take effect at the next block boundary
 * by the engine's rule (position kept in ticks, sounding voices
 * finishing, events behind the playhead not retriggered).
 */
export type ProjectRevision =
  | { readonly kind: 'stored' }
  | { readonly kind: 'sent'; readonly revision: PlanRevision };

/** Why a seek or loop was refused: the transport's data, or no song yet. */
export type PlayerTransportError = TransportError | { readonly kind: 'no-project' };

/**
 * One position report from the audio thread, ten a second while
 * playing and once per transport command. Drawing code that needs
 * a frame-exact playhead reads {@link Player.currentTick} itself;
 * this is for coarse followers.
 */
export type PositionReport = {
  readonly tick: number;
  readonly transport: Transport;
  readonly revision: Option<PlanRevision>;
};

/**
 * Which engine sounds: the arrangement, or the loop machine. The
 * screen states it and the player routes by it; the worklet holds the
 * matching engine and a command for the other mode says nothing there.
 */
export type StudioMode = 'arrange' | 'loop';

/**
 * One loop report from the audio thread: the performance whole, the
 * context frame it stood at, and the revision sounding. Sent at every
 * command, at every bar entered, and ten times a second while playing.
 */
export type LoopReport = {
  readonly position: LoopPosition;
  readonly contextFrame: number;
  readonly revision: Option<PlanRevision>;
};

/**
 * What a held note asked for came to: sounding in the worklet, or
 * superseded before it could - let go, retriggered, or all notes
 * off while the first graph was still building. Superseded is not
 * a refusal: a short first tap is an ordinary gesture, and the
 * note it asked for must not arrive after the hand left.
 */
export type HeldNoteStart =
  | { readonly kind: 'sounding' }
  | { readonly kind: 'superseded' };

/**
 * The player a screen holds. The screen owns the project; the
 * player is told every revision of it, playing or not, and never
 * edits one. Mute and solo are therefore ordinary project commands
 * followed by {@link Player.setProject}, not player state, so they
 * undo and export like any edit. A cue or loop stated before the
 * audio graph exists is kept and applied when it is made. Loop
 * performance mute is the opposite line, drawn on purpose: an engine
 * command through {@link Player.loopCommand}, never project data.
 */
export type Player = {
  readonly setProject: (project: Project) => Promise<E.Either<string, ProjectRevision>>;
  readonly play: () => Promise<void>;
  readonly pause: () => void;
  readonly stop: () => void;
  readonly seek: (tick: Tick) => E.Either<PlayerTransportError, 'accepted'>;
  readonly setLoop: (loop: LoopSetting) => E.Either<PlayerTransportError, 'accepted'>;
  readonly currentTick: () => number;
  readonly currentTransport: () => Option<Transport>;
  readonly onPosition: (listener: (report: PositionReport) => void) => () => void;
  readonly mode: () => StudioMode;
  readonly enterLoop: () => Promise<E.Either<string, 'loop'>>;
  readonly exitLoop: () => Promise<E.Either<string, 'arrange'>>;
  readonly loopCommand: (command: LoopEngineCommand) => void;
  readonly onLoopPosition: (listener: (report: LoopReport) => void) => () => void;
  readonly onLoopRefusal: (listener: (message: string) => void) => () => void;
  readonly currentLoop: () => Option<LoopReport>;
  readonly loopProgress: () => Option<LoopBarProgress>;
  readonly bindPosition: (element: HTMLElement) => () => void;
  readonly audition: (
    preset: Preset,
    pitch: Pitch,
    velocity: Velocity,
  ) => Promise<E.Either<string, 'sounding'>>;
  readonly noteOn: (
    id: HeldNoteId,
    preset: Preset,
    pitch: Pitch,
    velocity: Velocity,
  ) => Promise<E.Either<string, HeldNoteStart>>;
  readonly noteOff: (id: HeldNoteId) => void;
  readonly allNotesOff: () => void;
  readonly auditionDrum: (
    kit: DrumKit,
    sound: DrumSound,
    velocity: Velocity,
  ) => Promise<E.Either<string, 'sounding'>>;
  readonly playClipAudition: (
    audition: ClipAudition,
    start: Tick,
  ) => Promise<E.Either<string, 'sounding'>>;
  readonly seekClipAudition: (tick: Tick) => void;
  readonly stopClipAudition: () => void;
  readonly clipAuditionTick: () => Option<number>;
};

/** A transport refusal in words a screen can show. */
export const renderPlayerTransportError = (error: PlayerTransportError): string => {
  switch (error.kind) {
    case 'no-project':
      return 'No song is loaded yet.';
    case 'seek-outside-song':
      return `Tick ${String(error.tick)} is past the song end at ${String(error.songTicks)}.`;
    case 'invalid-loop-range':
      return `A loop from ${String(error.start)} to ${String(error.end)} ticks does not fit a song of ${String(error.songTicks)} ticks.`;
  }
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

/** One built-in demo, parsed through the public JSON format like any song. */
export const loadDemoSong = async (demo: DemoSong): Promise<E.Either<string, Project>> => {
  const bytes = await fetchBytes(`demos/${demo.fileName}`);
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

/**
 * The bundled acoustic kit, fetched and assembled once per page and
 * kept, because playback and WAV export sound the same samples and
 * neither should fetch twelve files twice. A failure is not kept,
 * so a later attempt may succeed.
 */
let keptKit: DrumKitDefinition | undefined;

/**
 * The acoustic kit, or every sample the core refused, in its words.
 */
export const loadAcousticKit = async (): Promise<E.Either<string, DrumKitDefinition>> => {
  if (keptKit !== undefined) {
    return E.right(keptKit);
  }
  const kit = acousticKitFromBytes(await loadKitBytes());
  if (E.isLeft(kit)) {
    return E.left(kit.left.map(renderAcousticKitError).join('; '));
  }
  keptKit = kit.right;
  return kit;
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
  let standing: 'stopped' | 'playing' | 'paused' = 'stopped';
  let nextRevision = 0;
  let kitSent = false;
  let revisionsAsked = 0;
  let cue: Tick | undefined;
  let loop: LoopSetting = { kind: 'off' };
  let mode: StudioMode = 'arrange';
  let loopReport: LoopReport | undefined;
  let clipSource: AudioBufferSourceNode | undefined;
  let clipStartedAt = 0;
  let clipAsked = 0;
  let clipTicks = 0;
  let clipTempo: Project['tempo'] | undefined;
  let clipBuffer: AudioBuffer | undefined;
  let clipLoopStart = 0;
  let clipLoopEnd = 0;
  let heldAsked = 0;
  let graphBuilding: Promise<E.Either<string, 'ready'>> | undefined;
  const heldPresses = new Map<HeldNoteId, number>();
  const listeners = new Set<(report: PositionReport) => void>();
  const loopListeners = new Set<(report: LoopReport) => void>();
  const refusalListeners = new Set<(message: string) => void>();

  /** Posts one typed command to the audio thread, where one stands. */
  const send = (command: WorkletCommand): void => {
    node?.port.postMessage(command);
  };

  /** The coarse status the screen should now state. */
  const announce = (): void => {
    if (project !== undefined) {
      onStatus({ kind: standing, song: summaryOf(project) });
    }
  };

  /**
   * One project compiled for the mode standing: the arrangement plan,
   * or the loop grid. A refusal is the core's words either way.
   */
  const compileCurrent = (
    song: Project,
    rate: SampleRate,
  ): E.Either<
    string,
    | { readonly kind: 'arrange'; readonly plan: RenderPlan }
    | { readonly kind: 'loop'; readonly plan: LoopPlan }
  > => {
    if (mode === 'loop') {
      const compiled = compileLoopPlan(song, defaultLoopPlanOptions(rate));
      return E.isLeft(compiled)
        ? E.left(`loop plan: ${compiled.left.kind}`)
        : E.right({ kind: 'loop', plan: compiled.right });
    }
    const compiled = compilePlan(song, defaultPlanOptions(rate));
    return E.isLeft(compiled)
      ? E.left(`plan: ${compiled.left.kind}`)
      : E.right({ kind: 'arrange', plan: compiled.right });
  };

  /**
   * One compiled plan sent whole under the next revision, the one
   * count both modes share, and the position it leaves asked for at
   * once: an edit waiting for a bar boundary is reported by no
   * cadence while paused, and a screen stating a waiting edit must not
   * wait for one.
   */
  const sendCompiled = (
    compiled:
      | { readonly kind: 'arrange'; readonly plan: RenderPlan }
      | { readonly kind: 'loop'; readonly plan: LoopPlan },
  ): E.Either<string, PlanRevision> => {
    const revision = parsePlanRevision(nextRevision);
    if (E.isLeft(revision)) {
      return E.left(`plan revision ${String(nextRevision)} was refused`);
    }
    nextRevision += 1;
    if (compiled.kind === 'arrange') {
      plan = compiled.plan;
      send({ kind: 'set-plan', revision: revision.right, plan: compiled.plan });
    } else {
      send({ kind: 'set-loop-plan', revision: revision.right, plan: compiled.plan });
    }
    send({ kind: 'request-position' });
    return E.right(revision.right);
  };

  /**
   * The sampled kit sent where a song sounds it and it has not gone
   * yet, judged before a plan travels, so a mode switch can never be
   * refused for a kit this side could have loaded.
   */
  const ensureKit = async (song: Project): Promise<E.Either<string, 'ready'>> => {
    if (song.drumKit !== 'acoustic' || kitSent) {
      return E.right('ready');
    }
    const kit = await loadAcousticKit();
    if (E.isLeft(kit)) {
      return E.left(kit.left);
    }
    send({ kind: 'set-acoustic-kit', kit: O.some(kit.right) });
    kitSent = true;
    return E.right('ready');
  };

  /**
   * A cue and a loop range stated before, applied to a fresh
   * arrangement engine where they still fit the song.
   */
  const applyCue = (song: Project): void => {
    if (loop.kind === 'range' && loop.end <= songTicks(song)) {
      send({ kind: 'transport', command: { kind: 'set-loop', loop } });
    }
    if (cue !== undefined && cue <= songTicks(song)) {
      send({ kind: 'transport', command: { kind: 'seek', tick: cue } });
    }
  };

  /**
   * Builds the graph once: context, worklet module, node, the kit,
   * then the plan compiled at the context's own rate. Every refusal
   * is the core's words or the file that did not arrive.
   */
  const buildGraph = async (song: Project): Promise<E.Either<string, 'ready'>> => {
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
    const compiled = compileCurrent(song, rate.right);
    if (E.isLeft(compiled)) {
      return E.left(compiled.left);
    }
    const kit = await loadAcousticKit();
    if (song.drumKit === 'acoustic' && E.isLeft(kit)) {
      return E.left(kit.left);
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
          listeners.forEach((listener) => {
            listener({ tick: message.tick, transport: message.transport, revision: message.revision });
          });
          if (standing !== message.transport.kind) {
            standing = message.transport.kind;
            announce();
          }
          break;
        case 'ended':
          standing = 'stopped';
          announce();
          break;
        case 'refused':
          // A launch the grid does not hold is a gesture refused, not
          // a failed player: the performance plays on exactly as it
          // stood, and the screen states it beside the grid. Anything
          // else - a kit, a rate, a block - is the graph itself.
          if (message.error.kind === 'clip-not-launchable') {
            const words = `Clip ${message.error.clip} is not launchable on track ${String(message.error.track + 1)}: no scene holds it there.`;
            refusalListeners.forEach((listener) => {
              listener(words);
            });
          } else if (message.error.kind === 'scene-not-found') {
            const words = `Scene ${String(message.error.scene + 1)} does not exist; the song holds ${String(message.error.scenes)}.`;
            refusalListeners.forEach((listener) => {
              listener(words);
            });
          } else {
            standing = 'stopped';
            onStatus({ kind: 'failed', message: `audio: ${message.error.kind}` });
          }
          break;
        case 'ready':
        case 'plan-applied':
          break;
        case 'loop-position':
          loopReport = {
            position: message.position,
            contextFrame: message.contextFrame,
            revision: message.revision,
          };
          loopListeners.forEach((listener) => {
            listener({
              position: message.position,
              contextFrame: message.contextFrame,
              revision: message.revision,
            });
          });
          if (standing !== message.position.kind) {
            standing = message.position.kind;
            announce();
          }
          break;
      }
    };
    madeNode.connect(made.destination);
    send({ kind: 'set-acoustic-kit', kit: E.isRight(kit) ? O.some(kit.right) : O.none });
    kitSent = E.isRight(kit);
    const sent = sendCompiled(compiled.right);
    if (E.isLeft(sent)) {
      return E.left(sent.left);
    }
    if (compiled.right.kind === 'arrange') {
      applyCue(song);
    }
    await made.resume();
    return E.right('ready');
  };

  /**
   * The graph, built at most once however many hands ask at once:
   * a first chord is several presses before any graph stands, and
   * each building its own context would leave all but one orphaned
   * and the plan sent to whichever finished last. One building is
   * kept and shared; a refusal or a throw is not kept, so a later
   * press may try again.
   */
  const ensureGraph = async (song: Project): Promise<E.Either<string, 'ready'>> => {
    if (node !== undefined && context !== undefined) {
      await context.resume();
      return E.right('ready');
    }
    graphBuilding ??= buildGraph(song);
    try {
      const done = await graphBuilding;
      if (E.isLeft(done)) {
        graphBuilding = undefined;
      }
      return done;
    } catch (error) {
      graphBuilding = undefined;
      throw error;
    }
  };

  /**
   * The playhead now, in fractional ticks: the last report
   * interpolated on the context clock while playing, wrapped inside
   * a loop the report states, the report itself otherwise, and the
   * cue before any graph stands. A seek while stopped restates the
   * report at the cue on this thread (see {@link Player.seek}), so
   * the stopped playhead never waits on the audio thread to state
   * where it was put. Read per frame by drawing code; never React
   * state.
   */
  const currentTick = (): number => {
    if (report === undefined || plan === undefined || context === undefined) {
      return cue ?? 0;
    }
    if (report.transport.kind !== 'playing') {
      return report.tick;
    }
    const tick =
      report.tick +
      sampleToTicks(context.currentTime * context.sampleRate - report.contextFrame, plan.tempo, plan.sampleRate);
    const range = report.transport.loop;
    return range.kind === 'range' && tick >= range.end
      ? range.start + ((tick - range.start) % (range.end - range.start))
      : tick;
  };

  /**
   * The audio context an audition sounds through, the graph built on
   * the first one where none stands - a key press or click has
   * already made a user gesture - or the refusal in words. One
   * reading for notes and drums alike (ADR 0019).
   */
  const auditionContext = async (): Promise<E.Either<string, AudioContext>> => {
    if (project === undefined) {
      return E.left('No song is loaded yet.');
    }
    try {
      const ready = await ensureGraph(project);
      if (E.isLeft(ready)) {
        return E.left(ready.left);
      }
    } catch (error) {
      return E.left(error instanceof Error ? error.message : String(error));
    }
    return context === undefined ? E.left('No audio context stands.') : E.right(context);
  };

  /**
   * Every held press forgotten here and let go in the worklet: what
   * a mode switch states, and what a screen states when it closes
   * or loses focus. Forgetting first is what keeps a note still
   * waiting on its first graph from arriving after the letting go.
   */
  const allNotesOff = (): void => {
    heldPresses.clear();
    send({ kind: 'held-all-notes-off' });
  };

  /**
   * One note held by hand (ADR 0034), the preset alone in the
   * worklet beside either engine. Where the graph stands the press
   * is posted in this very call, nothing awaited first - a key is
   * judged by the quantum it lands in, and a resumed context asked
   * for beside it cannot delay the message, whose order against a
   * release the port already keeps. Where no graph stands the
   * first press builds it, plan first, and the press is remembered
   * by name and number meanwhile: let go, retriggered, or cleared
   * before the graph arrives, it is superseded and never sounds,
   * so a short first tap cannot drone. The preset is the snapshot
   * stated here; an edit under a held key governs the next note.
   */
  const noteOn = async (
    id: HeldNoteId,
    preset: Preset,
    pitch: Pitch,
    velocity: Velocity,
  ): Promise<E.Either<string, HeldNoteStart>> => {
    heldAsked += 1;
    const asked = heldAsked;
    heldPresses.set(id, asked);
    if (node !== undefined && context !== undefined) {
      send({ kind: 'held-note-on', id, preset, pitch, velocity });
      void context.resume();
      return E.right({ kind: 'sounding' });
    }
    const standing = await auditionContext();
    if (heldPresses.get(id) !== asked) {
      return E.right({ kind: 'superseded' });
    }
    if (E.isLeft(standing)) {
      heldPresses.delete(id);
      return E.left(standing.left);
    }
    send({ kind: 'held-note-on', id, preset, pitch, velocity });
    return E.right({ kind: 'sounding' });
  };

  /**
   * Channels rendered whole by the core, played as one buffer beside
   * the worklet at the audition gain: a one-shot click needs no
   * release to account for, and the project is never rewritten to
   * fake one. A note held by hand is the worklet's own (ADR 0034).
   */
  const soundBuffer = (standing: AudioContext, channels: DrumChannels): 'sounding' => {
    const buffer =
      channels.kind === 'mono'
        ? standing.createBuffer(1, channels.samples.length, standing.sampleRate)
        : standing.createBuffer(2, channels.left.length, standing.sampleRate);
    if (channels.kind === 'mono') {
      buffer.getChannelData(0).set(channels.samples);
    } else {
      buffer.getChannelData(0).set(channels.left);
      buffer.getChannelData(1).set(channels.right);
    }
    const source = standing.createBufferSource();
    source.buffer = buffer;
    const gain = standing.createGain();
    gain.gain.value = AUDITION_GAIN;
    source.connect(gain);
    gain.connect(standing.destination);
    source.start();
    return 'sounding';
  };

  /**
   * The other mode, entered stopped: the graph built in it where none
   * stands - the press that asked was a user gesture - or the current
   * project compiled for it and sent whole, which is how the protocol
   * states a switch. No voices carry across, the reports of the mode
   * left are dropped so no screen draws them, and a refusal leaves the
   * mode that stood standing, on both sides of the thread.
   */
  const switchMode = async (wanted: StudioMode): Promise<E.Either<string, StudioMode>> => {
    if (project === undefined) {
      return E.left('No song is loaded yet.');
    }
    if (mode === wanted) {
      return E.right(mode);
    }
    const song = project;
    const standingMode = mode;
    const graphStood = node !== undefined;
    mode = wanted;
    try {
      const ready = await ensureGraph(song);
      if (E.isLeft(ready)) {
        mode = standingMode;
        return E.left(ready.left);
      }
      if (graphStood && context !== undefined) {
        const kit = await ensureKit(song);
        const rate = parseSampleRate(context.sampleRate);
        const compiled =
          E.isLeft(kit) || E.isLeft(rate)
            ? E.left(E.isLeft(kit) ? kit.left : `sample rate ${String(context.sampleRate)}`)
            : compileCurrent(song, rate.right);
        const sent = E.isLeft(compiled) ? compiled : sendCompiled(compiled.right);
        if (E.isLeft(sent)) {
          mode = standingMode;
          return E.left(sent.left);
        }
        if (wanted === 'arrange') {
          applyCue(song);
        }
      }
    } catch (error) {
      mode = standingMode;
      return E.left(error instanceof Error ? error.message : String(error));
    }
    report = undefined;
    loopReport = undefined;
    // No voices carry across a mode, a hand's included: the screen
    // that held the presses is the mode being left.
    allNotesOff();
    standing = 'stopped';
    announce();
    send({ kind: 'request-position' });
    return E.right(mode);
  };

  /** A clip audition stopped whole; the transport was never part of it. */
  const stopClipAudition = (): void => {
    clipAsked += 1;
    clipSource?.stop();
    clipSource = undefined;
    clipBuffer = undefined;
    clipTicks = 0;
    clipTempo = undefined;
  };

  /**
   * The standing audition buffer sounded from a tick inside it, the
   * one route a first play and a scrub both take (ADR 0032). A buffer
   * source cannot be moved, so the source is stated again at the cue -
   * the second pass plus the cue, so tails still cross the join - and
   * the clock reading moves with it, which is what the playhead reads.
   * Scrubbing is therefore a restart at each stated tick, not a tape
   * dragged under a head; the song transport's seek is the engine's
   * own and finer.
   */
  const soundClipFrom = (tick: Tick): void => {
    if (context === undefined || clipBuffer === undefined || clipTempo === undefined) {
      return;
    }
    const rate = parseSampleRate(context.sampleRate);
    if (E.isLeft(rate)) {
      return;
    }
    const cue = cueTickInside(tick, clipTicks);
    const seconds = tickToSample(cue, clipTempo, rate.right) / context.sampleRate;
    clipSource?.stop();
    const source = context.createBufferSource();
    source.buffer = clipBuffer;
    source.loop = true;
    source.loopStart = clipLoopStart;
    source.loopEnd = clipLoopEnd;
    source.connect(context.destination);
    clipSource = source;
    clipStartedAt = context.currentTime - seconds;
    source.start(0, clipLoopStart + seconds);
  };

  return {
    setProject: async (song) => {
      project = song;
      revisionsAsked += 1;
      const asked = revisionsAsked;
      if (node === undefined || context === undefined) {
        announce();
        return E.right({ kind: 'stored' });
      }
      const kit = await ensureKit(song);
      if (E.isLeft(kit)) {
        return E.left(kit.left);
      }
      if (asked !== revisionsAsked) {
        return E.right({ kind: 'stored' });
      }
      const rate = parseSampleRate(context.sampleRate);
      if (E.isLeft(rate)) {
        return E.left(`sample rate ${String(context.sampleRate)}: ${rate.left.kind}`);
      }
      // The mode standing decides the plan: in loop mode an edit waits
      // for the next bar, and an arrangement plan here would leave the
      // mode under the performer's hands.
      const compiled = compileCurrent(song, rate.right);
      if (E.isLeft(compiled)) {
        return E.left(compiled.left);
      }
      const revision = sendCompiled(compiled.right);
      if (E.isLeft(revision)) {
        return E.left(revision.left);
      }
      announce();
      return E.right({ kind: 'sent', revision: revision.right });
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
      send(
        mode === 'loop'
          ? { kind: 'loop', command: { kind: 'play' } }
          : { kind: 'transport', command: { kind: 'play' } },
      );
    },
    pause: () => {
      send(
        mode === 'loop'
          ? { kind: 'loop', command: { kind: 'pause' } }
          : { kind: 'transport', command: { kind: 'pause' } },
      );
    },
    stop: () => {
      send(
        mode === 'loop'
          ? { kind: 'loop', command: { kind: 'stop' } }
          : { kind: 'transport', command: { kind: 'stop' } },
      );
    },
    seek: (tick) => {
      if (project === undefined) {
        return E.left({ kind: 'no-project' });
      }
      if (tick > songTicks(project)) {
        return E.left({ kind: 'seek-outside-song', tick, songTicks: songTicks(project) });
      }
      cue = tick;
      if (mode === 'arrange') {
        send({ kind: 'transport', command: { kind: 'seek', tick } });
        if (report !== undefined && report.transport.kind !== 'playing') {
          // A stopped transport stands where the cue states, so the
          // page states it at once instead of waiting for the audio
          // thread to answer the same fact: a busy or suspended
          // rendering thread would otherwise leave the playhead
          // standing at the old place for as long as it pleased.
          // The worklet's own report of the seek, when it lands,
          // states the same tick. A playing transport is untouched:
          // its reports own the interpolated position.
          const restated = { ...report, tick };
          report = restated;
          listeners.forEach((listener) => {
            listener({ tick, transport: restated.transport, revision: restated.revision });
          });
        }
      }
      return E.right('accepted');
    },
    setLoop: (setting) => {
      if (project === undefined) {
        return E.left({ kind: 'no-project' });
      }
      if (
        setting.kind === 'range' &&
        !(setting.start < setting.end && setting.end <= songTicks(project))
      ) {
        return E.left({
          kind: 'invalid-loop-range',
          start: setting.start,
          end: setting.end,
          songTicks: songTicks(project),
        });
      }
      loop = setting;
      if (mode === 'arrange') {
        send({ kind: 'transport', command: { kind: 'set-loop', loop: setting } });
      }
      return E.right('accepted');
    },
    audition: async (preset, pitch, velocity) => {
      // One note through the core's own voice, the preset alone -
      // no mixer, sends, or limiter (ADR 0019).
      const standing = await auditionContext();
      if (E.isLeft(standing)) {
        return E.left(standing.left);
      }
      const rate = parseSampleRate(standing.right.sampleRate);
      if (E.isLeft(rate)) {
        return E.left(`sample rate ${String(standing.right.sampleRate)}: ${rate.left.kind}`);
      }
      return E.right(
        soundBuffer(standing.right, {
          kind: 'mono',
          samples: auditionSamples(preset, pitch, velocity, rate.right),
        }),
      );
    },
    noteOn,
    noteOff: (id) => {
      // Forgotten here first, so a press still waiting on its first
      // graph is superseded rather than sounded and then released;
      // the worklet release names a press it may not hold, which
      // says nothing there.
      heldPresses.delete(id);
      send({ kind: 'held-note-off', id });
    },
    allNotesOff,
    auditionDrum: async (wantedKit, sound, velocity) => {
      // One hit from the kit stated - the project's, or the other one
      // a hand is deciding about before choosing it: the synthesized recipe,
      // or the sampled kit fetched and assembled by the core's
      // contract, refused by name where a sample did not arrive -
      // never the other kit quietly. The sound alone, no mixer,
      // sends, or limiter, at the default seed where a song states a
      // per-hit one.
      const kit =
        wantedKit === 'electronic' ? E.right(electronicKit()) : await loadAcousticKit();
      if (E.isLeft(kit)) {
        return E.left(kit.left);
      }
      const standing = await auditionContext();
      if (E.isLeft(standing)) {
        return E.left(standing.left);
      }
      const rate = parseSampleRate(standing.right.sampleRate);
      if (E.isLeft(rate)) {
        return E.left(`sample rate ${String(standing.right.sampleRate)}: ${rate.left.kind}`);
      }
      return E.right(
        soundBuffer(standing.right, drumAuditionChannels(kit.right, sound, velocity, rate.right)),
      );
    },
    playClipAudition: async (audition, start) => {
      // The throwaway two-pass project rendered by the core's own
      // offline renderer - the same engine playback runs - and looped
      // over its second pass as one buffer beside the worklet, so
      // tails cross the join, an unplaced clip sounds whole, and the
      // song, its plan, and its transport are never rewritten to fake
      // a preview. A new audition replaces the one standing, which is
      // how an edit made while previewing is heard.
      clipAsked += 1;
      const asked = clipAsked;
      const standing = await auditionContext();
      if (E.isLeft(standing)) {
        return E.left(standing.left);
      }
      const rate = parseSampleRate(standing.right.sampleRate);
      if (E.isLeft(rate)) {
        return E.left(`sample rate ${String(standing.right.sampleRate)}: ${rate.left.kind}`);
      }
      const sampled =
        audition.project.drumKit === 'acoustic' ? await loadAcousticKit() : undefined;
      if (sampled !== undefined && E.isLeft(sampled)) {
        return E.left(sampled.left);
      }
      if (asked !== clipAsked) {
        // A newer preview, or a stop, was asked for while the kit
        // travelled; this one never sounds over it.
        return E.right('sounding' as const);
      }
      const rendered = renderProject(audition.project, {
        ...defaultRenderOptions(rate.right),
        kits: {
          acoustic: sampled === undefined ? O.none : O.some(sampled.right),
          electronic: O.some(electronicKit()),
        },
      });
      if (E.isLeft(rendered)) {
        return E.left(`clip audition: ${rendered.left.kind}`);
      }
      stopClipAudition();
      const buffer = standing.right.createBuffer(
        2,
        rendered.right.songSamples,
        standing.right.sampleRate,
      );
      buffer.getChannelData(0).set(rendered.right.left.subarray(0, rendered.right.songSamples));
      buffer.getChannelData(1).set(rendered.right.right.subarray(0, rendered.right.songSamples));
      clipBuffer = buffer;
      clipTicks = audition.clipTicks;
      clipTempo = audition.project.tempo;
      clipLoopStart =
        tickToSample(audition.clipTicks, audition.project.tempo, rate.right) /
        standing.right.sampleRate;
      clipLoopEnd = rendered.right.songSamples / standing.right.sampleRate;
      soundClipFrom(start);
      return E.right('sounding' as const);
    },
    seekClipAudition: (tick) => {
      // A cue where an audition sounds; where none does, the screen's
      // own cue is what the next play states, so nothing is kept here.
      if (clipSource !== undefined) {
        soundClipFrom(tick);
      }
    },
    stopClipAudition,
    clipAuditionTick: () => {
      // The preview playhead, fractional ticks inside the clip, read
      // off the context clock per frame and never React state.
      const rate = context === undefined ? undefined : parseSampleRate(context.sampleRate);
      return clipSource === undefined ||
        context === undefined ||
        clipTempo === undefined ||
        clipTicks === 0 ||
        rate === undefined ||
        E.isLeft(rate)
        ? O.none
        : O.some(
            sampleToTicks(
              (context.currentTime - clipStartedAt) * context.sampleRate,
              clipTempo,
              rate.right,
            ) % clipTicks,
          );
    },
    currentTick,
    currentTransport: () => (report === undefined ? O.none : O.some(report.transport)),
    onPosition: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    mode: () => mode,
    enterLoop: async () => {
      const done = await switchMode('loop');
      return E.isLeft(done) ? done : E.right('loop' as const);
    },
    exitLoop: async () => {
      const done = await switchMode('arrange');
      return E.isLeft(done) ? done : E.right('arrange' as const);
    },
    loopCommand: (command) => {
      if (mode === 'loop') {
        send({ kind: 'loop', command });
      }
    },
    onLoopPosition: (listener) => {
      loopListeners.add(listener);
      return () => {
        loopListeners.delete(listener);
      };
    },
    onLoopRefusal: (listener) => {
      refusalListeners.add(listener);
      return () => {
        refusalListeners.delete(listener);
      };
    },
    currentLoop: () => O.fromNullable(loopReport),
    loopProgress: () =>
      loopReport === undefined || context === undefined
        ? O.none
        : O.some(
            loopBarProgress(
              loopReport.position,
              loopReport.contextFrame,
              context.currentTime * context.sampleRate,
            ),
          ),
    bindPosition: (element) => {
      let frame = 0;
      /** One counter write: the last report, interpolated on the context clock. */
      const draw = (): void => {
        if (project !== undefined && mode === 'loop') {
          element.textContent =
            loopReport === undefined || context === undefined
              ? '001.1'
              : formatLoopCounter(
                  loopReport.position.bar,
                  loopBarProgress(
                    loopReport.position,
                    loopReport.contextFrame,
                    context.currentTime * context.sampleRate,
                  ).tickInBar,
                  beatTicks(project.timeSignature),
                  loopReport.position.barTicks,
                );
        } else if (project !== undefined) {
          const tick = currentTick();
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
