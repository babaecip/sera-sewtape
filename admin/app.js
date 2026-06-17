/**
 * SewTape API Builder - Admin Panel
 */

const API_BASE = '/api/admin';
let editingEndpointId = null;
let endpoints = [];

// ==================== NAVIGATION ====================

function showPage(pageId) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

    const page = document.getElementById(`page-${pageId}`);
    if (page) page.classList.add('active');

    const navItem = document.querySelector(`.nav-item[data-page="${pageId}"]`);
    if (navItem) navItem.classList.add('active');

    // Load data for the page
    switch (pageId) {
        case 'endpoints': loadEndpoints(); break;
        case 'logs': refreshLogs(); break;
        case 'db-connections': loadDBConnections(); break;
        case 'cache': refreshCache(); break;
        case 'projects': loadProjects(); break;
        case 'environments': loadEnvironments(); break;
        case 'settings': loadSettings(); break;
        case 'test': loadTestEndpoints(); break;
        case 'forms': loadForms(); break;
        case 'form-submissions': break; // loaded via viewFormSubmissions()
    }
}

document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
        showPage(item.dataset.page);
    });
});

// ==================== ENDPOINTS ====================

async function loadEndpoints() {
    try {
        const res = await fetch(`${API_BASE}/endpoints`);
        const data = await res.json();
        endpoints = data.data || [];
        renderEndpoints();
        renderStats();
    } catch (err) {
        showToast('Failed to load endpoints', 'error');
    }
}

