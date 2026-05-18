export class MissingEnvError extends Error {
  constructor(public readonly envVar: string) {
    super(`Missing required environment variable: ${envVar}`);
    this.name = "MissingEnvError";
  }
}

export class PaySpongeRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body?: unknown,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "PaySpongeRequestError";
  }
}

export class PaySpongeSignatureError extends Error {
  constructor(message = "PaySponge webhook signature mismatch") {
    super(message);
    this.name = "PaySpongeSignatureError";
  }
}

export function isMissingEnvError(err: unknown): err is MissingEnvError {
  return err instanceof MissingEnvError;
}

export function isPaySpongeRequestError(err: unknown): err is PaySpongeRequestError {
  return err instanceof PaySpongeRequestError;
}

export function isPaySpongeSignatureError(err: unknown): err is PaySpongeSignatureError {
  return err instanceof PaySpongeSignatureError;
}
