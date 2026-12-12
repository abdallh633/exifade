import { describe, expect, it, vi } from 'vitest';
import * as engineCore from '../src/core/engine.js';
import { PROTOCOL_VERSION, handleRequest } from '../src/core/engine.js';
import { FALLBACK_LOG, createEngine, createWorkerRpc } from '../src/ui/workerClient.js';
import { loadFixture } from './fixtures.js';

const bufferOf = (name) => loadFixture(name).buffer;

/** A fake worker that answers with the real request handler, like worker.js does. */
function fakeWorker({ reencode, beforeReply } = {}) {
  const worker = {
    onmessage: null,
    onerror: null,
    posted: [],
    terminate: vi.fn(),
    postMessage(message, transfer = []) {
      worker.posted.push({ message, transfer });
      queueMicrotask(async () => {
        const { reply, transfer: back } = await handleRequest(message, { reencode });
        worker.replies.push({ reply, transfer: back });
        await beforeReply?.(message);
        worker.onmessage?.({ data: reply });
      });
    },
    replies: [],
  };
  return worker;
}

const silent = { warn: vi.fn() };

describe('createWorkerRpc', () => {
  it('matches out-of-order replies by id', async () => {
    const worker = { postMessage: vi.fn(), onmessage: null, onerror: null };
    const rpc = createWorkerRpc(worker);
    const a = rpc.call({ op: 'x' });
    const b = rpc.call({ op: 'y' });
    const [first, second] = worker.postMessage.mock.calls.map((c) => c[0]);
    expect(first).toEqual({ op: 'x', id: 1 });
    expect(second).toEqual({ op: 'y', id: 2 });
    worker.onmessage({ data: { id: 2, ok: true, value: 'B' } });
    worker.onmessage({ data: { id: 1, ok: true, value: 'A' } });
    worker.onmessage({ data: { id: 99, ok: true } }); // unknown id: ignored
    expect((await a).value).toBe('A');
    expect((await b).value).toBe('B');
    expect(rpc.pending).toBe(0);
  });

  it('rejects error replies and passes the transfer list', async () => {
    const worker = { postMessage: vi.fn(), onmessage: null, onerror: null };
    const rpc = createWorkerRpc(worker);
    const buffer = new ArrayBuffer(4);
    const call = rpc.call({ op: 'clean', buffer }, [buffer]);
    expect(worker.postMessage.mock.calls[0][1]).toEqual([buffer]);
    worker.onmessage({ data: { id: 1, ok: false, error: 'nope' } });
    await expect(call).rejects.toThrow('nope');
  });

  it('a worker error rejects every pending call and later calls', async () => {
    const worker = { postMessage: vi.fn(), onmessage: null, onerror: null };
    const rpc = createWorkerRpc(worker);
    const a = rpc.call({ op: 'x' });
    const preventDefault = vi.fn();
    worker.onerror({ message: 'crashed', preventDefault });
    await expect(a).rejects.toThrow('crashed');
    await expect(rpc.call({ op: 'y' })).rejects.toThrow('crashed');
    expect(preventDefault).toHaveBeenCalled();
  });
});