function renderEndpoints() {
    const tbody = document.getElementById('endpointsTable');

    if (endpoints.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-state">
            No API endpoints yet. Click "Create New API" to get started!
        </td></tr>`;
        return;
    }

    tbody.innerHTML = endpoints.map(ep => {
        const parseConfig = safeJSON(ep.parse_config);
        const processConfig = safeJSON(ep.process_config);
        const outputConfig = safeJSON(ep.output_config);

        const phases = [];
        if (parseConfig.template) phases.push('<span class="method-badge" style="background:rgba(245,34,45,0.1);color:#ff6b6b">Parse</span>');
        if (processConfig.actions && processConfig.actions.length > 0) {
            processConfig.actions.forEach(a => {
                const color = a.type === 'http' ? '245,197,24' : '91,141,239';
                phases.push(`<span class="method-badge" style="background:rgba(${color},0.12);color:rgb(${color})">${a.type}</span>`);
            });
        } else if (processConfig.type && processConfig.type !== 'none') {
            phases.push(`<span class="method-badge" style="background:rgba(245,197,24,0.12);color:#f5c518">${processConfig.type}</span>`);
        }
        if (outputConfig.mode !== 'passthrough' || outputConfig.template || outputConfig.map) phases.push('<span class="method-badge" style="background:rgba(91,141,239,0.12);color:#5b8def">Output</span>');

        return `<tr>
            <td>
                <span class="status-badge ${ep.enabled ? 'status-active' : 'status-inactive'}"
                      onclick="toggleEndpoint('${ep.id}')" style="cursor:pointer">
                    ${ep.enabled ? '● Active' : '○ Inactive'}
                </span>
            </td>
            <td><strong>${escHTML(ep.name)}</strong></td>
            <td><span class="method-badge method-${ep.method}">${ep.method}</span></td>
            <td><code style="color:var(--text-muted)">${escHTML(ep.path)}</code></td>
            <td>${phases.join(' ')}</td>
            <td style="color:var(--text-dim);font-size:0.85rem">${formatDate(ep.created_at)}</td>
            <td>
                <div class="btn-group">
                    <button class="btn btn-secondary btn-sm" onclick="editEndpoint('${ep.id}')">✏️</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteEndpoint('${ep.id}')">🗑️</button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

function renderStats() {
    const total = endpoints.length;
    const active = endpoints.filter(e => e.enabled).length;
    const inactive = total - active;
    const methods = {};
    endpoints.forEach(e => { methods[e.method] = (methods[e.method] || 0) + 1; });
    const topMethod = Object.entries(methods).sort((a, b) => b[1] - a[1])[0];

    document.getElementById('statsBar').innerHTML = `
        <div class="stat-card">
            <div class="stat-label">Total Endpoints</div>
            <div class="stat-value">${total}</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">Active</div>
            <div class="stat-value" style="color:var(--green)">${active}</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">Inactive</div>
            <div class="stat-value" style="color:var(--red)">${inactive}</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">Top Method</div>
            <div class="stat-value">${topMethod ? topMethod[0] : '-'}</div>
        </div>
    `;
}

// ==================== BUILDER ====================

let projectsList = [];

async function loadProjectsList() {
    try {
        const res = await fetch(`${API_BASE}/projects`);
        const data = await res.json();
        projectsList = data.data || [];
        populateProjectSelect();
    } catch (err) { /* silent */ }
}

function populateProjectSelect() {
    const select = document.getElementById('epProjectId');
    if (!select) return;
    const currentVal = select.value;
    select.innerHTML = '<option value="">No Project</option>';
    projectsList.forEach(p => {
        select.innerHTML += `<option value="${p.id}">${escHTML(p.name)}</option>`;
    });
    if (currentVal) select.value = currentVal;
}

function showBuilder(id) {
    editingEndpointId = id || null;
    document.getElementById('builderTitle').querySelector('.builder-title-text').textContent = id ? 'Edit API Endpoint' : 'Create New API';

    // Load cache connections & projects for dropdowns
    loadCacheConnections();
    loadProjectsList();

    if (id) {
        const ep = endpoints.find(e => e.id === id);
        if (ep) populateBuilder(ep);
    } else {
        resetBuilder();
    }

    showPage('builder');
}

function resetBuilder() {
    editingEndpointId = null;
    document.getElementById('epName').value = '';
    document.getElementById('epMethod').value = 'GET';
    document.getElementById('epPath').value = '';
    document.getElementById('parseSource').value = 'body';
    document.getElementById('parseVariables').value = '';
    document.getElementById('parseTemplate').value = '';
    document.getElementById('processActions').innerHTML = '';
    document.getElementById('outputSource').value = 'process';
    document.getElementById('outputMode').value = 'passthrough';
    document.getElementById('outputTemplateText').value = '';
    document.getElementById('outputFieldMap').value = '';
    document.getElementById('outputWrap').checked = false;
    document.getElementById('wrapKey').value = 'data';
    document.getElementById('wrapStatusField').value = 'status';
    document.getElementById('wrapMessageField').value = 'message';
    document.getElementById('cacheConnectionId').value = 'none';
    document.getElementById('cacheTTL').value = '60';
    document.getElementById('cacheKeyTemplate').value = '';
    document.getElementById('epProjectId').value = '';

    toggleOutputMode();
    toggleWrapConfig();
    toggleCacheConfig();
}

function populateBuilder(ep) {
    document.getElementById('epName').value = ep.name;
    document.getElementById('epMethod').value = ep.method;

    // Strip /api/dynamic prefix
    const path = ep.path.replace(/^\/api\/dynamic/, '');
    document.getElementById('epPath').value = path;

    const parseConfig = safeJSON(ep.parse_config);
    const processConfig = safeJSON(ep.process_config);
    const outputConfig = safeJSON(ep.output_config);

    // Phase 1
    document.getElementById('parseSource').value = parseConfig.source || 'body';
    document.getElementById('parseVariables').value = (parseConfig.variables || []).join(', ');
    document.getElementById('parseTemplate').value = parseConfig.template || '';

    // Phase 2 — multi-action
    const actions = processConfig.actions || [];
    document.getElementById('processActions').innerHTML = ''; // clear
    if (actions.length > 0) {
        for (const action of actions) {
            addAction(action.type, action);
        }
    }

    // Phase 3
    document.getElementById('outputSource').value = outputConfig.source || 'process';

    if (outputConfig.template) {
        document.getElementById('outputMode').value = 'template';
        document.getElementById('outputTemplateText').value = outputConfig.template;
    } else if (outputConfig.map) {
        document.getElementById('outputMode').value = 'fields';
        document.getElementById('outputFieldMap').value = JSON.stringify(outputConfig.map, null, 2);
    } else {
        document.getElementById('outputMode').value = 'passthrough';
    }
    toggleOutputMode();

    if (outputConfig.wrap) {
        document.getElementById('outputWrap').checked = true;
        document.getElementById('wrapKey').value = outputConfig.wrap.key || 'data';
        document.getElementById('wrapStatusField').value = outputConfig.wrap.status_field || 'status';
        document.getElementById('wrapMessageField').value = outputConfig.wrap.message_field || 'message';
        toggleWrapConfig();
    }

    // Project
    document.getElementById('epProjectId').value = ep.project_id || '';

    // Cache config
    const cacheConfig = safeJSON(ep.cache_config);
    document.getElementById('cacheConnectionId').value = cacheConfig.connection_id || 'none';
    document.getElementById('cacheTTL').value = cacheConfig.ttl || 60;
    document.getElementById('cacheKeyTemplate').value = cacheConfig.key_template || '';
    toggleCacheConfig();
}

function editEndpoint(id) {
    showBuilder(id);
}

async function saveEndpoint() {
    const name = document.getElementById('epName').value.trim();
    const method = document.getElementById('epMethod').value;
    const apiPath = document.getElementById('epPath').value.trim();

    if (!name || !apiPath) {
        showToast('Name and Path are required!', 'error');
        return;
    }

    // Build parse config
    const parseConfig = {
        source: document.getElementById('parseSource').value,
        template: document.getElementById('parseTemplate').value,
        variables: document.getElementById('parseVariables').value
            .split(',').map(v => v.trim()).filter(v => v)
    };

    // Build process config (multi-action)
    const actions = collectAllActions();
    const processConfig = { actions };

    // Build output config
    const outputConfig = {
        source: document.getElementById('outputSource').value
    };

    const outputMode = document.getElementById('outputMode').value;
    if (outputMode === 'template') {
        outputConfig.template = document.getElementById('outputTemplateText').value;
    } else if (outputMode === 'fields') {
        const fieldMapText = document.getElementById('outputFieldMap').value.trim();
        if (fieldMapText) {
            try { outputConfig.map = JSON.parse(fieldMapText); }
            catch { showToast('Invalid JSON in Field Mapping', 'error'); return; }
        }
    }

    if (document.getElementById('outputWrap').checked) {
        outputConfig.wrap = {
            key: document.getElementById('wrapKey').value || 'data',
            status_field: document.getElementById('wrapStatusField').value || 'status',
            message_field: document.getElementById('wrapMessageField').value || 'message'
        };
    }

    // Build cache config
    const cacheConfig = {
        connection_id: document.getElementById('cacheConnectionId').value,
        ttl: parseInt(document.getElementById('cacheTTL').value) || 60,
        key_template: document.getElementById('cacheKeyTemplate').value.trim()
    };

    const body = {
        name,
        method,
        path: `/api/dynamic${apiPath.startsWith('/') ? apiPath : '/' + apiPath}`,
        parse_config: parseConfig,
        process_config: processConfig,
        output_config: outputConfig,
        cache_config: cacheConfig,
        project_id: document.getElementById('epProjectId').value || null
    };

    try {
        let res;
        if (editingEndpointId) {
            res = await fetch(`${API_BASE}/endpoints/${editingEndpointId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
        } else {
            res = await fetch(`${API_BASE}/endpoints`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
        }

        const data = await res.json();
        if (data.success) {
            showToast(editingEndpointId ? 'Endpoint updated!' : 'Endpoint created!', 'success');
            editingEndpointId = null;
            showPage('endpoints');
        } else {
            showToast(data.error || 'Failed to save', 'error');
        }
    } catch (err) {
        showToast('Network error: ' + err.message, 'error');
    }
}

async function deleteEndpoint(id) {
    if (!confirm('Delete this endpoint?')) return;

    try {
        const res = await fetch(`${API_BASE}/endpoints/${id}`, { method: 'DELETE' });
        const data = await res.json();
        if (data.success) {
            showToast('Endpoint deleted', 'success');
            loadEndpoints();
        } else {
            showToast(data.error || 'Failed to delete', 'error');
        }
    } catch (err) {
        showToast('Network error', 'error');
    }
}

async function toggleEndpoint(id) {
    try {
        await fetch(`${API_BASE}/endpoints/${id}/toggle`, { method: 'PATCH' });
        loadEndpoints();
    } catch (err) {
        showToast('Failed to toggle', 'error');
    }
}

// ==================== PROCESS TYPE TOGGLE ====================

function toggleProcessType() { /* no longer used — multi-action handles this */ }

function toggleOutputMode() {
    const mode = document.getElementById('outputMode').value;
    document.getElementById('outputTemplate').classList.toggle('hidden', mode !== 'template');
    document.getElementById('outputFields').classList.toggle('hidden', mode !== 'fields');
}

function toggleWrapConfig() {
    document.getElementById('outputWrapConfig').classList.toggle('hidden', !document.getElementById('outputWrap').checked);
}

document.getElementById('outputWrap').addEventListener('change', toggleWrapConfig);

// ==================== MULTI-ACTION HANDLER ====================

let actionIdCounter = 0;

function addAction(type, config) {
    const id = actionIdCounter++;
    const container = document.getElementById('processActions');
    const stepNum = container.children.length + 1;
    const isHTTP = type === 'http';

    const html = `
    <div class="chained-step" id="action-${id}" data-type="${type}">
        <div class="step-header">
            <span class="step-number">Step ${stepNum} — ${isHTTP ? '🌐 HTTP Request' : '🗄️ Database Query'}</span>
            <div style="display:flex;gap:8px;align-items:center">
                <button class="btn btn-secondary btn-sm" onclick="duplicateAction(${id})" title="Duplicate">📋</button>
                <button class="remove-step" onclick="removeAction(${id})">✕</button>
            </div>
        </div>
        <div class="form-grid">
            <div class="form-group">
                <label>Action Label <small>— used in output template references</small></label>
                <input type="text" id="actionLabel${id}" placeholder="${isHTTP ? 'e.g., Fetch User Data' : 'e.g., Query Orders'}"
                       value="${config?.label || ''}">
            </div>
        </div>

        ${isHTTP ? `
        <div class="action-http-fields">
            <div class="form-grid">
                <div class="form-group">
                    <label>Method</label>
                    <select id="actionHTTPMethod${id}">
                        <option value="GET" ${config?.http?.method === 'GET' ? 'selected' : ''}>GET</option>
                        <option value="POST" ${config?.http?.method === 'POST' ? 'selected' : ''}>POST</option>
                        <option value="PUT" ${config?.http?.method === 'PUT' ? 'selected' : ''}>PUT</option>
                        <option value="DELETE" ${config?.http?.method === 'DELETE' ? 'selected' : ''}>DELETE</option>
                        <option value="PATCH" ${config?.http?.method === 'PATCH' ? 'selected' : ''}>PATCH</option>
                    </select>
                </div>
                <div class="form-group full-width">
                    <label>URL <small>— Use <code>{{variable}}</code> or <code>{{_actions_label.LabelName.field}}</code></small></label>
                    <input type="text" id="actionHTTPUrl${id}" value="${config?.http?.url || ''}"
                           placeholder="https://api.example.com/users/{{id}}">
                </div>
                <div class="form-group full-width">
                    <label>Headers (JSON)</label>
                    <textarea id="actionHTTPHeaders${id}" rows="3" placeholder='{"Authorization": "Bearer {{token}}"}'>${config?.http?.headers ? JSON.stringify(config.http.headers, null, 2) : ''}</textarea>
                </div>
                <div class="form-group full-width">
                    <label>Request Body (JSON) <small>— POST/PUT/PATCH only</small></label>
                    <textarea id="actionHTTPBody${id}" rows="4">${config?.http?.body ? (typeof config.http.body === 'string' ? config.http.body : JSON.stringify(config.http.body, null, 2)) : ''}</textarea>
                </div>
                <div class="form-group">
                    <label>Timeout (ms)</label>
                    <input type="number" id="actionHTTPTimeout${id}" value="${config?.http?.timeout || 10000}">
                </div>
            </div>
        </div>
        ` : `
        <div class="action-db-fields">
            <div class="form-grid">
                <div class="form-group full-width">
                    <label>SQLite Database Path</label>
                    <input type="text" id="actionDBPath${id}" value="${config?.database?.sqlite_path || ''}"
                           placeholder="C:/path/to/database.db">
                </div>
                <div class="form-group full-width">
                    <label>SQL Query <small>— Use <code>{{variable}}</code> or <code>{{_last.field}}</code></small></label>
                    <textarea id="actionDBQuery${id}" rows="5">${config?.database?.query || ''}</textarea>
                </div>
                <div class="form-group full-width">
                    <label>Query Parameters <small>— Variable names to bind in order</small></label>
                    <input type="text" id="actionDBParams${id}" value="${(config?.database?.params || []).join(', ')}"
                           placeholder="id, name">
                </div>
            </div>
        </div>
        `}
    </div>`;

    container.insertAdjacentHTML('beforeend', html);
    renumberActions();
}

function removeAction(id) {
    document.getElementById(`action-${id}`)?.remove();
    renumberActions();
}

function duplicateAction(id) {
    const el = document.getElementById(`action-${id}`);
    if (!el) return;
    const config = collectAction(el);
    addAction(config.type, config);
}

function renumberActions() {
    const container = document.getElementById('processActions');
    const ish = ['http', 'database'];
    const icons = { http: '🌐 HTTP Request', database: '🗄️ Database Query' };
    container.querySelectorAll('.chained-step').forEach((el, i) => {
        const type = el.dataset.type;
        el.querySelector('.step-number').textContent = `Step ${i + 1} — ${icons[type] || type}`;
    });
}

function collectAction(el) {
    const type = el.dataset.type;
    const id = el.id.replace('action-', '');
    const label = document.getElementById(`actionLabel${id}`)?.value || '';

    if (type === 'http') {
        const method = document.getElementById(`actionHTTPMethod${id}`)?.value || 'GET';
        const url = document.getElementById(`actionHTTPUrl${id}`)?.value || '';
        const timeout = parseInt(document.getElementById(`actionHTTPTimeout${id}`)?.value) || 10000;
        const headersText = document.getElementById(`actionHTTPHeaders${id}`)?.value?.trim();
        const bodyText = document.getElementById(`actionHTTPBody${id}`)?.value?.trim();

        let headers = {};
        if (headersText) { try { headers = JSON.parse(headersText); } catch { /* skip */ } }

        let body = {};
        if (bodyText) { try { body = JSON.parse(bodyText); } catch { body = bodyText; } }

        return { type: 'http', label, http: { method, url, headers, body, timeout } };
    } else {
        const sqlite_path = document.getElementById(`actionDBPath${id}`)?.value?.trim() || '';
        const query = document.getElementById(`actionDBQuery${id}`)?.value || '';
        const paramsStr = document.getElementById(`actionDBParams${id}`)?.value || '';
        const params = paramsStr.split(',').map(v => v.trim()).filter(v => v);

        return { type: 'database', label, database: { sqlite_path, query, params } };
    }
}

function collectAllActions() {
    const container = document.getElementById('processActions');
    const actions = [];
    container.querySelectorAll('.chained-step').forEach(el => {
        actions.push(collectAction(el));
    });
    return actions;
}

// ==================== DB CONNECTIONS ====================

async function loadDBConnections() {
    try {
        const res = await fetch(`${API_BASE}/db-connections`);
        const data = await res.json();
        renderDBConnections(data.data || []);
    } catch (err) {
        showToast('Failed to load connections', 'error');
    }
}

function renderDBConnections(connections) {
    const tbody = document.getElementById('dbConnectionsTable');

    if (connections.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="empty-state">No database connections configured.</td></tr>`;
        return;
    }

    tbody.innerHTML = connections.map(c => `
        <tr>
            <td><strong>${escHTML(c.name)}</strong></td>
            <td><span class="method-badge method-GET">${c.type}</span></td>
            <td>${escHTML(c.host || '-')}</td>
            <td><code>${escHTML(c.database || '-')}</code></td>
            <td>
                <div class="btn-group">
                    <button class="btn btn-danger btn-sm" onclick="deleteDBConnection('${c.id}')">🗑️</button>
                </div>
            </td>
        </tr>
    `).join('');
}

function showDBModal(id) {
    document.getElementById('dbModal').classList.add('show');
    document.getElementById('dbEditId').value = '';
    document.getElementById('dbName').value = '';
    document.getElementById('dbType').value = 'sqlite';
    document.getElementById('dbDatabase').value = '';
    document.getElementById('dbModalTitle').textContent = 'Add DB Connection';
}

function closeDBModal() {
    document.getElementById('dbModal').classList.remove('show');
}

async function saveDBConnection() {
    const name = document.getElementById('dbName').value.trim();
    const type = document.getElementById('dbType').value;
    const database = document.getElementById('dbDatabase').value.trim();

    if (!name || !database) {
        showToast('Name and Database path are required', 'error');
        return;
    }

    const body = { name, type, database };
    const editId = document.getElementById('dbEditId').value;

    try {
        const url = editId ? `${API_BASE}/db-connections/${editId}` : `${API_BASE}/db-connections`;
        const method = editId ? 'PUT' : 'POST';
        const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        const data = await res.json();
        if (data.success) {
            showToast('Connection saved!', 'success');
            closeDBModal();
            loadDBConnections();
        } else {
            showToast(data.error || 'Failed to save', 'error');
        }
    } catch (err) {
        showToast('Network error', 'error');
    }
}

async function deleteDBConnection(id) {
    if (!confirm('Delete this connection?')) return;
    try {
        await fetch(`${API_BASE}/db-connections/${id}`, { method: 'DELETE' });
        showToast('Connection deleted', 'success');
        loadDBConnections();
    } catch (err) {
        showToast('Network error', 'error');
    }
}

// ==================== LOGS ====================

async function refreshLogs() {
    try {
        const res = await fetch(`${API_BASE}/logs`);
        const data = await res.json();
        renderLogs(data.data || []);
    } catch (err) {
        showToast('Failed to load logs', 'error');
    }
}

function renderLogs(logs) {
    const tbody = document.getElementById('logsTable');

    if (logs.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" class="empty-state">No logs yet. Send a request to your dynamic API to see logs here.</td></tr>`;
        return;
    }

    tbody.innerHTML = logs.map(log => {
        const statusClass = log.response_status >= 200 && log.response_status < 300
            ? 'status-active'
            : 'status-inactive';

        return `<tr>
            <td style="font-size:0.85rem;color:var(--text-dim)">${formatDate(log.created_at)}</td>
            <td><span class="method-badge method-${log.method}">${log.method}</span></td>
            <td><code>${escHTML(log.path)}</code></td>
            <td><span class="status-badge ${statusClass}">${log.response_status}</span></td>
            <td style="color:var(--text-dim)">${log.duration_ms}ms</td>
            <td><button class="btn btn-secondary btn-sm" onclick='showLogDetail(${JSON.stringify(log).replace(/'/g, "&#39;")})'>👁️</button></td>
        </tr>`;
    }).join('');
}

function showLogDetail(log) {
    const detail = {
        method: log.method,
        path: log.path,
        status: log.response_status,
        duration: log.duration_ms + 'ms',
        request_body: safeJSON(log.request_body),
        response_body: safeJSON(log.response_body),
        error: log.error
    };

    document.getElementById('logDetailContent').textContent = JSON.stringify(detail, null, 2);
    document.getElementById('logModal').classList.add('show');
}

function closeLogModal() {
    document.getElementById('logModal').classList.remove('show');
}

async function clearLogs() {
    if (!confirm('Clear all logs?')) return;
    try {
        await fetch(`${API_BASE}/logs`, { method: 'DELETE' });
        showToast('Logs cleared', 'success');
        refreshLogs();
    } catch (err) {
        showToast('Network error', 'error');
    }
}

// ==================== API TESTER ====================

function loadTestEndpoints() {
    const select = document.getElementById('testEndpoint');
    select.innerHTML = endpoints.map(ep =>
        `<option value="${ep.path}" data-method="${ep.method}">${ep.method} ${ep.path} — ${ep.name}</option>`
    ).join('');

    if (endpoints.length > 0) {
        updateTestMethod();
    }
}

function updateTestMethod() {
    const select = document.getElementById('testEndpoint');
    const option = select.selectedOptions[0];
    if (option) {
        document.getElementById('testMethod').value = option.dataset.method;
    }
}

document.getElementById('testEndpoint')?.addEventListener('change', updateTestMethod);

async function sendTestRequest() {
    const select = document.getElementById('testEndpoint');
    const path = select.value;
    const method = document.getElementById('testMethod').value;
    const bodyText = document.getElementById('testBody').value.trim();

    if (!path) {
        showToast('Select an endpoint first', 'error');
        return;
    }

    const options = { method, headers: {} };
    if (bodyText && ['POST', 'PUT', 'PATCH'].includes(method)) {
        options.headers['Content-Type'] = 'application/json';
        options.body = bodyText;
    }

    const resultDiv = document.getElementById('testResult');
    const resultMeta = document.getElementById('testResultMeta');
    const resultBody = document.getElementById('testResultBody');

    resultDiv.style.display = 'block';
    resultBody.textContent = 'Sending...';
    resultMeta.innerHTML = '';

    try {
        const start = Date.now();
        const res = await fetch(path, options);
        const duration = Date.now() - start;
        const data = await res.text();

        resultMeta.innerHTML = `
            <span>Status: <span class="meta-value" style="color:${res.ok ? 'var(--green)' : 'var(--red)'}">${res.status}</span></span>
            <span>Time: <span class="meta-value">${duration}ms</span></span>
        `;

        try {
            resultBody.textContent = JSON.stringify(JSON.parse(data), null, 2);
        } catch {
            resultBody.textContent = data;
        }
    } catch (err) {
        resultMeta.innerHTML = `<span style="color:var(--red)">Error</span>`;
        resultBody.textContent = err.message;
    }
}

// ==================== CACHE CONNECTIONS ====================

let cacheConnections = [];

function toggleCacheConfig() {
    const val = document.getElementById('cacheConnectionId')?.value;
    const ttlGroup = document.getElementById('cacheTTL')?.closest('.form-group');
    const keyGroup = document.getElementById('cacheKeyTemplate')?.closest('.form-group');
    const disabled = !val || val === 'none';
    if (ttlGroup) ttlGroup.style.opacity = disabled ? '0.4' : '1';
    if (keyGroup) keyGroup.style.opacity = disabled ? '0.4' : '1';
}

async function loadCacheConnections() {
    try {
        const res = await fetch(`${API_BASE}/cache-connections`);
        const data = await res.json();
        cacheConnections = data.data || [];
        renderCacheConnections(cacheConnections);
        populateCacheConnectionSelect(cacheConnections);
    } catch (err) {
        showToast('Failed to load cache connections', 'error');
    }
}

function renderCacheConnections(connections) {
    const tbody = document.getElementById('cacheConnectionsTable');
    if (!tbody) return;

    if (connections.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-state">No cache connections configured. Click "+ Add Connection" to get started.</td></tr>`;
        return;
    }

    tbody.innerHTML = connections.map(c => `
        <tr>
            <td><strong>${escHTML(c.name)}</strong></td>
            <td><span class="method-badge method-${c.type === 'redis' ? 'POST' : c.type === 'memcached' ? 'PUT' : 'GET'}">${c.type}</span></td>
            <td style="color:var(--text-muted)">${escHTML(c.host || 'localhost')}</td>
            <td style="color:var(--text-muted)">${c.db_index || 0}</td>
            <td style="color:var(--yellow)">${c.default_ttl || 60}s</td>
            <td><code style="color:var(--cream-muted)">${escHTML(c.key_prefix || '-')}</code></td>
            <td>
                <div class="btn-group">
                    <button class="btn btn-secondary btn-sm" onclick="editCacheConnection('${c.id}')">✏️</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteCacheConnection('${c.id}')">🗑️</button>
                </div>
            </td>
        </tr>
    `).join('');
}

function populateCacheConnectionSelect(connections) {
    const select = document.getElementById('cacheConnectionId');
    if (!select) return;
    const currentVal = select.value;
    select.innerHTML = '<option value="none">No Cache</option><option value="memory">In-Memory (Default)</option>';
    connections.forEach(c => {
        select.innerHTML += `<option value="${c.id}">${escHTML(c.name)} (${c.type})</option>`;
    });
    select.value = currentVal || 'none';
}

function showCacheModal(editId) {
    document.getElementById('cacheModal').classList.add('show');
    document.getElementById('cacheEditId').value = '';
    document.getElementById('cacheModalTitle').textContent = 'Add Cache Connection';

    if (editId) {
        const conn = cacheConnections.find(c => c.id === editId);
        if (conn) {
            document.getElementById('cacheEditId').value = conn.id;
            document.getElementById('cacheModalTitle').textContent = 'Edit Cache Connection';
            document.getElementById('cacheConnName').value = conn.name || '';
            document.getElementById('cacheConnType').value = conn.type || 'memory';
            document.getElementById('cacheConnHost').value = conn.host || '';
            document.getElementById('cacheConnPort').value = conn.port || '';
            document.getElementById('cacheConnPassword').value = '';
            document.getElementById('cacheConnDbIndex').value = conn.db_index || 0;
            document.getElementById('cacheConnDefaultTTL').value = conn.default_ttl || 60;
            document.getElementById('cacheConnKeyPrefix').value = conn.key_prefix || '';
        }
    } else {
        document.getElementById('cacheConnName').value = '';
        document.getElementById('cacheConnType').value = 'memory';
        document.getElementById('cacheConnHost').value = '';
        document.getElementById('cacheConnPort').value = '';
        document.getElementById('cacheConnPassword').value = '';
        document.getElementById('cacheConnDbIndex').value = '0';
        document.getElementById('cacheConnDefaultTTL').value = '60';
        document.getElementById('cacheConnKeyPrefix').value = '';
    }
}

function closeCacheModal() {
    document.getElementById('cacheModal').classList.remove('show');
}

function editCacheConnection(id) {
    showCacheModal(id);
}

async function saveCacheConnection() {
    const name = document.getElementById('cacheConnName').value.trim();
    const type = document.getElementById('cacheConnType').value;
    const host = document.getElementById('cacheConnHost').value.trim();
    const port = parseInt(document.getElementById('cacheConnPort').value) || null;
    const password = document.getElementById('cacheConnPassword').value;
    const db_index = parseInt(document.getElementById('cacheConnDbIndex').value) || 0;
    const default_ttl = parseInt(document.getElementById('cacheConnDefaultTTL').value) || 60;
    const key_prefix = document.getElementById('cacheConnKeyPrefix').value.trim();

    if (!name) {
        showToast('Connection name is required', 'error');
        return;
    }

    const body = { name, type, host, port, db_index, default_ttl, key_prefix };
    if (password) body.password = password;

    const editId = document.getElementById('cacheEditId').value;

    try {
        const url = editId ? `${API_BASE}/cache-connections/${editId}` : `${API_BASE}/cache-connections`;
        const method = editId ? 'PUT' : 'POST';
        const res = await fetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        const data = await res.json();
        if (data.success) {
            showToast(editId ? 'Cache connection updated!' : 'Cache connection created!', 'success');
            closeCacheModal();
            loadCacheConnections();
        } else {
            showToast(data.error || 'Failed to save', 'error');
        }
    } catch (err) {
        showToast('Network error', 'error');
    }
}

async function deleteCacheConnection(id) {
    if (!confirm('Delete this cache connection?')) return;
    try {
        await fetch(`${API_BASE}/cache-connections/${id}`, { method: 'DELETE' });
        showToast('Cache connection deleted', 'success');
        loadCacheConnections();
    } catch (err) {
        showToast('Network error', 'error');
    }
}

// ==================== CACHE ENTRIES / STATS ====================

async function refreshCache() {
    try {
        const [statsRes, entriesRes] = await Promise.all([
            fetch(`${API_BASE}/cache/stats`),
            fetch(`${API_BASE}/cache/entries`)
        ]);
        const statsData = await statsRes.json();
        const entriesData = await entriesRes.json();
        renderCacheStats(statsData.data || {});
        renderCacheEntries(entriesData.data || []);
        loadCacheConnections();
    } catch (err) {
        showToast('Failed to load cache data', 'error');
    }
}

function renderCacheStats(stats) {
    const el = document.getElementById('cacheStats');
    if (!el) return;
    el.innerHTML = `
        <div class="stat-card">
            <div class="stat-label">Cached Keys</div>
            <div class="stat-value">${stats.totalKeys || 0}</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">Hit Rate</div>
            <div class="stat-value" style="color:var(--green)">${stats.hitRate || '0%'}</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">Hits / Misses</div>
            <div class="stat-value">${stats.hits || 0} / ${stats.misses || 0}</div>
        </div>
        <div class="stat-card">
            <div class="stat-label">Evictions</div>
            <div class="stat-value" style="color:var(--yellow)">${stats.evictions || 0}</div>
        </div>
    `;
}

function renderCacheEntries(entries) {
    const tbody = document.getElementById('cacheEntriesTable');
    if (!tbody) return;

    if (entries.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="empty-state">No cache entries yet.</td></tr>`;
        return;
    }

    tbody.innerHTML = entries.map(e => {
        const sizeStr = e.sizeBytes > 1024 ? (e.sizeBytes / 1024).toFixed(1) + ' KB' : e.sizeBytes + ' B';
        const ttlStr = e.ttlRemaining !== null ? e.ttlRemaining + 's' : '∞';
        const ttlClass = e.ttlRemaining !== null && e.ttlRemaining < 10 ? 'color:var(--accent-light)' : '';

        return `<tr>
            <td><code class="cache-key-text">${escHTML(e.key)}</code></td>
            <td><span class="method-badge method-GET">${e.hits}</span></td>
            <td style="color:var(--text-muted);font-size:0.85rem">${sizeStr}</td>
            <td style="${ttlClass};font-size:0.85rem;font-weight:600">${ttlStr}</td>
            <td>
                <button class="btn btn-danger btn-sm" onclick="deleteCacheKey('${escHTML(e.key).replace(/'/g, "\\'")}')">🗑️</button>
            </td>
        </tr>`;
    }).join('');
}

async function setManualCacheKey() {
    const key = document.getElementById('manualCacheKey').value.trim();
    const ttl = parseInt(document.getElementById('manualCacheTTL').value) || 0;
    const rawValue = document.getElementById('manualCacheValue').value.trim();

    if (!key) {
        showToast('Key is required', 'error');
        return;
    }

    let value = rawValue;
    try { value = JSON.parse(rawValue); } catch { /* keep as string */ }

    try {
        const res = await fetch(`${API_BASE}/cache/set`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key, value, ttl })
        });
        const data = await res.json();
        if (data.success) {
            showToast(`Key '${key}' set successfully`, 'success');
            document.getElementById('manualCacheKey').value = '';
            document.getElementById('manualCacheValue').value = '';
            refreshCache();
        } else {
            showToast(data.error || 'Failed to set key', 'error');
        }
    } catch (err) {
        showToast('Network error', 'error');
    }
}

async function deleteCacheKey(key) {
    try {
        await fetch(`${API_BASE}/cache/${encodeURIComponent(key)}`, { method: 'DELETE' });
        showToast('Key deleted', 'success');
        refreshCache();
    } catch (err) {
        showToast('Failed to delete key', 'error');
    }
}

async function clearAllCache() {
    if (!confirm('Clear all cache entries?')) return;
    try {
        await fetch(`${API_BASE}/cache`, { method: 'DELETE' });
        showToast('Cache cleared', 'success');
        refreshCache();
    } catch (err) {
        showToast('Failed to clear cache', 'error');
    }
}

// ==================== PROJECTS ====================

async function loadProjects() {
    try {
        const res = await fetch(`${API_BASE}/projects`);
        const data = await res.json();
        renderProjects(data.data || []);
    } catch (err) {
        showToast('Failed to load projects', 'error');
    }
}

function renderProjects(projects) {
    const tbody = document.getElementById('projectsTable');
    if (projects.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="empty-state">No projects yet. Create one to organize your endpoints.</td></tr>';
        return;
    }
    // Count endpoints per project from cached list
    const epCounts = {};
    endpoints.forEach(ep => { if (ep.project_id) epCounts[ep.project_id] = (epCounts[ep.project_id] || 0) + 1; });

    tbody.innerHTML = projects.map(p => `
        <tr>
            <td><strong>${escHTML(p.name)}</strong></td>
            <td style="color:var(--text-muted);max-width:250px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHTML(p.description || '-')}</td>
            <td><span class="method-badge method-GET">${epCounts[p.id] || 0}</span></td>
            <td style="color:var(--text-dim);font-size:0.85rem">${formatDate(p.created_at)}</td>
            <td>
                <div class="btn-group">
                    <button class="btn btn-secondary btn-sm" onclick="editProject('${p.id}')">✏️</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteProject('${p.id}')">🗑️</button>
                </div>
            </td>
        </tr>
    `).join('');
}

function showProjectModal(editId) {
    document.getElementById('projectModal').classList.add('show');
    document.getElementById('projectEditId').value = '';
    document.getElementById('projectName').value = '';
    document.getElementById('projectDesc').value = '';
    document.getElementById('projectModalTitle').textContent = 'New Project';

    if (editId) {
        const p = projectsList.find(x => x.id === editId);
        if (p) {
            document.getElementById('projectEditId').value = p.id;
            document.getElementById('projectName').value = p.name;
            document.getElementById('projectDesc').value = p.description || '';
            document.getElementById('projectModalTitle').textContent = 'Edit Project';
        }
    }
}

function closeProjectModal() { document.getElementById('projectModal').classList.remove('show'); }

function editProject(id) { showProjectModal(id); }

async function saveProject() {
    const name = document.getElementById('projectName').value.trim();
    const description = document.getElementById('projectDesc').value.trim();
    if (!name) { showToast('Project name is required', 'error'); return; }

    const editId = document.getElementById('projectEditId').value;
    const url = editId ? `${API_BASE}/projects/${editId}` : `${API_BASE}/projects`;
    const method = editId ? 'PUT' : 'POST';

    try {
        const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, description }) });
        const data = await res.json();
        if (data.success) {
            showToast(editId ? 'Project updated!' : 'Project created!', 'success');
            closeProjectModal();
            loadProjects();
            loadProjectsList();
        } else {
            showToast(data.error || 'Failed to save', 'error');
        }
    } catch (err) { showToast('Network error', 'error'); }
}

async function deleteProject(id) {
    if (!confirm('Delete this project? Endpoints will be unlinked but not deleted.')) return;
    try {
        await fetch(`${API_BASE}/projects/${id}`, { method: 'DELETE' });
        showToast('Project deleted', 'success');
        loadProjects();
        loadProjectsList();
        loadEndpoints();
    } catch (err) { showToast('Network error', 'error'); }
}

// ==================== ENVIRONMENTS ====================

async function loadEnvironments() {
    try {
        await loadProjectsList();
        const res = await fetch(`${API_BASE}/environments`);
        const data = await res.json();
        renderEnvironments(data.data || []);
    } catch (err) {
        showToast('Failed to load environments', 'error');
    }
}

window._envCache = [];

function renderEnvironments(envs) {
    window._envCache = envs;
    const tbody = document.getElementById('envsTable');
    if (envs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="empty-state">No environments yet. Create one to manage variables per environment.</td></tr>';
        return;
    }
    const projectMap = {};
    projectsList.forEach(p => { projectMap[p.id] = p.name; });

    tbody.innerHTML = envs.map(e => {
        const vars = safeJSON(e.variables);
        const varCount = Object.keys(vars).length;
        const varPreview = Object.keys(vars).slice(0, 3).join(', ') + (varCount > 3 ? '...' : '');
        return `
        <tr>
            <td><strong>${escHTML(e.name)}</strong></td>
            <td><span class="method-badge method-POST">${escHTML(projectMap[e.project_id] || 'Unknown')}</span></td>
            <td><code style="color:var(--cream-muted);font-size:0.82rem">${varCount} vars: ${escHTML(varPreview)}</code></td>
            <td style="color:var(--text-dim);font-size:0.85rem">${formatDate(e.updated_at)}</td>
            <td>
                <div class="btn-group">
                    <button class="btn btn-secondary btn-sm" onclick="editEnv('${e.id}')">✏️</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteEnv('${e.id}')">🗑️</button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

function showEnvModal(editId) {
    document.getElementById('envModal').classList.add('show');
    document.getElementById('envEditId').value = '';
    document.getElementById('envName').value = '';
    document.getElementById('envVariables').value = '{}';
    document.getElementById('envModalTitle').textContent = 'New Environment';

    // Populate project dropdown
    const select = document.getElementById('envProjectId');
    select.innerHTML = projectsList.map(p => `<option value="${p.id}">${escHTML(p.name)}</option>`).join('');

    if (editId) {
        const envs = window._envCache || [];
        const e = envs.find(x => x.id === editId);
        if (e) {
            document.getElementById('envEditId').value = e.id;
            document.getElementById('envName').value = e.name;
            document.getElementById('envProjectId').value = e.project_id;
            document.getElementById('envVariables').value = JSON.stringify(safeJSON(e.variables), null, 2);
            document.getElementById('envModalTitle').textContent = 'Edit Environment';
        }
    }
}

function closeEnvModal() { document.getElementById('envModal').classList.remove('show'); }

function editEnv(id) {
    showEnvModal(id);
}

async function saveEnv() {
    const name = document.getElementById('envName').value.trim();
    const project_id = document.getElementById('envProjectId').value;
    const rawVars = document.getElementById('envVariables').value.trim();
    if (!name || !project_id) { showToast('Name and project are required', 'error'); return; }

    let variables = {};
    try { variables = JSON.parse(rawVars || '{}'); } catch { showToast('Invalid JSON in variables', 'error'); return; }

    const editId = document.getElementById('envEditId').value;
    const url = editId ? `${API_BASE}/environments/${editId}` : `${API_BASE}/environments`;
    const method = editId ? 'PUT' : 'POST';

    try {
        const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, project_id, variables }) });
        const data = await res.json();
        if (data.success) {
            showToast(editId ? 'Environment updated!' : 'Environment created!', 'success');
            closeEnvModal();
            loadEnvironments();
        } else {
            showToast(data.error || 'Failed to save', 'error');
        }
    } catch (err) { showToast('Network error', 'error'); }
}

async function deleteEnv(id) {
    if (!confirm('Delete this environment?')) return;
    try {
        await fetch(`${API_BASE}/environments/${id}`, { method: 'DELETE' });
        showToast('Environment deleted', 'success');
        loadEnvironments();
    } catch (err) { showToast('Network error', 'error'); }
}

// ==================== SETTINGS / TOKEN AUTH ====================

let currentSettings = {};

async function loadSettings() {
    try {
        const res = await fetch(`${API_BASE}/settings`);
        const data = await res.json();
        currentSettings = data.data || {};
        document.getElementById('authEnabled').value = currentSettings.auth_enabled || '0';
        document.getElementById('authTokenDisplay').value = currentSettings.auth_token_masked || currentSettings.auth_token || '';
    } catch (err) {
        showToast('Failed to load settings', 'error');
    }
}

async function saveTokenSettings() {
    const auth_enabled = document.getElementById('authEnabled').value === '1';
    try {
        const res = await fetch(`${API_BASE}/settings`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ auth_enabled })
        });
        const data = await res.json();
        if (data.success) showToast('Settings saved!', 'success');
        else showToast(data.error || 'Failed to save', 'error');
    } catch (err) { showToast('Network error', 'error'); }
}

