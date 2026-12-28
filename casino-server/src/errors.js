// An error the player's browser should hear about: an HTTP status and a short code.
export class GameError extends Error {
  constructor(status, code, extra = {}) {
    super(code);
    this.status = status;
    this.body = { error: code, ...extra };
  }
}

// Express knows an error handler by its four parameters.
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof GameError) {
    if (error.body.retryAfter) res.set('Retry-After', String(error.body.retryAfter));
    return res.status(error.status).json(error.body);
  }
  // Broken or too large JSON, reported by express.json().
  if (error.status >= 400 && error.status < 500) return res.status(error.status).json({ error: 'bad_request' });
  console.error(error);
  return res.status(500).json({ error: 'server_error' });
}