describe('createEngine with a worker', () => {
  it('analyze and clean go through the worker, transferring buffers both ways', async () => {
    const worker = fakeWorker();
    const engine = createEngine({ workerFactory: () => worker, logger: silent });
    expect(await engine.mode()).toBe('worker');

    const buffer = bufferOf('gps_full.jpg');
    const { result, report } = await engine.analyze(buffer);
    expect(result.gps).not.toBeNull();
    expect(report.level).toBe('critical');
    const analyzeCall = worker.posted.find((p) => p.message.op === 'analyze');
    expect(analyzeCall.transfer).toEqual([buffer]);

    const cleanInput = bufferOf('gps_full.jpg');
    const { strip, verify } = await engine.clean(cleanInput, { keepOrientation: true });
    expect(strip.ok).toBe(true);
    expect(strip.mimeType).toBe('image/jpeg');
    expect(verify.clean).toBe(true);
    const cleanCall = worker.posted.find((p) => p.message.op === 'clean');
    expect(cleanCall.transfer).toEqual([cleanInput]);
    expect(cleanCall.message.options).toEqual({ keepOrientation: true });
    const cleanReply = worker.replies.find((r) => r.reply.strip);
    expect(cleanReply.transfer).toHaveLength(1);
    expect(cleanReply.transfer[0].byteLength).toBe(strip.bytes.length);
    expect(silent.warn).not.toHaveBeenCalled();
  });

  it('runs one call at a time', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const worker = fakeWorker({
      beforeReply: async () => {
        maxInFlight = Math.max(maxInFlight, inFlight);
      },
    });
    const post = worker.postMessage;
    worker.postMessage = (m, t) => {
      if (m.op !== 'ping') inFlight += 1;
      post(m, t);
    };
    const onmessage = (event) => {
      inFlight = Math.max(0, inFlight - (event.data.result || event.data.strip ? 1 : 0));
    };
    const engine = createEngine({ workerFactory: () => worker, logger: silent });
    await engine.mode();
    const original = worker.onmessage;
    worker.onmessage = (event) => {
      onmessage(event);
      original(event);
    };
    await Promise.all([
      engine.analyze(bufferOf('clean.jpg')),
      engine.analyze(bufferOf('clean.png')),
      engine.clean(bufferOf('clean.webp')),
    ]);
    expect(maxInFlight).toBe(1);
  });

  it('worker errors reject the call', async () => {
    const worker = fakeWorker();
    const engine = createEngine({ workerFactory: () => worker, logger: silent });
    await engine.mode();
    worker.postMessage = (message) => {
      queueMicrotask(() => worker.onmessage({ data: { id: message.id, ok: false, error: 'bad' } }));
    };
    await expect(engine.analyze(new ArrayBuffer(1))).rejects.toThrow('bad');
  });

  it('a worker without a canvas hands the file back and the page re-encodes it', async () => {
    const worker = fakeWorker(); // no reencode in the "worker"
    const reencode = vi.fn(async () => ({
      bytes: loadFixture('clean.jpg'),
      mimeType: 'image/jpeg',
    }));
    const engine = createEngine({ workerFactory: () => worker, reencode, logger: silent });
    const { strip, verify } = await engine.clean(bufferOf('bad_length.jpg'));
    const reply = worker.replies.find((r) => r.reply.needsReencode);
    expect(reply.transfer).toContain(reply.reply.buffer);
    expect(reencode).toHaveBeenCalledWith(expect.any(Uint8Array), 'image/jpeg');
    expect(strip).toMatchObject({ ok: true, method: 'reencode', mimeType: 'image/jpeg' });
    expect(verify.clean).toBe(true);
  });

  it('a worker with a canvas re-encodes inside the worker', async () => {
    const workerReencode = vi.fn(async () => ({
      bytes: loadFixture('clean.png'),
      mimeType: 'image/png',
    }));
    const pageReencode = vi.fn();
    const worker = fakeWorker({ reencode: workerReencode });
    const engine = createEngine({
      workerFactory: () => worker,
      reencode: pageReencode,
      logger: silent,
    });
    const { strip } = await engine.clean(bufferOf('bad_length.jpg'));
    expect(strip.method).toBe('reencode');
    expect(workerReencode).toHaveBeenCalled();
    expect(pageReencode).not.toHaveBeenCalled();
  });

  it('a crash after start-up rejects that call, then later calls run on the main thread', async () => {
    const worker = fakeWorker();
    const logger = { warn: vi.fn() };
    const engine = createEngine({ workerFactory: () => worker, logger });
    await engine.mode();
    worker.postMessage = () => queueMicrotask(() => worker.onerror({ message: 'out of memory' }));
    await expect(engine.analyze(bufferOf('clean.jpg'))).rejects.toThrow('out of memory');
    const { report } = await engine.analyze(bufferOf('gps_full.jpg'));
    expect(report.level).toBe('critical');
    expect(worker.terminate).toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });
});