async function generateToken() {
    if (!confirm('Generate a new token? The old token will stop working immediately.')) return;
    try {
        const res = await fetch(`${API_BASE}/settings/generate-token`, { method: 'POST' });
        const data = await res.json();
        if (data.success && data.data.token) {
            document.getElementById('authTokenDisplay').value = data.data.token;
            document.getElementById('authEnabled').value = '1';
            showToast('New token generated & auth enabled!', 'success');
            // Show full token in a prompt so user can copy
            prompt('Copy your new API token:', data.data.token);
        } else {
            showToast(data.error || 'Failed to generate', 'error');
        }
    } catch (err) { showToast('Network error', 'error'); }
}

function copyToken() {
    const val = document.getElementById('authTokenDisplay').value;
    if (!val || val.includes('***')) { showToast('Generate or view full token first', 'error'); return; }
    navigator.clipboard.writeText(val).then(() => showToast('Token copied!', 'success'));
}

// ==================== UTILITIES ====================

function safeJSON(str) {
    if (!str) return {};
    if (typeof str === 'object') return str;
    try { return JSON.parse(str); }
    catch { return {}; }
}

function escHTML(str) {
    const div = document.createElement('div');
    div.textContent = str || '';
    return div.innerHTML;
}

function formatDate(dateStr) {
    if (!dateStr) return '-';
    try {
        const d = new Date(dateStr + 'Z');
        return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) +
            ' ' + d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    } catch { return dateStr; }
}

