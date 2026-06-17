/**
 * Phase 2: Processor Module
 * Handles HTTP requests to third parties and DB queries
 */
const fetch = require('node-fetch');
const Database = require('better-sqlite3');

class Processor {
  /**
   * Phase 2 multi-action processor.
   * process_config format:
   * {
   *   actions: [
   *     { type: 'http', label: 'Fetch User', http: { method, url, headers, body, timeout } },
   *     { type: 'database', label: 'Get Orders', database: { sqlite_path, connection_id, query, params } },
   *     ... more actions
   *   ]
   * }
   * Each action result is accessible in subsequent actions via:
   *   {{_actions.0.data}}  — by index
   *   {{_actions_label.LabelName.data}}  — by label
   *   {{_last.data}}  — last result
   */
  static async process(processConfig, variables) {
    // Normalize: wrap legacy single-action into actions array
    let actions = processConfig.actions;
    if (!Array.isArray(actions) || actions.length === 0) {
      if (processConfig.type && processConfig.type !== 'none') {
        actions = [{ type: processConfig.type, label: processConfig.label || 'Action 1', [processConfig.type]: processConfig[processConfig.type] || {} }];
      } else {
        return { data: variables, source: 'passthrough', actionResults: [] };
      }
    }

    const actionResults = [];
    let lastResult = null;

    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];
      const label = action.label || `Action ${i + 1}`;

      // Build merged variables: original + all previous action results
      const mergedVars = { ...variables };
      if (actionResults.length > 0) {
        mergedVars._actions = actionResults.map(r => r.data);
        mergedVars._actions_label = {};
        for (let j = 0; j < actionResults.length; j++) {
          const lbl = actions[j]?.label || `Action ${j + 1}`;
          mergedVars._actions_label[lbl] = { data: actionResults[j].data, status: actionResults[j].status, error: actionResults[j].error };
        }
        mergedVars._last = lastResult.data;
      }

      let result;
      try {
        switch (action.type) {
          case 'http':
            result = await Processor.processHTTP(action.http || {}, mergedVars);
            break;
          case 'database':
            result = Processor.processDatabase(action.database || {}, mergedVars);
            break;
          default:
            result = { data: mergedVars, source: 'passthrough' };
        }
      } catch (err) {
        result = { data: null, error: err.message, source: action.type };
      }

      result.label = label;
      result.step = i;
      actionResults.push(result);
      lastResult = result;

