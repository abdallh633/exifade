import { describe, expect, it, vi } from 'vitest';
import { MAX_BATCH_BYTES, MAX_BATCH_FILES, checkBatchLimits, runBatch } from '../src/core/batch.js';

const items = (n, extra = {}) =>
  Array.from({ length: n }, (_, i) => ({ name: `f${i + 1}.jpg`, size: 1000, ...extra }));

describe('runBatch', () => {
  it('processes items one by one, in order', async () => {
    const order = [];
    let running = 0;
    const worker = async (item) => {
      running += 1;
      expect(running).toBe(1); // never two at once
      await new Promise((r) => setTimeout(r, 1));
      order.push(item.name);
      running -= 1;
      return { ok: true };
    };
    const result = await runBatch(items(4), worker);
    expect(order).toEqual(['f1.jpg', 'f2.jpg', 'f3.jpg', 'f4.jpg']);
    expect(result).toEqual({ done: 4, failed: [], skipped: 0, cancelled: false, limitError: null });
  });

  it('one failing item does not stop the others', async () => {
    const worker = vi.fn(async (item) => {
      if (item.name === 'f2.jpg') throw new Error('boom');
      if (item.name === 'f3.jpg') return { ok: false, error: 'damaged' };
      return { ok: true };
    });
    const result = await runBatch(items(4), worker);
    expect(worker).toHaveBeenCalledTimes(4);
    expect(result.done).toBe(2);
    expect(result.failed).toEqual([
      { name: 'f2.jpg', error: 'boom' },
      { name: 'f3.jpg', error: 'damaged' },
    ]);
  });

  it('skips already-clean items', async () => {
    const list = items(3);
    list[1].clean = true;
    const worker = vi.fn(async () => ({ ok: true }));
    const result = await runBatch(list, worker, { shouldSkip: (item) => !!item.clean });
    expect(worker.mock.calls.map((c) => c[0].name)).toEqual(['f1.jpg', 'f3.jpg']);
    expect(result).toMatchObject({ done: 2, skipped: 1 });
  });

  it('reports progress before each item', async () => {
    const progress = [];
    await runBatch(items(3), async (item) => ({ ok: item.name !== 'f2.jpg' }), {
      onProgress: (p) => progress.push(p),
    });
    expect(progress).toEqual([
      { current: 1, total: 3, name: 'f1.jpg', done: 0, failed: 0 },
      { current: 2, total: 3, name: 'f2.jpg', done: 1, failed: 0 },
      { current: 3, total: 3, name: 'f3.jpg', done: 1, failed: 1 },
    ]);
  });

  it('can be cancelled mid-way: the current item finishes, the rest are not started', async () => {
    const controller = new AbortController();
    const worker = vi.fn(async (item) => {
      if (item.name === 'f2.jpg') controller.abort();
      return { ok: true };
    });
    const result = await runBatch(items(5), worker, { signal: controller.signal });
    expect(worker).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ done: 2, cancelled: true });
  });

  it('an already-aborted signal processes nothing', async () => {
    const controller = new AbortController();
    controller.abort();
    const worker = vi.fn();
    const result = await runBatch(items(2), worker, { signal: controller.signal });
    expect(worker).not.toHaveBeenCalled();
    expect(result.cancelled).toBe(true);
  });

  it('over the limits: a friendly message and nothing processed', async () => {
    const worker = vi.fn();
    const tooMany = await runBatch(items(MAX_BATCH_FILES + 1), worker);
    expect(tooMany.limitError).toMatch(/at most 100/);
    const tooBig = await runBatch(items(2, { size: MAX_BATCH_BYTES / 2 + 1 }), worker);
    expect(tooBig.limitError).toMatch(/at most 500\.0 MB/);
    expect(worker).not.toHaveBeenCalled();
  });

  it('skipped items do not count toward the limits', async () => {
    const list = items(MAX_BATCH_FILES + 5);
    list.slice(0, 10).forEach((item) => (item.clean = true));
    const result = await runBatch(list, async () => ({ ok: true }), {
      shouldSkip: (i) => !!i.clean,
    });
    expect(result).toMatchObject({ limitError: null, done: MAX_BATCH_FILES - 5, skipped: 10 });
  });
});

describe('checkBatchLimits', () => {
  it('allows exactly the limits', () => {
    expect(checkBatchLimits(items(MAX_BATCH_FILES))).toBeNull();
    expect(checkBatchLimits([{ name: 'a', size: MAX_BATCH_BYTES }])).toBeNull();
    expect(checkBatchLimits([])).toBeNull();
  });
});
