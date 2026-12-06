// code is one of: BAD_INPUT, NOT_FOUND, CONFLICT, UNAUTHENTICATED
export class AppError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
