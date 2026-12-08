/**
 * The one error type the strippers throw. Only the dispatcher (strip/index.js) catches it.
 */
export class StripError extends Error {
  /**
   * @param {'malformed'|'unsupported'} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'StripError';
    this.code = code;
  }
}
