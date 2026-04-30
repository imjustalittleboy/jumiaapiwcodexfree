export class AppError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode = 409,
  ) {
    super(message);
  }
}

export function badRequest(code: string, message: string): AppError {
  return new AppError(code, message, 400);
}

export function notFound(code: string, message: string): AppError {
  return new AppError(code, message, 404);
}

export function conflict(code: string, message: string): AppError {
  return new AppError(code, message, 409);
}

export function failedDependency(code: string, message: string): AppError {
  return new AppError(code, message, 424);
}