function showToast(msg, type = 'info') {
    const toast = document.getElementById('toast');
    toast.textContent = msg;
    toast.className = `toast ${type}`;
    setTimeout(() => { toast.className = 'toast hidden'; }, 3000);
}

// ==================== INIT ====================

async function checkHealth() {
    try {
        const res = await fetch('/api/health');
        const data = await res.json();
        const el = document.getElementById('healthStatus');
        el.innerHTML = `<span class="dot green"></span> Server Online (${data.endpoints} APIs)`;
    } catch {
        const el = document.getElementById('healthStatus');
        el.innerHTML = `<span class="dot red"></span> Server Offline`;
    }
}

// Init
loadEndpoints();
checkHealth();
setInterval(checkHealth, 30000);

// ==================== FORMS ====================

let forms = [];
let editingFormId = null;
let formFields = [];
let currentSubmissionsFormId = null;

// Load forms
async function loadForms() {
    try {
        const res = await fetch(`${API_BASE}/forms`);
        const data = await res.json();
        forms = data.data || [];
        renderForms();
        renderFormStats();
    } catch (err) {
        showToast('Failed to load forms', 'error');
    }
}

function renderForms() {
    const tbody = document.getElementById('formsTable');
    if (!tbody) return;

    if (forms.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="empty-state">No forms yet. Click "Create New Form" to get started!</td></tr>`;
        return;
    }

    tbody.innerHTML = forms.map(f => {
        const fields = safeJSON(f.fields_config, []);
        return `<tr>
            <td>
                <span class="status-badge ${f.enabled ? 'status-active' : 'status-inactive'}"
                      onclick="toggleForm('${f.id}')" style="cursor:pointer">
                    ${f.enabled ? '● Active' : '○ Inactive'}
                </span>
            </td>
            <td><strong>${escHTML(f.name)}</strong></td>
            <td><code style="color:var(--text-muted)">/form/${escHTML(f.slug)}</code></td>
            <td><span class="method-badge" style="background:${f.visibility === 'public' ? 'rgba(46,204,113,0.12);color:#2ecc71' : 'rgba(245,34,45,0.1);color:#ff6b6b'}">${f.visibility}</span></td>
            <td>${fields.length} fields</td>
            <td><span class="method-badge" style="background:rgba(91,141,239,0.12);color:#5b8def">${f.submission_count || 0}</span></td>
            <td style="color:var(--text-dim);font-size:0.85rem">${formatDate(f.created_at)}</td>
            <td>
                <div class="btn-group">
                    <button class="btn btn-secondary btn-sm" onclick="viewFormSubmissions('${f.id}')" title="Submissions">📋</button>
                    <button class="btn btn-secondary btn-sm" onclick="copyFormLink('${f.slug}')" title="Copy Link">🔗</button>
                    <button class="btn btn-secondary btn-sm" onclick="editForm('${f.id}')" title="Edit">✏️</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteForm('${f.id}')" title="Delete">🗑️</button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

function renderFormStats() {
    const el = document.getElementById('formStatsBar');
    if (!el) return;
    const total = forms.length;
    const active = forms.filter(f => f.enabled).length;
    const publicForms = forms.filter(f => f.visibility === 'public').length;
    const totalSubmissions = forms.reduce((sum, f) => sum + (f.submission_count || 0), 0);

    el.innerHTML = `
        <div class="stat-card"><div class="stat-label">Total Forms</div><div class="stat-value">${total}</div></div>
        <div class="stat-card"><div class="stat-label">Active</div><div class="stat-value" style="color:var(--green)">${active}</div></div>
        <div class="stat-card"><div class="stat-label">Public</div><div class="stat-value">${publicForms}</div></div>
        <div class="stat-card"><div class="stat-label">Total Submissions</div><div class="stat-value" style="color:var(--blue)">${totalSubmissions}</div></div>
    `;
}

function showFormBuilder(id) {
    editingFormId = id || null;
    document.getElementById('formBuilderTitle').querySelector('.form-builder-title-text').textContent = id ? 'Edit Form' : 'Create New Form';
    loadProjectsList();

    if (id) {
        const form = forms.find(f => f.id === id);
        if (form) populateFormBuilder(form);
    } else {
        resetFormBuilder();
    }
    showPage('form-builder');
}

function resetFormBuilder() {
    editingFormId = null;
    document.getElementById('formName').value = '';
    document.getElementById('formSlug').value = '';
    document.getElementById('formDescription').value = '';
    document.getElementById('formVisibility').value = 'public';
    document.getElementById('formAccessToken').value = '';
    document.getElementById('formSuccessMessage').value = 'Thank you for your submission!';
    document.getElementById('formRedirectUrl').value = '';
    document.getElementById('formProjectId').value = '';
    document.getElementById('formSubmitActionType').value = 'none';
    document.getElementById('formWebhookUrl').value = '';
    document.getElementById('formWebhookMethod').value = 'POST';
    document.getElementById('formEndpointPath').value = '';
    formFields = [];
    renderFormFields();
    toggleFormVisibility();
    toggleSubmitAction();
}

function populateFormBuilder(form) {
    document.getElementById('formName').value = form.name;
    document.getElementById('formSlug').value = form.slug;
    document.getElementById('formDescription').value = form.description || '';
    document.getElementById('formVisibility').value = form.visibility || 'public';
    document.getElementById('formAccessToken').value = form.access_token || '';
    document.getElementById('formSuccessMessage').value = form.success_message || 'Thank you for your submission!';
    document.getElementById('formRedirectUrl').value = form.redirect_url || '';
    document.getElementById('formProjectId').value = form.project_id || '';

    const submitAction = safeJSON(form.submit_action);
    document.getElementById('formSubmitActionType').value = submitAction.type || 'none';
    document.getElementById('formWebhookUrl').value = submitAction.url || '';
    document.getElementById('formWebhookMethod').value = submitAction.method || 'POST';
    document.getElementById('formEndpointPath').value = submitAction.endpoint_path || '';

    formFields = safeJSON(form.fields_config, []);
    renderFormFields();
    toggleFormVisibility();
    toggleSubmitAction();
}

function toggleFormVisibility() {
    const vis = document.getElementById('formVisibility').value;
    document.getElementById('formAccessTokenGroup').style.display = vis === 'private' ? '' : 'none';
}

function toggleSubmitAction() {
    const type = document.getElementById('formSubmitActionType').value;
    document.getElementById('webhookUrlGroup').style.display = type === 'webhook' ? '' : 'none';
    document.getElementById('webhookMethodGroup').style.display = type === 'webhook' ? '' : 'none';
    document.getElementById('endpointPathGroup').style.display = type === 'api_endpoint' ? '' : 'none';
}

function generateFormToken() {
    const token = 'ft_' + Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 10);
    document.getElementById('formAccessToken').value = token;
}

// ==================== FORM FIELDS ====================

function addFormField(type) {
    const idx = formFields.length;
    formFields.push({
        type: type,
        label: type.charAt(0).toUpperCase() + type.slice(1) + ' Field',
        name: type + '_' + (idx + 1),
        placeholder: '',
        default_value: '',
        required: false,
        options: [],
        pattern: ''
    });
    renderFormFields();
    editFormField(idx);
}

function renderFormFields() {
    const container = document.getElementById('formFieldsList');
    if (!container) return;

    if (formFields.length === 0) {
        container.innerHTML = `<div class="empty-state" style="padding:24px;color:var(--text-dim);text-align:center;border:1px dashed var(--border);border-radius:var(--radius)">
            No fields yet. Click a field type button below to add one.
        </div>`;
        return;
    }

    const typeIcons = {
        text: '📝', email: '📧', number: '🔢', textarea: '📄', select: '📋',
        checkbox: '☑️', radio: '🔘', date: '📅', phone: '📞', url: '🔗', file: '📎', hidden: '👻'
    };

    container.innerHTML = formFields.map((f, i) => `
        <div class="chained-step" data-index="${i}">
            <div class="step-header">
                <span class="step-number">${typeIcons[f.type] || '📝'} ${escHTML(f.label)} <small style="color:var(--text-dim)">(${f.name})</small></span>
                <div style="display:flex;gap:8px;align-items:center">
                    <span class="method-badge" style="background:var(--bg-input);color:var(--text-muted)">${f.type}</span>
                    ${f.required ? '<span class="method-badge" style="background:var(--red-bg);color:var(--accent-light)">required</span>' : ''}
                    <button class="btn btn-secondary btn-sm" onclick="moveField(${i}, -1)" ${i === 0 ? 'disabled' : ''} title="Move Up">↑</button>
                    <button class="btn btn-secondary btn-sm" onclick="moveField(${i}, 1)" ${i === formFields.length - 1 ? 'disabled' : ''} title="Move Down">↓</button>
                    <button class="btn btn-secondary btn-sm" onclick="editFormField(${i})">✏️</button>
                    <button class="remove-step" onclick="removeFormField(${i})">✕</button>
                </div>
            </div>
        </div>
    `).join('');
}

function removeFormField(index) {
    formFields.splice(index, 1);
    renderFormFields();
}

function moveField(index, direction) {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= formFields.length) return;
    const temp = formFields[index];
    formFields[index] = formFields[newIndex];
    formFields[newIndex] = temp;
    renderFormFields();
}

