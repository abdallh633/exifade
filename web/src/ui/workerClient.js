/**
 * The page's side of the Web Worker: promise-based calls matched by request id, buffers
 * transferred (not copied), one call at a time. If the worker can't start, the same
 * functions run on the main thread instead, with the same interface.
 */

import { PROTOCOL_VERSION } from '../core/protocol.js';
import { reencodeWithCanvas } from '../core/strip/canvas.js';

export const FALLBACK_LOG =
  'Exifade: the Web Worker could not start, so files are processed on the main thread.';
export const READY_TIMEOUT_MS = 10000;

/** The real worker. The `new URL(..., import.meta.url)` form lets Vite bundle it. */
export function defaultWorkerFactory() {
  return new Worker(new URL('../core/worker.js', import.meta.url), { type: 'module' });
}

/**
 * Canvas helpers for the main thread: a normal <canvas> dressed up as OffscreenCanvas,
 * so `reencodeWithCanvas` works unchanged where workers have no OffscreenCanvas.
 * @param {Document} [doc]
 * @returns {import('../core/strip/canvas.js').CanvasDeps}
 */
export function domCanvasDeps(doc = document) {
  class DomCanvas {
    /** @param {number} width @param {number} height */
    constructor(width, height) {
      this.canvas = doc.createElement('canvas');
      this.canvas.width = width;
      this.canvas.height = height;
    }
    /** @param {string} type */
    getContext(type) {
      return this.canvas.getContext(/** @type {'2d'} */ (type));
    }
    /** @param {{type: string, quality?: number}} options */
    convertToBlob({ type, quality }) {
      return new Promise((resolve, reject) => {
        this.canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('canvas.toBlob failed'))),
          type,
          quality,
        );
      });
    }
  }
  return {
    createImageBitmap: (image, options) =>
      /** @type {any} */ (globalThis).createImageBitmap(image, options),
    OffscreenCanvas: DomCanvas,
  };
}

/** @returns {import('../core/strip/index.js').Reencoder} */
export function mainThreadReencoder(doc) {
  // `document` is looked up when used, so this also loads where there is no DOM.
  return (bytes, mimeType) =>
    reencodeWithCanvas(bytes, mimeType, domCanvasDeps(doc ?? globalThis.document));
}

/**
 * @typedef {object} WorkerLike
 * @property {(message: any, transfer?: Transferable[]) => void} postMessage
 * @property {((event: {data: any}) => void) | null} [onmessage]
 * @property {((event: any) => void) | null} [onerror]
 * @property {() => void} [terminate]
 */

/**
 * Request/response over a worker. Replies are matched by id, so they may come back in
 * any order. A worker error rejects every pending call.
 * @param {WorkerLike} worker
 */
export function createWorkerRpc(worker) {
  let nextId = 1;
  /** @type {Map<number, {resolve: (v: any) => void, reject: (e: Error) => void}>} */
  const pending = new Map();
  /** @type {Error|null} */
  let broken = null;

  const failAll = (/** @type {Error} */ error) => {
    broken = error;
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  };

  worker.onmessage = (event) => {
    const reply = event?.data;
    const call = pending.get(reply?.id);
    if (!call) return;
    pending.delete(reply.id);
    if (reply.ok) call.resolve(reply);
    else call.reject(new Error(reply.error || 'The worker failed'));
  };
  worker.onerror = (event) => {
    event?.preventDefault?.();
    failAll(new Error(event?.message || 'The worker crashed'));
  };

  return {
    /**
     * @param {object} message  without id
     * @param {Transferable[]} [transfer]
     * @returns {Promise<any>}
     */
    call(message, transfer = []) {
      if (broken) return Promise.reject(broken);
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        try {
          worker.postMessage({ ...message, id }, transfer);
        } catch (err) {
          pending.delete(id);
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      });
    },
    /** @param {Error} error */
    close(error) {
      failAll(error);
    },
    get pending() {
      return pending.size;
    },
  };
}

/**
 * @typedef {object} Engine
 * @property {(buffer: ArrayBuffer) => Promise<{result: any, report: any,
 *   anatomy: import('../core/anatomy.js').Anatomy|null}>} analyze
 * @property {(buffer: ArrayBuffer, options?: import('../core/engine.js').CleanOptions) =>
 *   Promise<{strip: import('../core/strip/index.js').StripResult,
 *            verify: import('../core/verify.js').VerifyResult|null,
 *            anatomy: import('../core/anatomy.js').Anatomy|null}>} clean
 * @property {() => void} terminate
 * @property {() => Promise<'worker'|'fallback'>} mode  where the work runs
 */

