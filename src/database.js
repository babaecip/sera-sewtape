const Database = require('better-sqlite3');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const DB_PATH = path.join(__dirname, '..', 'data', 'apis.db');

// Ensure data directory exists
const fs = require('fs');
const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS api_endpoints (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    method TEXT NOT NULL DEFAULT 'GET',
    path TEXT NOT NULL UNIQUE,
    enabled INTEGER DEFAULT 1,

    -- Phase 1: Parsing
    parse_config TEXT DEFAULT '{}',

    -- Phase 2: Processing
    process_config TEXT DEFAULT '{}',

    -- Phase 3: Output
    output_config TEXT DEFAULT '{}',

    -- DB connection (optional)
    db_config TEXT DEFAULT '{}',

    -- Cache configuration
    cache_config TEXT DEFAULT '{}',

    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS api_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    endpoint_id TEXT,
    method TEXT,
    path TEXT,
    request_body TEXT,
    request_headers TEXT,
    response_body TEXT,
    response_status INTEGER,
    duration_ms INTEGER,
    error TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (endpoint_id) REFERENCES api_endpoints(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS db_connections (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'sqlite',
    host TEXT,
    port INTEGER,
    database TEXT,
    username TEXT,
    password TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS cache_connections (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'memory',
    host TEXT,
    port INTEGER,
    password TEXT,
    db_index INTEGER DEFAULT 0,
    key_prefix TEXT DEFAULT '',
    default_ttl INTEGER DEFAULT 60,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS environments (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    name TEXT NOT NULL,
    variables TEXT DEFAULT '{}',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS forms (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    slug TEXT NOT NULL UNIQUE,
    visibility TEXT DEFAULT 'public',
    access_token TEXT DEFAULT '',
    fields_config TEXT DEFAULT '[]',
    submit_action TEXT DEFAULT '{}',
    success_message TEXT DEFAULT 'Thank you for your submission!',
    redirect_url TEXT DEFAULT '',
    enabled INTEGER DEFAULT 1,
    project_id TEXT DEFAULT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS form_submissions (
    id TEXT PRIMARY KEY,
    form_id TEXT NOT NULL,
    data TEXT DEFAULT '{}',
    ip_address TEXT DEFAULT '',
    user_agent TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (form_id) REFERENCES forms(id) ON DELETE CASCADE
  );
`);

// Migration: add cache_config column if missing
try {
  db.prepare("SELECT cache_config FROM api_endpoints LIMIT 1").get();
} catch {
  db.exec("ALTER TABLE api_endpoints ADD COLUMN cache_config TEXT DEFAULT '{}'");
}
// Migration: add project_id column if missing
try {
  db.prepare("SELECT project_id FROM api_endpoints LIMIT 1").get();
} catch {
  db.exec("ALTER TABLE api_endpoints ADD COLUMN project_id TEXT DEFAULT NULL");
}
// ==================== ENDPOINT CRUD ====================
const EndpointModel = {
  getAll() {
    return db.prepare('SELECT * FROM api_endpoints ORDER BY created_at DESC').all();
  },

  getById(id) {
    return db.prepare('SELECT * FROM api_endpoints WHERE id = ?').get(id);
  },

  getByPath(path) {
    return db.prepare('SELECT * FROM api_endpoints WHERE path = ? AND enabled = 1').get(path);
  },

  create(data) {
    const id = uuidv4();
    db.prepare(`
      INSERT INTO api_endpoints (id, name, method, path, parse_config, process_config, output_config, db_config, cache_config, project_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, data.name, data.method || 'GET', data.path, 
           JSON.stringify(data.parse_config || {}),
           JSON.stringify(data.process_config || {}),
           JSON.stringify(data.output_config || {}),
           JSON.stringify(data.db_config || {}),
           JSON.stringify(data.cache_config || {}),
           data.project_id || null);
    return this.getById(id);
  },

  update(id, data) {
    const fields = [];
    const values = [];

    if (data.name !== undefined) { fields.push('name = ?'); values.push(data.name); }
    if (data.method !== undefined) { fields.push('method = ?'); values.push(data.method); }
    if (data.path !== undefined) { fields.push('path = ?'); values.push(data.path); }
    if (data.enabled !== undefined) { fields.push('enabled = ?'); values.push(data.enabled ? 1 : 0); }
    if (data.parse_config !== undefined) { fields.push('parse_config = ?'); values.push(JSON.stringify(data.parse_config)); }
    if (data.process_config !== undefined) { fields.push('process_config = ?'); values.push(JSON.stringify(data.process_config)); }
    if (data.output_config !== undefined) { fields.push('output_config = ?'); values.push(JSON.stringify(data.output_config)); }
    if (data.db_config !== undefined) { fields.push('db_config = ?'); values.push(JSON.stringify(data.db_config)); }
    if (data.cache_config !== undefined) { fields.push('cache_config = ?'); values.push(JSON.stringify(data.cache_config)); }
    if (data.project_id !== undefined) { fields.push('project_id = ?'); values.push(data.project_id || null); }

    fields.push("updated_at = datetime('now')");
    values.push(id);

    db.prepare(`UPDATE api_endpoints SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    return this.getById(id);
  },

  delete(id) {
    return db.prepare('DELETE FROM api_endpoints WHERE id = ?').run(id);
  },

  toggleEnabled(id) {
    db.prepare('UPDATE api_endpoints SET enabled = NOT enabled, updated_at = datetime(\'now\') WHERE id = ?').run(id);
    return this.getById(id);
  }
};

// ==================== LOGGING ====================
const LogModel = {
  create(data) {
    db.prepare(`
      INSERT INTO api_logs (endpoint_id, method, path, request_body, request_headers, response_body, response_status, duration_ms, error)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(data.endpoint_id, data.method, data.path, 
           JSON.stringify(data.request_body || {}),
           JSON.stringify(data.request_headers || {}),
           JSON.stringify(data.response_body || null),
           data.response_status || 200,
           data.duration_ms || 0,
           data.error || null);
  },

  getAll(limit = 100) {
    return db.prepare('SELECT * FROM api_logs ORDER BY created_at DESC LIMIT ?').all(limit);
  },

  getByEndpoint(endpointId, limit = 50) {
    return db.prepare('SELECT * FROM api_logs WHERE endpoint_id = ? ORDER BY created_at DESC LIMIT ?').all(endpointId, limit);
  },

  clear() {
    return db.prepare('DELETE FROM api_logs').run();
  }
};

// ==================== DB CONNECTIONS ====================
const DBConnectionModel = {
  getAll() {
    return db.prepare('SELECT * FROM db_connections ORDER BY created_at DESC').all();
  },

  getById(id) {
    return db.prepare('SELECT * FROM db_connections WHERE id = ?').get(id);
  },

  create(data) {
    const id = uuidv4();
    db.prepare(`
      INSERT INTO db_connections (id, name, type, host, port, database, username, password)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, data.name, data.type || 'sqlite', data.host, data.port, data.database, data.username, data.password);
    return this.getById(id);
  },

  update(id, data) {
    const fields = [];
    const values = [];

    if (data.name !== undefined) { fields.push('name = ?'); values.push(data.name); }
    if (data.type !== undefined) { fields.push('type = ?'); values.push(data.type); }
    if (data.host !== undefined) { fields.push('host = ?'); values.push(data.host); }
    if (data.port !== undefined) { fields.push('port = ?'); values.push(data.port); }
    if (data.database !== undefined) { fields.push('database = ?'); values.push(data.database); }
    if (data.username !== undefined) { fields.push('username = ?'); values.push(data.username); }
    if (data.password !== undefined) { fields.push('password = ?'); values.push(data.password); }

    values.push(id);
    if (fields.length > 0) {
      db.prepare(`UPDATE db_connections SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    }
    return this.getById(id);
  },

  delete(id) {
    return db.prepare('DELETE FROM db_connections WHERE id = ?').run(id);
  }
};

// ==================== PROJECTS ====================
const ProjectModel = {
  getAll() {
    return db.prepare('SELECT * FROM projects ORDER BY created_at DESC').all();
  },

  getById(id) {
    return db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
  },

  create(data) {
    const id = uuidv4();
    db.prepare(`
      INSERT INTO projects (id, name, description)
      VALUES (?, ?, ?)
    `).run(id, data.name, data.description || '');
    return this.getById(id);
  },

  update(id, data) {
    const fields = [];
    const values = [];
    if (data.name !== undefined) { fields.push('name = ?'); values.push(data.name); }
    if (data.description !== undefined) { fields.push('description = ?'); values.push(data.description); }
    fields.push("updated_at = datetime('now')");
    values.push(id);
    if (fields.length > 0) {
      db.prepare(`UPDATE projects SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    }
    return this.getById(id);
  },

  delete(id) {
    db.prepare('UPDATE api_endpoints SET project_id = NULL WHERE project_id = ?').run(id);
    db.prepare('DELETE FROM environments WHERE project_id = ?').run(id);
    return db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  },

  getEndpoints(projectId) {
    return db.prepare('SELECT * FROM api_endpoints WHERE project_id = ? ORDER BY created_at DESC').all(projectId);
  }
};

// ==================== ENVIRONMENTS ====================
const EnvironmentModel = {
  getAll() {
    return db.prepare('SELECT * FROM environments ORDER BY created_at DESC').all();
  },

  getById(id) {
    return db.prepare('SELECT * FROM environments WHERE id = ?').get(id);
  },

  getByProject(projectId) {
    return db.prepare('SELECT * FROM environments WHERE project_id = ? ORDER BY created_at DESC').all(projectId);
  },

  create(data) {
    const id = uuidv4();
    db.prepare(`
      INSERT INTO environments (id, project_id, name, variables)
      VALUES (?, ?, ?, ?)
    `).run(id, data.project_id, data.name, JSON.stringify(data.variables || {}));
    return this.getById(id);
  },

  update(id, data) {
    const fields = [];
    const values = [];
    if (data.name !== undefined) { fields.push('name = ?'); values.push(data.name); }
    if (data.project_id !== undefined) { fields.push('project_id = ?'); values.push(data.project_id); }
    if (data.variables !== undefined) { fields.push('variables = ?'); values.push(JSON.stringify(data.variables)); }
    fields.push("updated_at = datetime('now')");
    values.push(id);
    if (fields.length > 0) {
      db.prepare(`UPDATE environments SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    }
    return this.getById(id);
  },

  delete(id) {
    return db.prepare('DELETE FROM environments WHERE id = ?').run(id);
  }
};

// ==================== CACHE CONNECTIONS ====================
const CacheConnectionModel = {
  getAll() {
    return db.prepare('SELECT * FROM cache_connections ORDER BY created_at DESC').all();
  },

  getById(id) {
    return db.prepare('SELECT * FROM cache_connections WHERE id = ?').get(id);
  },

  create(data) {
    const id = uuidv4();
    db.prepare(`
      INSERT INTO cache_connections (id, name, type, host, port, password, db_index, key_prefix, default_ttl)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, data.name, data.type || 'memory', data.host, data.port, data.password,
           data.db_index || 0, data.key_prefix || '', data.default_ttl || 60);
    return this.getById(id);
  },

  update(id, data) {
    const fields = [];
    const values = [];

    if (data.name !== undefined) { fields.push('name = ?'); values.push(data.name); }
    if (data.type !== undefined) { fields.push('type = ?'); values.push(data.type); }
    if (data.host !== undefined) { fields.push('host = ?'); values.push(data.host); }
    if (data.port !== undefined) { fields.push('port = ?'); values.push(data.port); }
    if (data.password !== undefined) { fields.push('password = ?'); values.push(data.password); }
    if (data.db_index !== undefined) { fields.push('db_index = ?'); values.push(data.db_index); }
    if (data.key_prefix !== undefined) { fields.push('key_prefix = ?'); values.push(data.key_prefix); }
    if (data.default_ttl !== undefined) { fields.push('default_ttl = ?'); values.push(data.default_ttl); }

    values.push(id);
    if (fields.length > 0) {
      db.prepare(`UPDATE cache_connections SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    }
    return this.getById(id);
  },

  delete(id) {
    return db.prepare('DELETE FROM cache_connections WHERE id = ?').run(id);
  }
};

// ==================== SETTINGS (Token Auth) ====================
const SettingModel = {
  get(key) {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? row.value : null;
  },

  set(key, value) {
    db.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)`).run(key, value);
  },

  getAll() {
    const rows = db.prepare('SELECT * FROM settings').all();
    const obj = {};
    rows.forEach(r => { obj[r.key] = r.value; });
    return obj;
  }
};

// ==================== FORMS ====================
const FormModel = {
  getAll() {
    return db.prepare('SELECT * FROM forms ORDER BY created_at DESC').all();
  },

  getById(id) {
    return db.prepare('SELECT * FROM forms WHERE id = ?').get(id);
  },

  getBySlug(slug) {
    return db.prepare('SELECT * FROM forms WHERE slug = ? AND enabled = 1').get(slug);
  },

  create(data) {
    const id = uuidv4();
    let slug = data.slug || data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

    // Ensure slug uniqueness
    const existing = this.getBySlug(slug);
    if (existing) {
      slug = slug + '-' + Date.now().toString(36);
    }

    db.prepare(`
      INSERT INTO forms (id, name, description, slug, visibility, access_token, fields_config, submit_action, success_message, redirect_url, enabled, project_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, data.name, data.description || '', slug,
           data.visibility || 'public', data.access_token || '',
           JSON.stringify(data.fields_config || []),
           JSON.stringify(data.submit_action || {}),
           data.success_message || 'Thank you for your submission!',
           data.redirect_url || '', data.enabled !== undefined ? (data.enabled ? 1 : 0) : 1,
           data.project_id || null);
    return this.getById(id);
  },

  update(id, data) {
    const fields = [];
    const values = [];

    if (data.name !== undefined) { fields.push('name = ?'); values.push(data.name); }
    if (data.description !== undefined) { fields.push('description = ?'); values.push(data.description); }
    if (data.slug !== undefined) { fields.push('slug = ?'); values.push(data.slug); }
    if (data.visibility !== undefined) { fields.push('visibility = ?'); values.push(data.visibility); }
    if (data.access_token !== undefined) { fields.push('access_token = ?'); values.push(data.access_token); }
    if (data.fields_config !== undefined) { fields.push('fields_config = ?'); values.push(JSON.stringify(data.fields_config)); }
    if (data.submit_action !== undefined) { fields.push('submit_action = ?'); values.push(JSON.stringify(data.submit_action)); }
    if (data.success_message !== undefined) { fields.push('success_message = ?'); values.push(data.success_message); }
    if (data.redirect_url !== undefined) { fields.push('redirect_url = ?'); values.push(data.redirect_url); }
    if (data.enabled !== undefined) { fields.push('enabled = ?'); values.push(data.enabled ? 1 : 0); }
    if (data.project_id !== undefined) { fields.push('project_id = ?'); values.push(data.project_id || null); }

    fields.push("updated_at = datetime('now')");
    values.push(id);

    if (fields.length > 0) {
      db.prepare(`UPDATE forms SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    }
    return this.getById(id);
  },

  delete(id) {
    return db.prepare('DELETE FROM forms WHERE id = ?').run(id);
  },

  toggleEnabled(id) {
    db.prepare("UPDATE forms SET enabled = NOT enabled, updated_at = datetime('now') WHERE id = ?").run(id);
    return this.getById(id);
  },

  // Submissions
  getSubmissions(formId, limit = 100) {
    return db.prepare('SELECT * FROM form_submissions WHERE form_id = ? ORDER BY created_at DESC LIMIT ?').all(formId, limit);
  },

  getAllSubmissions(limit = 100) {
    return db.prepare(`
      SELECT fs.*, f.name as form_name, f.slug as form_slug
      FROM form_submissions fs
      JOIN forms f ON fs.form_id = f.id
      ORDER BY fs.created_at DESC LIMIT ?
    `).all(limit);
  },

  getSubmissionCount(formId) {
    const row = db.prepare('SELECT COUNT(*) as count FROM form_submissions WHERE form_id = ?').get(formId);
    return row ? row.count : 0;
  },

  createSubmission(formId, data, ip, userAgent) {
    const id = uuidv4();
    db.prepare(`
      INSERT INTO form_submissions (id, form_id, data, ip_address, user_agent)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, formId, JSON.stringify(data), ip || '', userAgent || '');
    return this.getSubmissionById(id);
  },

  getSubmissionById(id) {
    return db.prepare('SELECT * FROM form_submissions WHERE id = ?').get(id);
  },

  deleteSubmission(id) {
    return db.prepare('DELETE FROM form_submissions WHERE id = ?').run(id);
  },

  clearSubmissions(formId) {
    return db.prepare('DELETE FROM form_submissions WHERE form_id = ?').run(formId);
  }
};

module.exports = { db, EndpointModel, LogModel, DBConnectionModel, CacheConnectionModel, ProjectModel, EnvironmentModel, SettingModel, FormModel };