function editFormField(index) {
    const field = formFields[index];
    if (!field) return;

    document.getElementById('fieldEditIndex').value = index;
    document.getElementById('fieldLabel').value = field.label || '';
    document.getElementById('fieldName').value = field.name || '';
    document.getElementById('fieldType').value = field.type || 'text';
    document.getElementById('fieldPlaceholder').value = field.placeholder || '';
    document.getElementById('fieldDefault').value = field.default_value || '';
    document.getElementById('fieldRequired').value = field.required ? '1' : '0';
    document.getElementById('fieldPattern').value = field.pattern || '';

    const optionsStr = (field.options || []).map(o => {
        if (typeof o === 'string') return o;
        return `${o.value}:${o.label}`;
    }).join('\n');
    document.getElementById('fieldOptions').value = optionsStr;

    document.getElementById('fieldEditModalTitle').textContent = `Edit Field — ${field.label}`;
    toggleFieldTypeOptions();
    document.getElementById('fieldEditModal').classList.add('show');
}

function closeFieldEditModal() {
    document.getElementById('fieldEditModal').classList.remove('show');
}

function toggleFieldTypeOptions() {
    const type = document.getElementById('fieldType').value;
    const showOptions = ['select', 'checkbox', 'radio'].includes(type);
    document.getElementById('fieldOptionsGroup').style.display = showOptions ? '' : 'none';
}

