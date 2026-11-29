// Small in-memory TTL cache (per-process) used to avoid re-querying a source for the same skill.
export class TtlCache {
  constructor(ttlMs = 60 * 60 * 1000, maxEntries = 500) { this.ttlMs = ttlMs; this.max = maxEntries; this.map = new Map(); }
  get(key, now = Date.now()) {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (hit.expires <= now) { this.map.delete(key); return undefined; }
    return hit.value;
  }
  set(key, value, now = Date.now()) {
    if (this.map.size >= this.max) this.map.delete(this.map.keys().next().value);
    this.map.set(key, { value, expires: now + this.ttlMs });
  }
  async wrap(key, fn) {
    const cached = this.get(key);
    if (cached !== undefined) return cached;
    const value = await fn();
    this.set(key, value);
    return value;
  }
  clear() { this.map.clear(); }
}

export const courseCache = new TtlCache();
