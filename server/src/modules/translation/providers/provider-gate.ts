import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { TranslationProvider } from '../../../db/schema';

export type GateKind = 'interactive' | 'job';
export const INTERACTIVE_WAIT_MS = 10_000;

type GateProvider = Pick<TranslationProvider, 'id' | 'maxConcurrency' | 'minDelayMs'>;
interface Waiter {
  kind: GateKind;
  start: () => void;
}
interface State {
  active: number;
  nextStartAt: number;
  queue: Waiter[];
  timer?: NodeJS.Timeout;
}

/**
 * Per-provider admission control shared by reader requests and the background worker.
 * Callers wait in line instead of failing, jobs never take the last slot when there is more
 * than one, and consecutive calls are spaced by the provider's minDelayMs.
 */
@Injectable()
export class ProviderGate {
  private readonly states = new Map<number, State>();

  acquire(p: GateProvider, kind: GateKind, signal?: AbortSignal): Promise<() => void> {
    const state = this.state(p.id);
    return new Promise((resolve, reject) => {
      let timeout: NodeJS.Timeout | undefined;
      const leave = () => {
        clearTimeout(timeout);
        signal?.removeEventListener('abort', onAbort);
        const index = state.queue.indexOf(waiter);
        if (index >= 0) state.queue.splice(index, 1);
      };
      const onAbort = () => {
        leave();
        reject(signal?.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError'));
        this.pump(p);
      };
      const waiter: Waiter = {
        kind,
        start: () => {
          leave();
          let released = false;
          resolve(() => {
            if (released) return;
            released = true;
            state.active--;
            this.pump(p);
          });
        },
      };
      if (signal?.aborted) return onAbort();
      signal?.addEventListener('abort', onAbort, { once: true });
      if (kind === 'interactive')
        timeout = setTimeout(() => {
          leave();
          reject(new ServiceUnavailableException({ code: 'busy', message: 'Translation provider busy' }));
          this.pump(p);
        }, INTERACTIVE_WAIT_MS);
      state.queue.push(waiter);
      this.pump(p);
    });
  }

  private state(id: number) {
    let state = this.states.get(id);
    if (!state) {
      state = { active: 0, nextStartAt: 0, queue: [] };
      this.states.set(id, state);
    }
    return state;
  }

  private admits(p: GateProvider, state: State, kind: GateKind) {
    const limit = kind === 'job' && p.maxConcurrency >= 2 ? p.maxConcurrency - 1 : p.maxConcurrency;
    return state.active < limit;
  }

  private pump(p: GateProvider) {
    const state = this.state(p.id);
    clearTimeout(state.timer);
    state.timer = undefined;
    for (;;) {
      const next =
        state.queue.find((w) => w.kind === 'interactive' && this.admits(p, state, w.kind)) ?? state.queue.find((w) => this.admits(p, state, w.kind));
      if (!next) break;
      const wait = state.nextStartAt - Date.now();
      if (wait > 0) {
        state.timer = setTimeout(() => this.pump(p), wait);
        return;
      }
      state.active++;
      state.nextStartAt = Date.now() + Math.max(0, p.minDelayMs ?? 0);
      next.start();
    }
    if (!state.active && !state.queue.length && state.nextStartAt <= Date.now()) this.states.delete(p.id);
  }
}
