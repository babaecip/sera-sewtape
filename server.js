const express = require('express');
const cors = require('cors');
const path = require('path');
const { EndpointModel, LogModel, DBConnectionModel, CacheConnectionModel, ProjectModel, EnvironmentModel, SettingModel, FormModel } = require('./src/database');
const ApiExecutor = require('./src/executor');
const CacheStore = require('./src/cache');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.text({ type: 'text/plain', limit: '10mb' }));

// Static files for admin panel
app.use('/admin', express.static(path.join(__dirname, 'admin')));

// ==================== ADMIN API ====================

// GET all endpoints
app.get('/api/admin/endpoints', (req, res) => {
  try {
    const endpoints = EndpointModel.getAll();
    res.json({ success: true, data: endpoints });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET single endpoint
app.get('/api/admin/endpoints/:id', (req, res) => {
  try {
    const endpoint = EndpointModel.getById(req.params.id);
    if (!endpoint) return res.status(404).json({ success: false, error: 'Endpoint not found' });
    res.json({ success: true, data: endpoint });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST create endpoint
app.post('/api/admin/endpoints', (req, res) => {
  try {
    const { name, method, path: apiPath, parse_config, process_config, output_config, db_config } = req.body;

    if (!name || !apiPath) {
      return res.status(400).json({ success: false, error: 'Name and path are required' });
    }

    // Check path uniqueness
    const existing = EndpointModel.getByPath(apiPath);
    if (existing) {
      return res.status(400).json({ success: false, error: `Path '${apiPath}' already exists` });
    }

    const endpoint = EndpointModel.create({
      name, method, path: apiPath,
      parse_config, process_config, output_config, db_config
    });

    res.status(201).json({ success: true, data: endpoint });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update endpoint
app.put('/api/admin/endpoints/:id', (req, res) => {
  try {
    const endpoint = EndpointModel.getById(req.params.id);
    if (!endpoint) return res.status(404).json({ success: false, error: 'Endpoint not found' });

    const updated = EndpointModel.update(req.params.id, req.body);
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE endpoint
app.delete('/api/admin/endpoints/:id', (req, res) => {
  try {
    const endpoint = EndpointModel.getById(req.params.id);
    if (!endpoint) return res.status(404).json({ success: false, error: 'Endpoint not found' });

    EndpointModel.delete(req.params.id);
    res.json({ success: true, message: 'Endpoint deleted' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PATCH toggle endpoint enabled/disabled
app.patch('/api/admin/endpoints/:id/toggle', (req, res) => {
  try {
    const updated = EndpointModel.toggleEnabled(req.params.id);
    if (!updated) return res.status(404).json({ success: false, error: 'Endpoint not found' });
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== DB CONNECTIONS API ====================

app.get('/api/admin/db-connections', (req, res) => {
  try {
    const connections = DBConnectionModel.getAll();
    // Mask passwords
    const safe = connections.map(c => ({ ...c, password: '***' }));
    res.json({ success: true, data: safe });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/admin/db-connections', (req, res) => {
  try {
    const connection = DBConnectionModel.create(req.body);
    res.status(201).json({ success: true, data: { ...connection, password: '***' } });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/admin/db-connections/:id', (req, res) => {
  try {
    const updated = DBConnectionModel.update(req.params.id, req.body);
    res.json({ success: true, data: { ...updated, password: '***' } });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/admin/db-connections/:id', (req, res) => {
  try {
    DBConnectionModel.delete(req.params.id);
    res.json({ success: true, message: 'Connection deleted' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== CACHE CONNECTIONS API ====================

app.get('/api/admin/cache-connections', (req, res) => {
  try {
    const connections = CacheConnectionModel.getAll();
    // Mask passwords
    const safe = connections.map(c => ({ ...c, password: c.password ? '***' : '' }));
    res.json({ success: true, data: safe });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/admin/cache-connections', (req, res) => {
  try {
    const connection = CacheConnectionModel.create(req.body);
    res.status(201).json({ success: true, data: { ...connection, password: connection.password ? '***' : '' } });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/admin/cache-connections/:id', (req, res) => {
  try {
    const updated = CacheConnectionModel.update(req.params.id, req.body);
    res.json({ success: true, data: { ...updated, password: updated.password ? '***' : '' } });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/admin/cache-connections/:id', (req, res) => {
  try {
    CacheConnectionModel.delete(req.params.id);
    res.json({ success: true, message: 'Cache connection deleted' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== PROJECTS API ====================

app.get('/api/admin/projects', (req, res) => {
  try {
    const projects = ProjectModel.getAll();
    res.json({ success: true, data: projects });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/admin/projects/:id', (req, res) => {
  try {
    const project = ProjectModel.getById(req.params.id);
    if (!project) return res.status(404).json({ success: false, error: 'Project not found' });
    res.json({ success: true, data: project });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/admin/projects/:id/endpoints', (req, res) => {
  try {
    const endpoints = ProjectModel.getEndpoints(req.params.id);
    res.json({ success: true, data: endpoints });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/admin/projects', (req, res) => {
  try {
    const { name, description } = req.body;
    if (!name) return res.status(400).json({ success: false, error: 'Name is required' });
    const project = ProjectModel.create({ name, description });
    res.status(201).json({ success: true, data: project });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/admin/projects/:id', (req, res) => {
  try {
    const project = ProjectModel.getById(req.params.id);
    if (!project) return res.status(404).json({ success: false, error: 'Project not found' });
    const updated = ProjectModel.update(req.params.id, req.body);
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/admin/projects/:id', (req, res) => {
  try {
    const project = ProjectModel.getById(req.params.id);
    if (!project) return res.status(404).json({ success: false, error: 'Project not found' });
    ProjectModel.delete(req.params.id);
    res.json({ success: true, message: 'Project deleted' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== ENVIRONMENTS API ====================

app.get('/api/admin/environments', (req, res) => {
  try {
    const projectId = req.query.project_id;
    const envs = projectId ? EnvironmentModel.getByProject(projectId) : EnvironmentModel.getAll();
    res.json({ success: true, data: envs });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/admin/environments/:id', (req, res) => {
  try {
    const env = EnvironmentModel.getById(req.params.id);
    if (!env) return res.status(404).json({ success: false, error: 'Environment not found' });
    res.json({ success: true, data: env });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/admin/environments', (req, res) => {
  try {
    const { project_id, name, variables } = req.body;
    if (!project_id || !name) return res.status(400).json({ success: false, error: 'Project and name are required' });
    const env = EnvironmentModel.create({ project_id, name, variables });
    res.status(201).json({ success: true, data: env });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/admin/environments/:id', (req, res) => {
  try {
    const env = EnvironmentModel.getById(req.params.id);
    if (!env) return res.status(404).json({ success: false, error: 'Environment not found' });
    const updated = EnvironmentModel.update(req.params.id, req.body);
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/admin/environments/:id', (req, res) => {
  try {
    const env = EnvironmentModel.getById(req.params.id);
    if (!env) return res.status(404).json({ success: false, error: 'Environment not found' });
    EnvironmentModel.delete(req.params.id);
    res.json({ success: true, message: 'Environment deleted' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== SETTINGS / TOKEN AUTH API ====================

app.get('/api/admin/settings', (req, res) => {
  try {
    const settings = SettingModel.getAll();
    // Mask token value for security
    if (settings.auth_token) {
      settings.auth_token_masked = settings.auth_token.substring(0, 8) + '***';
    }
    res.json({ success: true, data: settings });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.put('/api/admin/settings', (req, res) => {
  try {
    const { auth_token, auth_enabled } = req.body;
    if (auth_token !== undefined) SettingModel.set('auth_token', auth_token);
    if (auth_enabled !== undefined) SettingModel.set('auth_enabled', auth_enabled ? '1' : '0');
    res.json({ success: true, message: 'Settings updated' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/admin/settings/generate-token', (req, res) => {
  try {
    const crypto = require('crypto');
    const token = 'st_' + crypto.randomBytes(24).toString('hex');
    SettingModel.set('auth_token', token);
    SettingModel.set('auth_enabled', '1');
    res.json({ success: true, data: { token } });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== LOGS API ====================

app.get('/api/admin/logs', (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 100;
    const logs = LogModel.getAll(limit);
    res.json({ success: true, data: logs });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.delete('/api/admin/logs', (req, res) => {
  try {
    LogModel.clear();
    res.json({ success: true, message: 'Logs cleared' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== CACHE ADMIN API ====================

app.get('/api/admin/cache/stats', (req, res) => {
  res.json({ success: true, data: CacheStore.getStats() });
});

app.get('/api/admin/cache/entries', (req, res) => {
  res.json({ success: true, data: CacheStore.listEntries() });
});

// Set a manual cache key
app.post('/api/admin/cache/set', (req, res) => {
  const { key, value, ttl } = req.body;
  if (!key) return res.status(400).json({ success: false, error: 'Key is required' });
  CacheStore.set(key, value ?? '', ttl || 0);
  res.json({ success: true, message: `Key '${key}' set` });
});

// Delete a cache key
app.delete('/api/admin/cache/:key', (req, res) => {
  const deleted = CacheStore.delete(req.params.key);
  res.json({ success: true, deleted });
});

// Clear all cache
app.delete('/api/admin/cache', (req, res) => {
  const count = CacheStore.clear();
  res.json({ success: true, message: `Cleared ${count} entries` });
});

// ==================== FORMS API ====================

// GET all forms
app.get('/api/admin/forms', (req, res) => {
  try {
    const forms = FormModel.getAll();
    // Attach submission counts
    const enriched = forms.map(f => ({
      ...f,
      submission_count: FormModel.getSubmissionCount(f.id)
    }));
    res.json({ success: true, data: enriched });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET single form
app.get('/api/admin/forms/:id', (req, res) => {
  try {
    const form = FormModel.getById(req.params.id);
    if (!form) return res.status(404).json({ success: false, error: 'Form not found' });
    res.json({ success: true, data: form });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST create form
app.post('/api/admin/forms', (req, res) => {
  try {
    const { name } = req.body;
    if (!name) return res.status(400).json({ success: false, error: 'Name is required' });
    const form = FormModel.create(req.body);
    res.status(201).json({ success: true, data: form });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT update form
app.put('/api/admin/forms/:id', (req, res) => {
  try {
    const form = FormModel.getById(req.params.id);
    if (!form) return res.status(404).json({ success: false, error: 'Form not found' });
    const updated = FormModel.update(req.params.id, req.body);
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE form
app.delete('/api/admin/forms/:id', (req, res) => {
  try {
    const form = FormModel.getById(req.params.id);
    if (!form) return res.status(404).json({ success: false, error: 'Form not found' });
    FormModel.delete(req.params.id);
    res.json({ success: true, message: 'Form deleted' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PATCH toggle form
app.patch('/api/admin/forms/:id/toggle', (req, res) => {
  try {
    const updated = FormModel.toggleEnabled(req.params.id);
    if (!updated) return res.status(404).json({ success: false, error: 'Form not found' });
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET form submissions
app.get('/api/admin/forms/:id/submissions', (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 100;
    const submissions = FormModel.getSubmissions(req.params.id, limit);
    res.json({ success: true, data: submissions });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET all submissions
app.get('/api/admin/form-submissions', (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 100;
    const submissions = FormModel.getAllSubmissions(limit);
    res.json({ success: true, data: submissions });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE submission
app.delete('/api/admin/form-submissions/:id', (req, res) => {
  try {
    FormModel.deleteSubmission(req.params.id);
    res.json({ success: true, message: 'Submission deleted' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE all submissions for a form
app.delete('/api/admin/forms/:id/submissions', (req, res) => {
  try {
    FormModel.clearSubmissions(req.params.id);
    res.json({ success: true, message: 'All submissions cleared' });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== PUBLIC FORM ROUTES ====================

// Serve public form renderer
app.get('/form/:slug', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin', 'form-renderer.html'));
});

// GET form config (for renderer to fetch)
app.get('/api/form/:slug', (req, res) => {
  try {
    const form = FormModel.getBySlug(req.params.slug);
    if (!form) return res.status(404).json({ success: false, error: 'Form not found' });
    if (form.visibility === 'private') {
      const token = req.query.token || req.headers['x-form-token'];
      if (!form.access_token || token !== form.access_token) {
        return res.status(403).json({ success: false, error: 'This form is private. A valid access token is required.' });
      }
    }
    res.json({ success: true, data: form });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST form submission (public)
app.post('/api/form/:slug', express.json(), (req, res) => {
  try {
    const form = FormModel.getBySlug(req.params.slug);
    if (!form) return res.status(404).json({ success: false, error: 'Form not found' });
    if (form.visibility === 'private') {
      const token = req.body._token || req.query.token || req.headers['x-form-token'];
      if (!form.access_token || token !== form.access_token) {
        return res.status(403).json({ success: false, error: 'This form is private.' });
      }
    }

    // Store submission
    const submission = FormModel.createSubmission(form.id, req.body, req.ip, req.headers['user-agent']);

    // Execute submit action if configured
    const submitAction = typeof form.submit_action === 'string' ? JSON.parse(form.submit_action || '{}') : (form.submit_action || {});
    if (submitAction.type === 'webhook' && submitAction.url) {
      fetch(submitAction.url, {
        method: submitAction.method || 'POST',
        headers: { 'Content-Type': 'application/json', ...submitAction.headers },
        body: JSON.stringify({ form: form.slug, submission: req.body })
      }).catch(err => console.error('Webhook error:', err.message));
    }

    if (submitAction.type === 'api_endpoint' && submitAction.endpoint_path) {
      const endpoint = EndpointModel.getByPath(submitAction.endpoint_path);
      if (endpoint) {
        const fakeReq = { body: req.body, query: {}, params: {}, headers: req.headers, method: 'POST', path: submitAction.endpoint_path, ip: req.ip, connection: { remoteAddress: req.ip } };
        ApiExecutor.execute(endpoint, fakeReq).catch(err => console.error('API action error:', err.message));
      }
    }

    res.status(201).json({
      success: true,
      message: form.success_message || 'Thank you for your submission!',
      redirect_url: form.redirect_url || null,
      submission_id: submission.id
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== DYNAMIC API EXECUTOR ====================

// Token auth middleware for dynamic APIs
function tokenAuthMiddleware(req, res, next) {
  const authEnabled = SettingModel.get('auth_enabled');
  if (authEnabled === '0' || authEnabled === null) return next();

  const token = SettingModel.get('auth_token');
  if (!token) return next();

  // Check Authorization header: Bearer <token> or raw token
  const authHeader = req.headers.authorization || '';
  const queryToken = req.query._token || '';
  const providedToken = authHeader.startsWith('Bearer ') 
    ? authHeader.slice(7) 
    : authHeader || queryToken;

  if (providedToken === token) return next();

  return res.status(401).json({ success: false, error: 'Unauthorized — invalid or missing API token' });
}

app.all('/api/dynamic/*', tokenAuthMiddleware, async (req, res) => {
  const dynamicPath = req.path;

  try {
    // Find matching endpoint
    const endpoint = EndpointModel.getByPath(dynamicPath);
    if (!endpoint) {
      return res.status(404).json({
        success: false,
        error: `No endpoint registered for path: ${dynamicPath}`
      });
    }

    // Check cache before execution
    const cacheConfig = typeof endpoint.cache_config === 'string'
      ? JSON.parse(endpoint.cache_config || '{}') : (endpoint.cache_config || {});

    if (cacheConfig.connection_id && cacheConfig.connection_id !== 'none' && req.method === 'GET') {
      const cacheKey = CacheStore.generateKey(cacheConfig.key_template, req);
      const cached = CacheStore.get(cacheKey);
      if (cached !== null) {
        // Cache hit — log and return
        LogModel.create({
          endpoint_id: endpoint.id,
          method: req.method,
          path: dynamicPath,
          request_body: req.body,
          request_headers: req.headers,
          response_body: cached,
          response_status: 200,
          duration_ms: 0,
          error: null
        });
        return res.status(200).json(cached);
      }
    }

    // Execute the 3-phase pipeline
    const result = await ApiExecutor.execute(endpoint, req);

    // Store in cache if enabled
    if (cacheConfig.connection_id && cacheConfig.connection_id !== 'none' && req.method === 'GET' && result.status === 200) {
      const cacheKey = CacheStore.generateKey(cacheConfig.key_template, req);
      CacheStore.set(cacheKey, result.data, cacheConfig.ttl || 60);
    }

    // Log the request
    LogModel.create({
      endpoint_id: endpoint.id,
      method: req.method,
      path: dynamicPath,
      request_body: req.body,
      request_headers: req.headers,
      response_body: result.data,
      response_status: result.status,
      duration_ms: result.meta.duration_ms,
      error: result.data?.error || null
    });

    res.status(result.status).json(result.data);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ==================== ROOT ====================

app.get('/', (req, res) => {
  res.redirect('/admin');
});

// Health check
app.get('/api/health', (req, res) => {
  const endpoints = EndpointModel.getAll();
  const forms = FormModel.getAll();
  res.json({
    status: 'ok',
    endpoints: endpoints.length,
    enabled: endpoints.filter(e => e.enabled).length,
    forms: forms.length,
    cache: CacheStore.getStats()
  });
});

// ==================== START ====================

app.listen(PORT, () => {
  console.log(`\n🚀 SewTape API Builder running at http://localhost:${PORT}`);
  console.log(`📋 Admin Panel: http://localhost:${PORT}/admin`);
  console.log(`⚡ Dynamic APIs: http://localhost:${PORT}/api/dynamic/...`);
  console.log(`❤️  Health: http://localhost:${PORT}/api/health\n`);
});
