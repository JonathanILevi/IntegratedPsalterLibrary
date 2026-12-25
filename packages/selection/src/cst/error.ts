/** Error encountered during selection parsing or manipulation. */
export class SelectionError extends Error {
  constructor(message: string) {
    super(`Syntax error: ${message}`);
    this.name = 'SelectionError';
  }
}
