/**
 * Clean many files one after the other. Pure logic: the actual cleaning is a function
 * passed in, so this can be tested without a browser.
 */

import { formatSize } from './format.js';

export const MAX_BATCH_FILES = 100;
export const MAX_BATCH_BYTES = 500 * 1024 * 1024;

/**
 * @typedef {object} BatchItem
 * @property {string} name
 * @property {number} size  bytes
 */

/**
 * @typedef {object} BatchProgress
 * @property {number} current  1-based position of the item being cleaned
 * @property {number} total    items that will be cleaned (skipped ones not counted)
 * @property {string} name
 * @property {number} done
 * @property {number} failed
 */

/**
 * @typedef {object} BatchResult
 * @property {number} done
 * @property {Array<{name: string, error: string}>} failed
 * @property {number} skipped
 * @property {boolean} cancelled
 * @property {string|null} limitError  set when nothing was processed because of the limits
 */

/**
 * A friendly message when a batch is too big, else null.
 * @param {BatchItem[]} items
 * @returns {string|null}
 */
export function checkBatchLimits(items) {
  if (items.length > MAX_BATCH_FILES) {
    return `That's ${items.length} files. Please clean at most ${MAX_BATCH_FILES} at a time.`;
  }
  const total = items.reduce((sum, item) => sum + (item.size || 0), 0);
  if (total > MAX_BATCH_BYTES) {
    return `These files add up to ${formatSize(total)}. Please clean at most ${formatSize(MAX_BATCH_BYTES)} at a time.`;
  }
  return null;
}

/**
 * @template {BatchItem} T
 * @param {T[]} items
 * @param {(item: T, index: number) => Promise<{ok: boolean, error?: string|null}|void>} worker
 *   cleans one item; a rejected promise or `{ok: false}` counts as a failure
 * @param {object} [options]
 * @param {(item: T) => boolean} [options.shouldSkip]  e.g. already clean
 * @param {(progress: BatchProgress) => void} [options.onProgress]
 * @param {AbortSignal} [options.signal]  stops before the next item
 * @returns {Promise<BatchResult>}
 */
export async function runBatch(items, worker, { shouldSkip, onProgress, signal } = {}) {
  const todo = items.filter((item) => !shouldSkip?.(item));
  /** @type {BatchResult} */
  const result = {
    done: 0,
    failed: [],
    skipped: items.length - todo.length,
    cancelled: false,
    limitError: checkBatchLimits(todo),
  };
  if (result.limitError) return result;

  for (let i = 0; i < todo.length; i += 1) {
    if (signal?.aborted) {
      result.cancelled = true;
      break;
    }
    const item = todo[i];
    onProgress?.({
      current: i + 1,
      total: todo.length,
      name: item.name,
      done: result.done,
      failed: result.failed.length,
    });
    try {
      const outcome = await worker(item, i);
      if (outcome && outcome.ok === false) {
        result.failed.push({ name: item.name, error: outcome.error || 'Could not be cleaned' });
      } else {
        result.done += 1;
      }
    } catch (err) {
      result.failed.push({
        name: item.name,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  if (signal?.aborted && result.done + result.failed.length < todo.length) result.cancelled = true;
  return result;
}