      if (result.error) break;
    }

    return {
      data: lastResult ? (lastResult.data || variables) : variables,
      source: 'multi-action',
      actionResults,
      lastResult: lastResult ? lastResult.data : null
    };
  }

  /**
   * Make HTTP request to third-party API
   */
  static async processHTTP(httpConfig, variables) {
    const {
      method = 'GET',
      url = '',
      headers = {},
      body = {},
      timeout = 10000
    } = httpConfig;

    // Resolve URL with variables
    let resolvedUrl = Processor.resolveString(url, variables);
    
    // Resolve headers
    const resolvedHeaders = {};
    for (const [key, value] of Object.entries(headers)) {
      resolvedHeaders[Processor.resolveString(key, variables)] = Processor.resolveString(value, variables);
    }

    // Resolve body
    let resolvedBody = body;
    if (typeof body === 'string') {
      resolvedBody = Processor.resolveString(body, variables);
    } else if (typeof body === 'object' && body !== null) {
      resolvedBody = Processor.resolveObject(body, variables);
    }

    // Default content type
    if (!resolvedHeaders['Content-Type'] && !resolvedHeaders['content-type']) {
      resolvedHeaders['Content-Type'] = 'application/json';
    }

    const fetchOptions = {
      method: method.toUpperCase(),
      headers: resolvedHeaders,
      timeout
    };

    if (['POST', 'PUT', 'PATCH'].includes(method.toUpperCase())) {
      fetchOptions.body = typeof resolvedBody === 'string' ? resolvedBody : JSON.stringify(resolvedBody);
    }

    try {
      const response = await fetch(resolvedUrl, fetchOptions);
      const contentType = response.headers.get('content-type');
      let data;

      if (contentType && contentType.includes('application/json')) {
        data = await response.json();
      } else {
        data = await response.text();
      }

      return {
        data,
        status: response.status,
        headers: Object.fromEntries(response.headers),
        source: 'http',
        url: resolvedUrl,
        method: method.toUpperCase()
      };
    } catch (error) {
      return {
        data: null,
        error: error.message,
        source: 'http',
        url: resolvedUrl,
        method: method.toUpperCase()
      };
    }
  }

  /**
   * Execute database query
   */
  static processDatabase(dbConfig, variables) {
    const { connection_id, query = '', params = [], sqlite_path } = dbConfig;

    let db;

    try {
      // Support inline SQLite path for quick setup
      if (sqlite_path) {
        db = new Database(sqlite_path);
      } else if (connection_id) {
        // Load connection from DB
        const { DBConnectionModel } = require('./database');
        const conn = DBConnectionModel.getById(connection_id);
        if (!conn) {
          throw new Error(`DB connection ${connection_id} not found`);
        }

        if (conn.type === 'sqlite') {
          db = new Database(conn.database);
        } else {
          // For MySQL/PostgreSQL, we'd need different drivers
          throw new Error(`Database type '${conn.type}' not yet supported. Use SQLite.`);
        }
      } else {
        throw new Error('No database specified (provide connection_id or sqlite_path)');
      }

      // If params are specified, use prepared statement with ? placeholders
      // If no params, resolve template variables in the query directly
      let resolvedQuery;
      let boundParams;

      if (params.length > 0) {
        // Replace {{param}} in query with ? for prepared statement binding
        resolvedQuery = query;
        boundParams = params.map(p => {
          resolvedQuery = resolvedQuery.replace(
            new RegExp(`\\{\\{${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}\\}`, 'g'),
            '?'
          );
          return variables[p] !== undefined ? variables[p] : null;
        });
        // Resolve any remaining non-param variables
        resolvedQuery = Processor.resolveString(resolvedQuery, variables);
      } else {
        resolvedQuery = Processor.resolveString(query, variables);
        boundParams = [];
      }

      // Execute query
      let result;
      const trimmedQuery = resolvedQuery.trim().toUpperCase();

      if (trimmedQuery.startsWith('SELECT') || trimmedQuery.startsWith('PRAGMA')) {
        const stmt = db.prepare(resolvedQuery);
        result = boundParams.length > 0 ? stmt.all(...boundParams) : stmt.all();
      } else if (trimmedQuery.startsWith('INSERT')) {
        const stmt = db.prepare(resolvedQuery);
        const info = boundParams.length > 0 ? stmt.run(...boundParams) : stmt.run();
        result = { insertedId: info.lastInsertRowid, changes: info.changes };
      } else if (trimmedQuery.startsWith('UPDATE') || trimmedQuery.startsWith('DELETE')) {
        const stmt = db.prepare(resolvedQuery);
        const info = boundParams.length > 0 ? stmt.run(...boundParams) : stmt.run();
        result = { changes: info.changes };
      } else {
        const stmt = db.prepare(resolvedQuery);
        result = boundParams.length > 0 ? stmt.run(...boundParams) : stmt.run();
      }

      return {
        data: result,
        source: 'database',
        query: resolvedQuery
      };
    } catch (error) {
      return {
        data: null,
        error: error.message,
        source: 'database'
      };
    } finally {
      if (db) {
        try { db.close(); } catch {}
      }
    }
  }

  /**
   * Resolve a string with variable substitution
   * Supports: {{variable}}, {{_actions.0.data}}, {{_actions_label.Label.data}}, {{_last.field}}
   */
  static resolveString(str, variables) {
    if (!str || typeof str !== 'string') return str;

    let resolved = str;

    // Simple {{variable}} replacement for top-level non-object values
    for (const [key, value] of Object.entries(variables)) {
      if (typeof value !== 'object' || value === null) {
        const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`\\{\\{${escaped}\\}\\}`, 'g');
        resolved = resolved.replace(regex, String(value));
      }
    }

    // Handle {{path.to.value}} notation — supports spaces in labels
    // Matches {{anything except }} or newline}}
    const dotRegex = /\{\{([^}\n]+?)\}\}/g;
    resolved = resolved.replace(dotRegex, (match, expression) => {
      const segments = Processor.parseSegments(expression.trim());
      return Processor.navigateVariables(segments, 0, variables);
    });

    return resolved;
  }

  /**
   * Parse expression into segments, handling bracket notation like ['label']
   */
  static parseSegments(expression) {
    const segments = [];
    let current = '';
    let inBracket = false;
    let bracketChar = '';

    for (let i = 0; i < expression.length; i++) {
      const ch = expression[i];
      if (inBracket) {
        if (ch === bracketChar) { inBracket = false; continue; }
        current += ch;
      } else if (ch === '[') {
        inBracket = true;
        bracketChar = expression[i + 1] === "'" ? "'" : '"';
        if (current) { segments.push(current); current = ''; }
      } else if (ch === '.') {
        if (current) segments.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    if (current) segments.push(current);
    return segments;
  }

  /**
   * Navigate variables with segment merging for spaces in labels
   */
  static navigateVariables(segments, index, current) {
    if (index >= segments.length) {
      if (current === null || current === undefined) return '';
      if (typeof current === 'object') return JSON.stringify(current);
      return String(current);
    }
    if (current === null || current === undefined || typeof current !== 'object') return '';

    const seg = segments[index];

    // Try exact match
    if (seg in current) {
      return Processor.navigateVariables(segments, index + 1, current[seg]);
    }

    // Try merging with next segments (for labels with spaces)
    for (let merge = 1; merge <= Math.min(3, segments.length - index - 1); merge++) {
      let merged = seg;
      for (let m = 1; m <= merge; m++) {
        merged += ' ' + segments[index + m];
      }
      if (merged in current) {
        return Processor.navigateVariables(segments, index + merge + 1, current[merged]);
      }
    }

    return ''; // path not found
  }

  /**
   * Resolve an object recursively with variable substitution
   */
  static resolveObject(obj, variables) {
    if (typeof obj === 'string') {
      return Processor.resolveString(obj, variables);
    }
    if (Array.isArray(obj)) {
      return obj.map(item => Processor.resolveObject(item, variables));
    }
    if (typeof obj === 'object' && obj !== null) {
      const resolved = {};
      for (const [key, value] of Object.entries(obj)) {
        resolved[key] = Processor.resolveObject(value, variables);
      }
      return resolved;
    }
    return obj;
  }
}

module.exports = Processor;