/**
 * @param {object} [deps]
 * @param {() => WorkerLike} [deps.workerFactory]
 * @param {() => Promise<typeof import('../core/engine.js')>} [deps.loadFallback]
 * @param {import('../core/strip/index.js').Reencoder} [deps.reencode]  main-thread re-encoder
 * @param {number} [deps.readyTimeoutMs]
 * @param {Pick<Console, 'warn'>} [deps.logger]
 * @returns {Engine}
 */
export function createEngine({
  workerFactory = defaultWorkerFactory,
  loadFallback = () => import('../core/engine.js'),
  reencode,
  readyTimeoutMs = READY_TIMEOUT_MS,
  logger = console,
} = {}) {
  /** @type {WorkerLike|null} */
  let worker = null;
  /** @type {ReturnType<typeof createWorkerRpc>|null} */
  let rpc = null;
  let logged = false;
  const getReencode = () => reencode ?? (reencode = mainThreadReencoder());

  const useFallback = (/** @type {unknown} */ reason) => {
    if (!logged) {
      logged = true;
      logger.warn(FALLBACK_LOG, reason);
    }
    rpc = null;
    try {
      worker?.terminate?.();
    } catch {
      // already gone
    }
    worker = null;
    return /** @type {const} */ ('fallback');
  };

  /** @type {Promise<'worker'|'fallback'>} */
  const ready = (async () => {
    try {
      worker = workerFactory();
      rpc = createWorkerRpc(worker);
    } catch (err) {
      return useFallback(err);
    }
    /** @type {ReturnType<typeof setTimeout>|undefined} */
    let timer;
    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('The worker did not start in time')),
          readyTimeoutMs,
        );
      });
      const pong = await Promise.race([rpc.call({ op: 'ping' }), timeout]);
      // A worker from another release (e.g. a stale cache) speaks another protocol.
      if (pong?.version !== PROTOCOL_VERSION) {
        throw new Error(`Worker protocol ${pong?.version} is not ${PROTOCOL_VERSION}`);
      }
      return /** @type {const} */ ('worker');
    } catch (err) {
      return useFallback(err);
    } finally {
      clearTimeout(timer);
    }
  })();

  // One call at a time keeps memory low (only one file's bytes in flight).
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve();
  /**
   * @template T
   * @param {() => Promise<T>} task
   * @returns {Promise<T>}
   */
  const enqueue = (task) => {
    const run = queue.then(task, task);
    queue = run.catch(() => {});
    return run;
  };

  /** The worker if it's alive, else null (and switch to the fallback for good). */
  const live = async () => {
    const mode = await ready;
    return mode === 'worker' && rpc ? rpc : null;
  };

  /**
   * A crash after start-up rejects the call, and later calls use the main thread.
   * @param {unknown} err
   */
  const afterCrash = (err) => {
    if (rpc && worker) useFallback(err);
    throw err;
  };

  return {
    analyze(buffer) {
      return enqueue(async () => {
        const channel = await live();
        if (!channel) return (await loadFallback()).analyzeBuffer(buffer);
        const reply = await channel.call({ op: 'analyze', buffer }, [buffer]).catch(afterCrash);
        return { result: reply.result, report: reply.report, anatomy: reply.anatomy ?? null };
      });
    },
    clean(buffer, options = {}) {
      return enqueue(async () => {
        const channel = await live();
        if (!channel) return (await loadFallback()).cleanBuffer(buffer, options, getReencode());
        const reply = await channel
          .call({ op: 'clean', buffer, options }, [buffer])
          .catch(afterCrash);
        if (reply.needsReencode && reply.buffer) {
          // The worker had no canvas: re-encode here with a normal <canvas>.
          return (await loadFallback()).cleanBuffer(reply.buffer, options, getReencode());
        }
        return { strip: reply.strip, verify: reply.verify, anatomy: reply.anatomy ?? null };
      });
    },
    terminate() {
      rpc?.close(new Error('The engine was stopped'));
      worker?.terminate?.();
      worker = null;
      rpc = null;
    },
    mode: () => ready,
  };
}
