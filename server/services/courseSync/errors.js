// Thrown when a source cannot be used at all (no credentials, blocked, endpoint gone).
// The sync manager reacts by falling back to the cached catalog instead of pretending success.
export class SourceUnavailableError extends Error {
  constructor(platform, reason) {
    super(`${platform} unavailable: ${reason}`);
    this.name = 'SourceUnavailableError';
    this.platform = platform;
  }
}
