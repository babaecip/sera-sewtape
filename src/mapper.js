/**
 * Phase 3: Output Mapper Module
 * Maps and transforms data for final response
 */

class Mapper {
  /**
   * Map output based on output_config
   * output_config format:
   * {
   *   source: 'input' | 'process' | 'combined',
   *   map: {
   *     "output_field": "{{_process.data.field}}" or "{{input.body.field}}" or "static value",
   *     "nested": {
   *       "inner": "{{_process.data.deep}}"
   *     }
   *   },
   *   transform: {
   *     type: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'json_string',
   *     field: 'field_name'  // only for type transforms
   *   },
   *   template: '{"message": "Hello {{input.body.name}}", "result": {{_process.data}}}',
   *   wrap: {
   *     key: 'data',
   *     status_field: 'status',
   *     message_field: 'message'
   *   }
   * }
   */
  static map(inputResult, processResult, outputConfig) {
    const {
      source = 'process',
      map = null,
      transform = null,
      template = null,
      wrap = null
    } = outputConfig;

    // Build context for mapping — includes multi-action results
    const context = {
      input: inputResult.sourceData || {},
      process: processResult.data || processResult,
      _prev: processResult.data || processResult,
      _actions: processResult.actionResults ? processResult.actionResults.map(r => r.data) : undefined,
      _last: processResult.lastResult || processResult.data,
      _status: processResult.status,
      _error: processResult.error,
      _source: processResult.source
    };

    // Flatten labeled action results into context for easy access
    // e.g. context['Find User'] = { data: [...], status: 200, ... }
    // User can access {{Find User.data.0.name}} or {{_last.0.name}}
    if (processResult.actionResults) {
      processResult.actionResults.forEach(r => {
        if (r.label) {
          context[r.label] = { data: r.data, status: r.status, error: r.error, source: r.source };
        }
      });
    }

    let output;

    // If template is provided, use template mapping
    if (template) {
      output = Mapper.resolveTemplate(template, context);
    }
    // If map is provided, use field mapping
    else if (map) {
      output = Mapper.resolveMap(map, context);
    }
    // Otherwise use source-based selection
    else {
      switch (source) {
        case 'input':
          output = inputResult.sourceData || inputResult;
          break;
        case 'process':
          output = processResult.data || processResult;
          break;
        case 'combined':
          output = { input: inputResult.sourceData, process: processResult.data };
          break;
        default:
          output = processResult.data || processResult;
      }
    }

    // Apply transform if specified
    if (transform) {
      output = Mapper.applyTransform(output, transform);
    }

    // Apply wrap if specified (for standardizing response format)
    if (wrap) {
      output = Mapper.wrapOutput(output, wrap, processResult);
    }

    return output;
  }

  /**
   * Resolve template with context
   */
  static resolveTemplate(template, context) {
    if (!template || typeof template !== 'string') return template;

    let resolved = template;

    // Replace all {{path}} references, supporting bracket notation like {{label['Key Name'].field}}
    // Match {{anything except }} or newline}}
    const regex = /\{\{([^\}\n]+?)\}\}/g;
    resolved = resolved.replace(regex, (match, expression) => {
      return Mapper.resolveExpression(expression.trim(), context);
    });

    // Try to parse as JSON
    try {
      return JSON.parse(resolved);
    } catch {
      return resolved;
    }
  }

  /**
   * Resolve a path expression against context.
   * Supports:
   *   - dot notation: input.body.name
   *   - numeric indices: _actions.0.name
   *   - bracket notation: label['Find User'].data
   *   - labels with spaces: Find User.data.0.name (auto-detected)
   */
  static resolveExpression(expression, context) {
    const segments = Mapper.parseSegments(expression);

    // Navigate the context using segment merging for spaces in labels
    return Mapper.navigateContext(segments, 0, context);
  }

  /**
   * Parse expression into segments, handling bracket notation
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
   * Navigate context recursively, trying to merge segments with spaces
   */
  static navigateContext(segments, index, current) {
    if (index >= segments.length) {
      if (typeof current === 'object' && current !== undefined) {
        return JSON.stringify(current);
      }
      return current !== undefined ? String(current) : '';
    }

    if (current === null || current === undefined || typeof current !== 'object') {
      return '';
    }

    const seg = segments[index];

    // Try exact segment match first
    if (seg in current) {
      return Mapper.navigateContext(segments, index + 1, current[seg]);
    }

    // Try merging with next segments (for labels with spaces like "Find User")
    for (let merge = 1; merge <= Math.min(3, segments.length - index - 1); merge++) {
      let merged = seg;
      for (let m = 1; m <= merge; m++) {
        merged += ' ' + segments[index + m];
      }
      if (merged in current) {
        return Mapper.navigateContext(segments, index + merge + 1, current[merged]);
      }
    }

    return '';
  }

  /**
   * Resolve a dot-notation path against context (legacy)
   */
  static resolveDotPath(path, context) {
    return Mapper.resolveExpression(path, context);
  }

  /**
   * Resolve field mapping
   */
  static resolveMap(mapConfig, context) {
    const output = {};

    for (const [key, value] of Object.entries(mapConfig)) {
      if (typeof value === 'string' && value.includes('{{')) {
        // String with template references
        const regex = /\{\{([^\}\n]+?)\}\}/g;
        let resolved = value;
        resolved = resolved.replace(regex, (match, expression) => {
          return Mapper.resolveExpression(expression.trim(), context);
        });

        // Try to parse if it looks like JSON
        if (resolved.startsWith('{') || resolved.startsWith('[')) {
          try {
            output[key] = JSON.parse(resolved);
          } catch {
            output[key] = resolved;
          }
        } else {
          output[key] = resolved;
        }
      } else if (typeof value === 'object' && value !== null) {
        // Nested mapping
        output[key] = Mapper.resolveMap(value, context);
      } else {
        // Static value
        output[key] = value;
      }
    }

    return output;
  }

  /**
   * Apply type transform
   */
  static applyTransform(data, transformConfig) {
    const { type, field } = transformConfig;

    let target = data;
    if (field) {
      // Transform specific field
      const parts = field.split('.');
      for (let i = 0; i < parts.length - 1; i++) {
        target = target[parts[i]];
      }
      const lastKey = parts[parts.length - 1];

      switch (type) {
        case 'string':
          target[lastKey] = String(target[lastKey]);
          break;
        case 'number':
          target[lastKey] = Number(target[lastKey]);
          break;
        case 'boolean':
          target[lastKey] = Boolean(target[lastKey]);
          break;
        case 'array':
          if (!Array.isArray(target[lastKey])) {
            target[lastKey] = [target[lastKey]];
          }
          break;
        case 'json_string':
          target[lastKey] = JSON.stringify(target[lastKey]);
          break;
      }
    } else {
      // Transform entire output
      switch (type) {
        case 'string':
          return JSON.stringify(data);
        case 'number':
          return Number(data);
        case 'boolean':
          return Boolean(data);
        case 'array':
          return Array.isArray(data) ? data : [data];
        case 'json_string':
          return JSON.stringify(data);
      }
    }

    return data;
  }

  /**
   * Wrap output in standard response format
   */
  static wrapOutput(data, wrapConfig, processResult) {
    const {
      key = 'data',
      status_field = 'status',
      message_field = 'message'
    } = wrapConfig;

    const response = {};

    if (processResult.error) {
      response[status_field] = 'error';
      response[message_field] = processResult.error;
    } else {
      response[status_field] = 'success';
      response[message_field] = 'OK';
    }

    response[key] = data;

    return response;
  }
}

module.exports = Mapper;
