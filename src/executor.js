/**
 * Dynamic API Executor
 * Orchestrates the 3-phase pipeline: Parse -> Process -> Output
 */
const Parser = require('./parser');
const Processor = require('./processor');
const Mapper = require('./mapper');

class ApiExecutor {
  /**
   * Execute a full API pipeline for an endpoint
   */
  static async execute(endpoint, req) {
    const startTime = Date.now();

    try {
      const parseConfig = typeof endpoint.parse_config === 'string'
        ? JSON.parse(endpoint.parse_config) : endpoint.parse_config;
      const processConfig = typeof endpoint.process_config === 'string'
        ? JSON.parse(endpoint.process_config) : endpoint.process_config;
      const outputConfig = typeof endpoint.output_config === 'string'
        ? JSON.parse(endpoint.output_config) : endpoint.output_config;

      // Phase 1: Parse
      const inputResult = Parser.parse(req, parseConfig);

      // Phase 2: Process (multi-action)
      const processResult = await Processor.process(processConfig, inputResult.extracted);

      // Phase 3: Output
      const outputResult = Mapper.map(inputResult, processResult, outputConfig);

      return {
        status: processResult.error ? 500 : 200,
        data: outputResult,
        meta: {
          duration_ms: Date.now() - startTime,
          source: processResult.source,
          endpoint_id: endpoint.id,
          path: endpoint.path
        }
      };
    } catch (error) {
      return {
        status: 500,
        data: {
          status: 'error',
          message: error.message
        },
        meta: {
          duration_ms: Date.now() - startTime,
          endpoint_id: endpoint.id,
          path: endpoint.path
        }
      };
    }
  }
}

module.exports = ApiExecutor;