describe('createEngine fallback', () => {
  it('uses the main thread when the factory throws, and logs once', async () => {
    const logger = { warn: vi.fn() };
    const loadFallback = vi.fn(async () => engineCore);
    const engine = createEngine({
      workerFactory: () => {
        throw new Error('no workers here');
      },
      loadFallback,
      logger,
    });
    expect(await engine.mode()).toBe('fallback');
    const { report } = await engine.analyze(bufferOf('gps_full.jpg'));
    expect(report.level).toBe('critical');
    const { verify } = await engine.clean(bufferOf('gps_full.jpg'));
    expect(verify.clean).toBe(true);
    expect(loadFallback).toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0][0]).toBe(FALLBACK_LOG);
  });

  it('uses the main thread when the worker errors at start-up (e.g. a 404)', async () => {
    const worker = {
      onmessage: null,
      onerror: null,
      terminate: vi.fn(),
      postMessage: () => queueMicrotask(() => worker.onerror({ message: 'failed to load' })),
    };
    const engine = createEngine({ workerFactory: () => worker, logger: silent });
    expect(await engine.mode()).toBe('fallback');
    expect(worker.terminate).toHaveBeenCalled();
    const { report } = await engine.analyze(bufferOf('clean.jpg'));
    expect(report.score).toBe(0);
  });

  it('uses the main thread when the worker never answers', async () => {
    const worker = { onmessage: null, onerror: null, postMessage: () => {}, terminate: vi.fn() };
    const engine = createEngine({
      workerFactory: () => worker,
      readyTimeoutMs: 10,
      logger: silent,
    });
    expect(await engine.mode()).toBe('fallback');
  });

  it('the fallback re-encodes damaged files with the page re-encoder', async () => {
    const reencode = vi.fn(async () => ({
      bytes: loadFixture('clean.jpg'),
      mimeType: 'image/jpeg',
    }));
    const engine = createEngine({
      workerFactory: () => {
        throw new Error('x');
      },
      reencode,
      logger: silent,
    });
    const { strip } = await engine.clean(bufferOf('bad_length.jpg'));
    expect(strip.method).toBe('reencode');
  });
});

describe('handleRequest', () => {
  it('answers ping with whether it can re-encode', async () => {
    expect((await handleRequest({ id: 1, op: 'ping' })).reply).toEqual({
      id: 1,
      ok: true,
      canReencode: false,
      version: PROTOCOL_VERSION,
    });
  });

  it('analyze and clean replies carry the file anatomy (protocol 2)', async () => {
    const analyzed = (
      await handleRequest({ id: 5, op: 'analyze', buffer: bufferOf('gps_full.jpg') })
    ).reply;
    expect(analyzed.anatomy.format).toBe('jpeg');
    expect(analyzed.anatomy.segments.map((s) => s.block)).toContain('exif');
    const cleaned = (await handleRequest({ id: 6, op: 'clean', buffer: bufferOf('gps_full.jpg') }))
      .reply;
    expect(cleaned.anatomy.total).toBe(cleaned.strip.cleanedSize);
    expect(cleaned.anatomy.segments.map((s) => s.block)).not.toContain('exif');
  });

  it('a worker that speaks another protocol version is not used', async () => {
    const worker = {
      onmessage: null,
      onerror: null,
      terminate: vi.fn(),
      postMessage(message) {
        queueMicrotask(() =>
          worker.onmessage?.({ data: { id: message.id, ok: true, version: 1 } }),
        );
      },
    };
    const logger = { warn: vi.fn() };
    const engine = createEngine({ workerFactory: () => worker, logger });
    expect(await engine.mode()).toBe('fallback');
    expect(worker.terminate).toHaveBeenCalled();
    const { anatomy } = await engine.analyze(bufferOf('gps_full.jpg'));
    expect(anatomy.format).toBe('jpeg');
  });

  it('unknown operations and bad messages give ok false, never throw', async () => {
    expect((await handleRequest({ id: 2, op: 'nope' })).reply).toMatchObject({ id: 2, ok: false });
    expect((await handleRequest(null)).reply.ok).toBe(false);
    expect((await handleRequest({ id: 3, op: 'clean', buffer: 'not a buffer' })).reply.id).toBe(3);
  });

  it('never asks the page to re-encode a file that is not an image', async () => {
    const { reply } = await handleRequest({
      id: 4,
      op: 'clean',
      buffer: bufferOf('not_image.txt'),
    });
    expect(reply.strip.ok).toBe(false);
    expect(reply.needsReencode).toBeUndefined();
  });
});
