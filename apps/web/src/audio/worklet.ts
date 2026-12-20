import type { WorkletCommand, WorkletEvent } from '@kvadrat/audio-core/protocol';

import type { WorkletCoreState } from './worklet-core';
import { handleWorkletCommand, initialWorkletCore, renderWorkletBlock } from './worklet-core';

/**
 * The AudioWorklet global scope, as far as this file touches it.
 * TypeScript's DOM library states the page side of Web Audio and not
 * the worklet side, so the seam is declared here, narrowly: the
 * processor base class the platform requires, its port typed by the
 * core's own protocol rather than `any`, the frame the current
 * quantum stands at, and registration. Nothing wider is claimed.
 * ADR 0017 states why this one file may hold a class and mutate it.
 */
declare class AudioWorkletProcessor {
  readonly port: {
    onmessage: ((event: { readonly data: WorkletCommand }) => void) | null;
    postMessage: (event: WorkletEvent) => void;
  };
}

/** The context frame the current render quantum starts at. */
declare const currentFrame: number;

/** Registers a processor class under the name the page asks for. */
declare const registerProcessor: (
  name: string,
  processor: new () => AudioWorkletProcessor,
) => void;

/**
 * The name the page constructs the node by. It stands in the page's
 * player as well, because the two sides are bundled apart and a
 * shared import would carry this file's globals into the page.
 */
const PROCESSOR_NAME = 'kvadrat-engine';

/**
 * The platform's socket around the tested worklet core: messages in
 * between quanta, the browser's own output buffers rendered into,
 * events posted back. No domain rule and no DSP decision stands
 * here; the class exists because `AudioWorkletProcessor` is the only
 * shape the platform accepts (ADR 0017).
 */
class KvadratProcessor extends AudioWorkletProcessor {
  state: WorkletCoreState = initialWorkletCore();

  constructor() {
    super();
    this.port.onmessage = (event) => {
      const done = handleWorkletCommand(this.state, event.data, currentFrame);
      this.state = done.state;
      done.events.forEach((message) => {
        this.port.postMessage(message);
      });
    };
    this.port.postMessage({ kind: 'ready' });
  }

  /**
   * One render quantum: the first output's two channels, at whatever
   * length the browser states. Always true - the node stands until
   * the page disconnects it, stopped or playing.
   */
  process(
    _inputs: readonly (readonly Float32Array[])[],
    outputs: readonly (readonly Float32Array[])[],
  ): boolean {
    const left = outputs[0]?.[0];
    const right = outputs[0]?.[1];
    if (left !== undefined && right !== undefined) {
      const done = renderWorkletBlock(this.state, left, right, currentFrame);
      this.state = done.state;
      done.events.forEach((message) => {
        this.port.postMessage(message);
      });
    }
    return true;
  }
}

registerProcessor(PROCESSOR_NAME, KvadratProcessor);
