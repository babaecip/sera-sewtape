/**
 * Phase 1: Parser Module
 * Parses incoming requests and resolves template variables
 */

class Parser {
  /**
   * Extract variables from request based on parse_config
   * parse_config format:
   * {
   *   source: 'body' | 'query' | 'params' | 'headers',
   *   template: '{"name":"{{variable1}}", "address":"{{variable2}}"}',
   *   variables: ['variable1', 'variable2']  // auto-detected from template if empty
   * }
   */
  static parse(req, parseConfig) {
    const { source = 'body', template = '{}', variables = [] } = parseConfig;

    // Get the source data based on config
    let sourceData;
    switch (source) {
      case 'body':
        sourceData = req.body || {};
        break;
      case 'query':
        sourceData = req.query || {};
        break;
      case 'params':
        sourceData = req.params || {};
        break;
      case 'headers':
        sourceData = req.headers || {};
        break;
      case 'all':
        sourceData = {
          body: req.body || {},
          query: req.query || {},
          params: req.params || {},
          headers: req.headers || {}
        };
        break;
      default:
        sourceData = req.body || {};
    }

    // Auto-detect variables from template if none specified
    const detectedVars = variables.length > 0 
      ? variables 
      : Parser.extractVariables(template);

    // Resolve template with actual values
    const resolved = Parser.resolveTemplate(template, sourceData);

    return {
      sourceData,
      template,
      variables: detectedVars,
      resolved,
      extracted: Parser.extractValues(sourceData, detectedVars)
    };
  }

  /**
   * Extract variable names from template string
   * e.g., '{"name":"{{name}}", "address":"{{address}}"}' => ['name', 'address']
   */
  static extractVariables(template) {
    if (!template || typeof template !== 'string') return [];
    const matches = template.match(/\{\{(\w+)\}\}/g) || [];
    const unique = [...new Set(matches.map(m => m.replace(/[{}]/g, '')))];
    return unique;
  }

  /**
   * Resolve template by replacing {{variable}} with actual values from data
   */
  static resolveTemplate(template, data) {
    if (!template || typeof template !== 'string') return template;

    let resolved = template;

    // Replace {{variable}} with values from flat data
    for (const [key, value] of Object.entries(data)) {
      const regex = new RegExp(`\\{\\{${key}\\}\\}`, 'g');
      const strValue = typeof value === 'object' ? JSON.stringify(value) : String(value);
      resolved = resolved.replace(regex, strValue);
    }

    // Also handle nested dot notation like {{body.name}}, {{query.id}}
    const nestedRegex = /\{\{(\w+)\.(\w+)\}\}/g;
    resolved = resolved.replace(nestedRegex, (match, obj, prop) => {
      if (data[obj] && typeof data[obj] === 'object') {
        return String(data[obj][prop] || '');
      }
      return match;
    });

    // Parse the resolved string to JSON
    try {
      return JSON.parse(resolved);
    } catch {
      return resolved;
    }
  }

  /**
   * Extract specific variable values from source data
   */
  static extractValues(data, variables) {
    const extracted = {};
    for (const v of variables) {
      extracted[v] = data[v] !== undefined ? data[v] : null;
    }
    return extracted;
  }
}

module.exports = Parser;