function saveFieldEdit() {
    const index = parseInt(document.getElementById('fieldEditIndex').value);
    const optionsText = document.getElementById('fieldOptions').value.trim();
    const options = optionsText ? optionsText.split('\n').map(line => {
        const parts = line.trim().split(':');
        if (parts.length >= 2) return { value: parts[0].trim(), label: parts.slice(1).join(':').trim() };
        return { value: parts[0].trim(), label: parts[0].trim() };
    }).filter(o => o.value) : [];

    formFields[index] = {
        type: document.getElementById('fieldType').value,
        label: document.getElementById('fieldLabel').value.trim() || 'Field',
        name: document.getElementById('fieldName').value.trim() || 'field_' + index,
        placeholder: document.getElementById('fieldPlaceholder').value.trim(),
        default_value: document.getElementById('fieldDefault').value.trim(),
        required: document.getElementById('fieldRequired').value === '1',
        options: options,
        pattern: document.getElementById('fieldPattern').value.trim()
    };

    closeFieldEditModal();
    renderFormFields();
}

// ==================== SAVE FORM ====================

async function saveForm() {
    const name = document.getElementById('formName').value.trim();
    if (!name) { showToast('Form name is required!', 'error'); return; }

    const body = {
        name,
        slug: document.getElementById('formSlug').value.trim(),
        description: document.getElementById('formDescription').value.trim(),
        visibility: document.getElementById('formVisibility').value,
        access_token: document.getElementById('formAccessToken').value.trim(),
        fields_config: formFields,
        success_message: document.getElementById('formSuccessMessage').value.trim(),
        redirect_url: document.getElementById('formRedirectUrl').value.trim(),
        project_id: document.getElementById('formProjectId').value || null,
        submit_action: {
            type: document.getElementById('formSubmitActionType').value,
            url: document.getElementById('formWebhookUrl').value.trim(),
            method: document.getElementById('formWebhookMethod').value,
            endpoint_path: document.getElementById('formEndpointPath').value.trim()
        }
    };

    try {
        let res;
        if (editingFormId) {
            res = await fetch(`${API_BASE}/forms/${editingFormId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
        } else {
            res = await fetch(`${API_BASE}/forms`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
        }
        const data = await res.json();
        if (data.success) {
            showToast(editingFormId ? 'Form updated!' : 'Form created!', 'success');
            editingFormId = null;
            showPage('forms');
        } else {
            showToast(data.error || 'Failed to save', 'error');
        }
    } catch (err) {
        showToast('Network error: ' + err.message, 'error');
    }
}

function editForm(id) {
    showFormBuilder(id);
}

async function deleteForm(id) {
    if (!confirm('Delete this form and all its submissions?')) return;
    try {
        const res = await fetch(`${API_BASE}/forms/${id}`, { method: 'DELETE' });
        const data = await res.json();
        if (data.success) { showToast('Form deleted', 'success'); loadForms(); }
        else showToast(data.error || 'Failed', 'error');
    } catch (err) { showToast('Network error', 'error'); }
}

async function toggleForm(id) {
    try {
        await fetch(`${API_BASE}/forms/${id}/toggle`, { method: 'PATCH' });
        loadForms();
    } catch (err) { showToast('Failed to toggle', 'error'); }
}

function copyFormLink(slug) {
    const url = `${window.location.origin}/form/${slug}`;
    navigator.clipboard.writeText(url).then(() => {
        showToast('Form link copied!', 'success');
    }).catch(() => {
        showToast('Failed to copy link', 'error');
    });
}

// ==================== SUBMISSIONS ====================

async function viewFormSubmissions(formId) {
    currentSubmissionsFormId = formId;
    const form = forms.find(f => f.id === formId);
    document.getElementById('submissionsTitle').textContent = `Submissions — ${form ? form.name : 'Form'}`;
    showPage('form-submissions');
    refreshSubmissions();
}

async function refreshSubmissions() {
    if (!currentSubmissionsFormId) return;
    try {
        const res = await fetch(`${API_BASE}/forms/${currentSubmissionsFormId}/submissions`);
        const data = await res.json();
        renderSubmissions(data.data || []);
    } catch (err) {
        showToast('Failed to load submissions', 'error');
    }
}

function renderSubmissions(submissions) {
    const tbody = document.getElementById('submissionsTable');
    if (!tbody) return;

    if (submissions.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" class="empty-state">No submissions yet.</td></tr>`;
        return;
    }

    tbody.innerHTML = submissions.map(s => {
        const data = safeJSON(s.data, {});
        const preview = Object.entries(data).slice(0, 3).map(([k, v]) => `<strong>${escHTML(k)}:</strong> ${escHTML(String(v).substring(0, 40))}`).join(' &nbsp;|&nbsp; ');
        return `<tr>
            <td style="color:var(--text-dim);font-size:0.85rem;white-space:nowrap">${formatDate(s.created_at)}</td>
            <td style="font-size:0.82rem">${preview}</td>
            <td><code style="color:var(--text-dim);font-size:0.78rem">${escHTML(s.ip_address || '-')}</code></td>
            <td>
                <div class="btn-group">
                    <button class="btn btn-secondary btn-sm" onclick="showSubmissionDetail('${s.id}', '${s.form_id}')">👁️</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteSubmission('${s.id}')">🗑️</button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

async function showSubmissionDetail(submissionId, formId) {
    try {
        const res = await fetch(`${API_BASE}/forms/${formId}/submissions`);
        const data = await res.json();
        const sub = (data.data || []).find(s => s.id === submissionId);
        if (sub) {
            document.getElementById('submissionDetail').textContent = JSON.stringify(JSON.parse(sub.data || '{}'), null, 2);
            document.getElementById('submissionModal').classList.add('show');
        }
    } catch (err) { showToast('Failed', 'error'); }
}

function closeSubmissionModal() {
    document.getElementById('submissionModal').classList.remove('show');
}

async function deleteSubmission(id) {
    if (!confirm('Delete this submission?')) return;
    try {
        await fetch(`${API_BASE}/form-submissions/${id}`, { method: 'DELETE' });
        showToast('Deleted', 'success');
        refreshSubmissions();
    } catch (err) { showToast('Failed', 'error'); }
}

async function clearAllSubmissions() {
    if (!currentSubmissionsFormId) return;
    if (!confirm('Clear ALL submissions for this form?')) return;
    try {
        await fetch(`${API_BASE}/forms/${currentSubmissionsFormId}/submissions`, { method: 'DELETE' });
        showToast('All submissions cleared', 'success');
        refreshSubmissions();
    } catch (err) { showToast('Failed', 'error'); }
}
