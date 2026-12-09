/** A user-facing beat generation failure: HTTP status, stable code and a safe message (never a key). */
export class BeatGenerationError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** Reads a server-side env value as a trimmed string ('' when unset). */
export function readEnv(env, name) {
  const value = env?.[name]
  return typeof value === 'string' ? value.trim() : ''
}
