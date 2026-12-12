/**
 * Version of the worker request/reply shapes (core/engine.js ↔ ui/workerClient.js).
 * Bumped when a reply gains or changes a field, so a worker script from another release
 * (a stale cache) is noticed and the page uses its own copy of the engine instead.
 * Its own tiny module, so the page can import it without pulling in the engine.
 *
 * 1: ping/analyze/clean (Step 09). 2: analyze and clean replies carry `anatomy` (Step 12).
 */
export const PROTOCOL_VERSION = 2;
