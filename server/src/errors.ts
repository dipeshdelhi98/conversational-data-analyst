import type { ErrorCode } from '@cda/shared';

/** An error whose message is safe to show to the user. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly status: number,
    message: string,
    readonly suggestions?: string[],
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class UnsupportedQuestionError extends AppError {
  constructor(message: string, suggestions?: string[]) {
    super('UNSUPPORTED_QUESTION', 422, message, suggestions);
    this.name = 'UnsupportedQuestionError';
  }
}
