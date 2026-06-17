/**
 * SewTape Cache Module
 * In-memory cache with TTL, key templates, and stats
 */

class CacheStore {
  constructor() {
    this.store = new Map();   // key -> { value, expiresAt, hits, createdAt }
    this.stats = { hits: 0, misses: 0, sets: 0, evictions: 0 };

    // Cleanup expired entries every 60 seconds
    this._cleanupInterval = setInterval(() => this._cleanup(), 60000);
  }

  // ==================== CORE ====================

  get(key) {
    const entry = this.store.get(key);
    if (!entry) {
      this.stats.misses++;
      return null;
    }
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.stats.misses++;
      this.stats.evictions++;
      return null;
    }
    entry.hits++;
    this.stats.hits++;
    return entry.value;
  }

  set(key, value, ttlSeconds) {
    const expiresAt = ttlSeconds > 0 ? Date.now() + (ttlSeconds * 1000) : null;
    this.store.set(key, {
      value,
      expiresAt,
      hits: 0,
      createdAt: Date.now()
    });
    this.stats.sets++;
  }

  delete(key) {
    return this.store.delete(key);
  }

  clear() {
    const count = this.store.size;
    this.store.clear();
    return count;
  }

  // ==================== KEY GENERATION ====================

  /**
   * Generate cache key from a template and request context.
   *
   * Template tokens:
   *   {{ip}}           - client IP (req.ip / req.connection.remoteAddress)
   *   {{path}}         - request path
   *   {{method}}       - HTTP method
   *   {{body.X}}       - field X from request body
   *   {{query.X}}      - query parameter X
   *   {{header.X}}     - request header X
   *   {{params.X}}     - URL parameter X
   *
   * Example templates:
   *   "user:{{ip}}:{{body.userId}}"
   *   "products:{{query.category}}:{{query.page}}"
   *   "static:{{path}}"
   */
  generateKey(template, req) {
    if (!template || template.trim() === '') {
      // Default: method + path + sorted body hash
      const bodyStr = req.body ? JSON.stringify(req.body, Object.keys(req.body || {}).sort()) : '';
      return `${req.method}:${req.path}:${bodyStr}`;
    }

    return template.replace(/\{\{(.+?)\}\}/g, (match, token) => {
      const t = token.trim();

      if (t === 'ip') {
        return req.ip || req.connection?.remoteAddress || 'unknown';
      }
      if (t === 'path') {
        return req.path || '';
      }
      if (t === 'method') {
        return req.method || '';
      }
      if (t.startsWith('body.')) {
        const field = t.slice(5);
        return _deepGet(req.body, field) ?? '';
      }
      if (t.startsWith('query.')) {
        const field = t.slice(6);
        return req.query?.[field] ?? '';
      }
      if (t.startsWith('header.')) {
        const field = t.slice(7);
        return req.headers?.[field.toLowerCase()] ?? '';
      }
      if (t.startsWith('params.')) {
        const field = t.slice(7);
        return req.params?.[field] ?? '';
      }

      return match; // unknown token — keep raw
    });
  }

  // ==================== STATS & LISTING ====================

  getStats() {
    return {
      totalKeys: this.store.size,
      hits: this.stats.hits,
      misses: this.stats.misses,
      sets: this.stats.sets,
      evictions: this.stats.evictions,
      hitRate: this.stats.hits + this.stats.misses > 0
        ? ((this.stats.hits / (this.stats.hits + this.stats.misses)) * 100).toFixed(1) + '%'
        : '0%'
    };
  }

  /**
   * List all entries (without values, just metadata)
   */
  listEntries() {
    const entries = [];
    const now = Date.now();

    for (const [key, entry] of this.store) {
      const isExpired = entry.expiresAt && now > entry.expiresAt;
      entries.push({
        key,
        hits: entry.hits,
        createdAt: entry.createdAt,
        expiresAt: entry.expiresAt,
        ttlRemaining: entry.expiresAt ? Math.max(0, Math.floor((entry.expiresAt - now) / 1000)) : null,
        isExpired,
        sizeBytes: Buffer.byteLength(JSON.stringify(entry.value), 'utf8')
      });
    }

    return entries.sort((a, b) => b.hits - a.hits);
  }

  /**
   * Purge expired entries manually
   */
  _cleanup() {
    const now = Date.now();
    for (const [key, entry] of this.store) {
      if (entry.expiresAt && now > entry.expiresAt) {
        this.store.delete(key);
        this.stats.evictions++;
      }
    }
  }

  destroy() {
    clearInterval(this._cleanupInterval);
    this.store.clear();
  }
}

// ==================== HELPERS ====================

function _deepGet(obj, path) {
  if (!obj) return undefined;
  const keys = path.split('.');
  let val = obj;
  for (const k of keys) {
    if (val == null) return undefined;
    val = val[k];
  }
  return val;
}

// Singleton
module.exports = new CacheStore();
