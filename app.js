(function() {
    const navLinks = document.querySelectorAll('.nav-link');
    const views = document.querySelectorAll('.view');
    const sidebar = document.getElementById('sidebar');
    const sidebarToggle = document.getElementById('sidebarToggle');
    const themeToggle = document.getElementById('themeToggle');

    const state = {
        systemName: 'Smart Irrigation',
        units: 'metric',
        // auth (backend-backed)
        session: { email: null, token: null, user: null },
        zones: [
            { id: 'zone-1', name: 'Front Lawn', isOn: false, moisture: 42, flow: 0 },
            { id: 'zone-2', name: 'Back Garden', isOn: false, moisture: 35, flow: 0 },
            { id: 'zone-3', name: 'Orchard', isOn: false, moisture: 28, flow: 0 },
            { id: 'zone-4', name: 'Greenhouse', isOn: false, moisture: 48, flow: 0 }
        ],
        sensors: [
            { id: 'sensor-1', name: 'Soil Probe A', soil: 42, temp: 22.1, hum: 55, lastUpdate: Date.now() },
            { id: 'sensor-2', name: 'Soil Probe B', soil: 38, temp: 24.3, hum: 49, lastUpdate: Date.now() },
            { id: 'sensor-3', name: 'Ambient', soil: 0, temp: 26.0, hum: 40, lastUpdate: Date.now() }
        ],
        schedules: {},
        alerts: [],
        usageHistory: [] // { ts: number, liters: number }
    };

    function saveState() {
        localStorage.setItem('smart-irrigation-state', JSON.stringify(state));
    }
    function loadState() {
        try {
            const raw = localStorage.getItem('smart-irrigation-state');
            if (raw) {
                const parsed = JSON.parse(raw);
                Object.assign(state, parsed);
            }
        } catch (_) {}
    }

    // AUTH HELPERS
    function isLoggedIn() {
        return !!state.session && !!state.session.token;
    }
    function getCurrentUser() {
        if (!isLoggedIn()) return null;
        return state.session.user || null;
    }
    async function apiRequest(path, options = {}) {
        const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
        if (state.session.token) headers['Authorization'] = `Bearer ${state.session.token}`;
        const res = await fetch(path, Object.assign({}, options, { headers }));
        const isJson = (res.headers.get('content-type') || '').includes('application/json');
        const body = isJson ? await res.json() : await res.text();
        if (!res.ok) {
            const msg = isJson && body && body.error ? body.error : res.statusText;
            throw new Error(msg || 'Request failed');
        }
        return body;
    }
    async function registerUser(email, password, profile) {
        const payload = { email: String(email).trim().toLowerCase(), password, name: profile?.name, address: profile?.address };
        const out = await apiRequest('/api/register', { method: 'POST', body: JSON.stringify(payload) });
        state.session.token = out.token;
        state.session.email = out.user.email;
        state.session.user = out.user;
        saveState();
        return true;
    }
    async function loginUser(email, password) {
        const payload = { email: String(email).trim().toLowerCase(), password };
        const out = await apiRequest('/api/login', { method: 'POST', body: JSON.stringify(payload) });
        state.session.token = out.token;
        state.session.email = out.user.email;
        state.session.user = out.user;
        saveState();
        return true;
    }
    function logoutUser() {
        state.session = { email: null, token: null, user: null };
        saveState();
    }
    async function fetchMe() {
        if (!state.session.token) return null;
        const out = await apiRequest('/api/me', { method: 'GET' });
        state.session.user = out.user;
        state.session.email = out.user.email;
        saveState();
        return out.user;
    }

    function switchView(viewKey) {
        views.forEach(v => v.classList.remove('active'));
        navLinks.forEach(l => l.classList.remove('active'));
        const el = document.getElementById(`view-${viewKey}`);
        const link = document.querySelector(`.nav-link[data-view="${viewKey}"]`);
        if (el) el.classList.add('active');
        if (link) link.classList.add('active');
        if (window.innerWidth <= 900) sidebar.classList.remove('open');
    }

    function renderAuth() {
        const appShell = document.querySelector('.app-shell');
        const authShell = document.getElementById('auth');
        const userNameEls = document.querySelectorAll('.user-name');
        const userMenu = document.getElementById('userMenu');
        if (isLoggedIn()) {
            appShell.style.display = '';
            authShell.style.display = 'none';
            const user = getCurrentUser();
            const displayName = user?.name || state.session.email;
            userNameEls.forEach(el => el.textContent = displayName);
            if (userMenu) userMenu.style.display = '';
        } else {
            appShell.style.display = 'none';
            authShell.style.display = '';
            // default to login view
            document.getElementById('auth-login').classList.add('active');
            document.getElementById('auth-register').classList.remove('active');
            if (userMenu) userMenu.style.display = 'none';
        }
    }

    function hydrateProfile() {
        const user = getCurrentUser();
        if (!user) return;
        const nameEl = document.getElementById('profileName');
        const addrEl = document.getElementById('profileAddress');
        const emailEl = document.getElementById('profileEmail');
        if (nameEl) nameEl.value = user.name || '';
        if (addrEl) addrEl.value = user.address || '';
        if (emailEl) emailEl.value = user.email || '';
    }

    function formatTime(ts) {
        const d = new Date(ts);
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    function renderZones() {
        const grid = document.getElementById('zonesGrid');
        grid.innerHTML = '';
        const tpl = document.getElementById('zone-card-template');
        const query = (document.getElementById('zonesFilter')?.value || '').toLowerCase();
        state.zones.filter(z => !query || z.name.toLowerCase().includes(query)).forEach(zone => {
            const node = tpl.content.cloneNode(true);
            const root = node.querySelector('.zone-card');
            root.dataset.zoneId = zone.id;
            root.querySelector('.card-title').textContent = zone.name;
            root.querySelector('.moisture').textContent = zone.moisture;
            root.querySelector('.flow').textContent = zone.flow.toFixed(1);
            const badge = root.querySelector('.status-badge');
            badge.textContent = zone.isOn ? 'ON' : 'OFF';
            badge.classList.toggle('on', zone.isOn);
            badge.classList.toggle('off', !zone.isOn);
            const toggle = root.querySelector('.toggle-btn');
            toggle.textContent = zone.isOn ? 'Stop' : 'Start';
            toggle.addEventListener('click', () => {
                zone.isOn = !zone.isOn;
                zone.flow = zone.isOn ? 5 + Math.random() * 4 : 0;
                if (zone.isOn) notify(`${zone.name} started`, 'success');
                else notify(`${zone.name} stopped`, 'info');
                saveState();
                renderZones();
            });
            const runNowBtn = document.createElement('button');
            runNowBtn.className = 'btn';
            runNowBtn.textContent = 'Run Now';
            runNowBtn.addEventListener('click', () => {
                zone.isOn = true;
                zone.flow = 6 + Math.random() * 3;
                notify(`Running ${zone.name} now`, 'success');
                saveState();
                renderZones();
            });
            root.querySelector('.controls').appendChild(runNowBtn);
            grid.appendChild(node);
        });
        wireZoneBulkControls();
    }

    function renderSensors() {
        const grid = document.getElementById('sensorsGrid');
        grid.innerHTML = '';
        const tpl = document.getElementById('sensor-card-template');
        const query = (document.getElementById('sensorsFilter')?.value || '').toLowerCase();
        state.sensors.filter(s => !query || s.name.toLowerCase().includes(query)).forEach(s => {
            const node = tpl.content.cloneNode(true);
            const root = node.querySelector('.sensor-card');
            root.querySelector('.card-title').textContent = s.name;
            root.querySelector('.soil').textContent = s.soil;
            root.querySelector('.temp').textContent = s.temp.toFixed(1);
            root.querySelector('.hum').textContent = s.hum;
            root.querySelector('.last-update').textContent = formatTime(s.lastUpdate);
            grid.appendChild(node);
        });
    }

    function tickSensors() {
        state.sensors.forEach(s => {
            const delta = (Math.random() - 0.5) * 2;
            s.soil = Math.max(0, Math.min(100, Math.round(s.soil + delta)));
            s.temp = Math.max(-10, Math.min(50, s.temp + (Math.random() - 0.5) * 0.4));
            s.hum = Math.max(0, Math.min(100, Math.round(s.hum + (Math.random() - 0.5) * 2)));
            s.lastUpdate = Date.now();
        });
        renderSensors();
        maybeGenerateAlerts();
        saveState();
    }

    function renderSchedule() {
        const container = document.getElementById('scheduleContainer');
        container.innerHTML = '';
        const doc = document.createDocumentFragment();
        state.zones.forEach(zone => {
            const wrapper = document.createElement('div');
            wrapper.className = 'card';
            wrapper.innerHTML = `
                <div class="card-header"><h3 class="card-title">${zone.name}</h3></div>
                <div class="card-body">
                    <div class="metrics">Next run: <span class="next-run">${state.schedules[zone.id]?.time || 'Not set'}</span></div>
                    <div class="controls">
                        <input type="time" value="${state.schedules[zone.id]?.time || ''}" />
                        <select>
                            <option value="daily">Daily</option>
                            <option value="weekday">Weekdays</option>
                            <option value="weekend">Weekends</option>
                        </select>
                        <input type="number" min="1" max="60" placeholder="Duration (min)" value="${state.schedules[zone.id]?.duration || ''}" />
                        <button class="btn primary">Save</button>
                    </div>
                </div>
            `;
            const saveBtn = wrapper.querySelector('button');
            saveBtn.addEventListener('click', () => {
                const time = wrapper.querySelector('input[type="time"]').value;
                const freq = wrapper.querySelector('select').value;
                const duration = parseInt(wrapper.querySelector('input[type="number"]').value, 10) || 0;
                state.schedules[zone.id] = { time, freq, duration };
                notify(`Saved schedule for ${zone.name}`, 'success');
                renderSchedule();
                saveState();
            });
            doc.appendChild(wrapper);
        });
        container.appendChild(doc);
    }

    function renderAnalytics() {
        const canvas = document.getElementById('usageChart');
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const days = 14;
        const now = Date.now();
        const dayMs = 24 * 60 * 60 * 1000;
        const buckets = new Array(days).fill(0);
        state.usageHistory.forEach(p => {
            const age = now - p.ts;
            const dayIdxFromEnd = Math.floor(age / dayMs);
            const idx = days - 1 - dayIdxFromEnd;
            if (idx >= 0 && idx < days) buckets[idx] += p.liters;
        });
        const data = buckets.map(v => Math.round(v));
        const max = Math.max(...data);
        const padding = 24;
        const w = canvas.width - padding * 2;
        const h = canvas.height - padding * 2;
        ctx.strokeStyle = '#2a3446';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 4; i++) {
            const y = padding + (h * i) / 4;
            ctx.beginPath(); ctx.moveTo(padding, y); ctx.lineTo(padding + w, y); ctx.stroke();
        }
        ctx.strokeStyle = '#3ba55c';
        ctx.fillStyle = 'rgba(59,165,92,0.2)';
        ctx.beginPath();
        data.forEach((v, i) => {
            const x = padding + (w * i) / (days - 1);
            const y = padding + h - (v / max) * h;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.lineTo(padding + w, padding + h);
        ctx.lineTo(padding, padding + h);
        ctx.closePath();
        ctx.fill();
    }

    function wireZoneBulkControls() {
        const startAll = document.getElementById('startAll');
        const stopAll = document.getElementById('stopAll');
        if (startAll && stopAll) {
            startAll.onclick = () => {
                state.zones.forEach(z => { z.isOn = true; z.flow = 5 + Math.random() * 4; });
                notify('All zones started', 'success');
                saveState();
                renderZones();
            };
            stopAll.onclick = () => {
                state.zones.forEach(z => { z.isOn = false; z.flow = 0; });
                notify('All zones stopped', 'info');
                saveState();
                renderZones();
            };
        }
    }

    function tickZonesAndUsage() {
        // accumulate usage for zones that are on; reduce moisture gradually
        const intervalMin = 4 / 60; // 4s tick in minutes
        let totalLiters = 0;
        state.zones.forEach(z => {
            if (z.isOn) {
                totalLiters += z.flow * intervalMin;
                z.moisture = Math.min(100, z.moisture + 0.3);
            } else {
                z.moisture = Math.max(0, z.moisture - 0.1);
            }
        });
        if (totalLiters > 0) {
            state.usageHistory.push({ ts: Date.now(), liters: totalLiters });
            // cap to last ~60 days worth of entries
            if (state.usageHistory.length > 5000) state.usageHistory.splice(0, state.usageHistory.length - 5000);
        }
        renderZones();
        renderAnalytics();
    }

    function maybeGenerateAlerts() {
        state.zones.forEach(z => {
            if (!z.isOn && z.moisture < 25) {
                const key = `${z.id}-dry`;
                if (!state.alerts.find(a => a.key === key)) {
                    state.alerts.unshift({ key, type: 'warning', message: `${z.name}: Low soil moisture (${z.moisture}%)`, ts: Date.now() });
                }
            }
        });
        renderAlerts();
    }

    function renderAlerts() {
        const list = document.getElementById('alertsList');
        list.innerHTML = '';
        state.alerts.slice(0, 20).forEach((a, idx) => {
            const li = document.createElement('li');
            li.className = 'card';
            li.innerHTML = `
                <div class="card-body">
                    <div>${a.message}</div>
                    <div class="subtle">${new Date(a.ts).toLocaleString()}</div>
                </div>`;
            const dismiss = document.createElement('button');
            dismiss.className = 'btn';
            dismiss.textContent = 'Dismiss';
            dismiss.style.margin = '8px 0 0 14px';
            dismiss.addEventListener('click', () => {
                const index = state.alerts.findIndex(x => x.key === a.key && x.ts === a.ts);
                if (index >= 0) state.alerts.splice(index, 1);
                saveState();
                renderAlerts();
            });
            li.querySelector('.card-body').appendChild(dismiss);
            list.appendChild(li);
        });
    }

    function notify(message, kind) {
        const node = document.createElement('div');
        node.className = 'toast';
        node.textContent = message;
        document.body.appendChild(node);
        setTimeout(() => node.remove(), 2500);
    }

    function wireNav() {
        navLinks.forEach(link => link.addEventListener('click', (e) => {
            e.preventDefault();
            const view = link.getAttribute('data-view');
            switchView(view);
            if (view === 'profile') hydrateProfile();
        }));
        sidebarToggle.addEventListener('click', () => {
            sidebar.classList.toggle('open');
        });
        themeToggle.addEventListener('click', () => {
            document.documentElement.classList.toggle('light');
            const isLight = document.documentElement.classList.contains('light');
            localStorage.setItem('theme-preference', isLight ? 'light' : 'dark');
        });
        document.getElementById('settingsForm').addEventListener('submit', (e) => {
            e.preventDefault();
            const name = document.getElementById('systemName').value.trim() || 'Smart Irrigation';
            const units = document.getElementById('units').value;
            state.systemName = name; state.units = units;
            document.querySelector('.app-title').textContent = name;
            saveState();
            notify('Settings saved', 'success');
        });
        // auth nav
        const toLogin = document.getElementById('toLogin');
        const toRegister = document.getElementById('toRegister');
        if (toLogin && toRegister) {
            toLogin.addEventListener('click', (e) => {
                e.preventDefault();
                document.getElementById('auth-login').classList.add('active');
                document.getElementById('auth-register').classList.remove('active');
            });
            toRegister.addEventListener('click', (e) => {
                e.preventDefault();
                document.getElementById('auth-register').classList.add('active');
                document.getElementById('auth-login').classList.remove('active');
            });
        }
        const logoutBtn = document.getElementById('logoutBtn');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', () => {
                logoutUser();
                renderAuth();
            });
        }
        const zonesFilter = document.getElementById('zonesFilter');
        if (zonesFilter) zonesFilter.addEventListener('input', renderZones);
        const sensorsFilter = document.getElementById('sensorsFilter');
        if (sensorsFilter) sensorsFilter.addEventListener('input', renderSensors);
        const clearAll = document.getElementById('alertsClearAll');
        if (clearAll) clearAll.addEventListener('click', () => { state.alerts = []; saveState(); renderAlerts(); });
        const exportBtn = document.getElementById('exportBtn');
        const importBtn = document.getElementById('importBtn');
        const importFile = document.getElementById('importFile');
        if (exportBtn) exportBtn.addEventListener('click', () => {
            const blob = new Blob([JSON.stringify(state)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; a.download = 'smart-irrigation-state.json'; a.click();
            setTimeout(() => URL.revokeObjectURL(url), 500);
        });
        if (importBtn && importFile) {
            importBtn.addEventListener('click', () => importFile.click());
            importFile.addEventListener('change', async () => {
                const file = importFile.files[0];
                if (!file) return;
                try {
                    const text = await file.text();
                    const next = JSON.parse(text);
                    Object.assign(state, next);
                    saveState();
                    hydrateSettings();
                    renderAuth();
                    renderZones();
                    renderSensors();
                    renderSchedule();
                    renderAnalytics();
                    renderAlerts();
                    notify('Imported state', 'success');
                } catch (_) {
                    notify('Invalid import file', 'error');
                } finally {
                    importFile.value = '';
                }
            });
        }
        // auth forms
        const loginForm = document.getElementById('loginForm');
        const registerForm = document.getElementById('registerForm');
        if (loginForm) {
            loginForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const email = document.getElementById('loginEmail').value;
                const pass = document.getElementById('loginPassword').value;
                try {
                    await loginUser(email, pass);
                    notify('Welcome back', 'success');
                    renderAuth();
                } catch (err) {
                    notify(err.message || 'Login failed', 'error');
                }
            });
        }
        if (registerForm) {
            registerForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const name = document.getElementById('regName').value;
                const address = document.getElementById('regAddress').value;
                const email = document.getElementById('regEmail').value;
                const pass = document.getElementById('regPassword').value;
                const pass2 = document.getElementById('regPassword2').value;
                try {
                    if (pass !== pass2) throw new Error('Passwords do not match');
                    await registerUser(email, pass, { name, address });
                    notify('Account created', 'success');
                    renderAuth();
                    hydrateProfile();
                } catch (err) {
                    notify(err.message || 'Registration failed', 'error');
                }
            });
        }
        const profileForm = document.getElementById('profileForm');
        if (profileForm) {
            profileForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                if (!isLoggedIn()) return;
                const name = document.getElementById('profileName').value.trim();
                const address = document.getElementById('profileAddress').value.trim();
                try {
                    await apiRequest('/api/me', { method: 'PUT', body: JSON.stringify({ name, address }) });
                    await fetchMe();
                    renderAuth();
                    notify('Profile updated', 'success');
                } catch (err) {
                    notify(err.message || 'Update failed', 'error');
                }
            });
        }
        const passwordForm = document.getElementById('passwordForm');
        if (passwordForm) {
            passwordForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                if (!isLoggedIn()) return;
                const currentPassword = document.getElementById('currentPassword').value;
                const newPassword = document.getElementById('newPassword').value;
                const newPassword2 = document.getElementById('newPassword2').value;
                if (newPassword !== newPassword2) return notify('New passwords do not match', 'error');
                try {
                    await apiRequest('/api/me/password', { method: 'PUT', body: JSON.stringify({ currentPassword, newPassword }) });
                    notify('Password updated', 'success');
                    passwordForm.reset();
                } catch (err) {
                    notify(err.message || 'Password update failed', 'error');
                }
            });
        }
    }

    function hydrateSettings() {
        document.getElementById('systemName').value = state.systemName;
        document.getElementById('units').value = state.units;
        document.querySelector('.app-title').textContent = state.systemName;
    }

    function init() {
        loadState();
        wireNav();
        hydrateSettings();
        // try fetch current user if token exists
        // hydrate theme
        const pref = localStorage.getItem('theme-preference');
        if (pref === 'light') document.documentElement.classList.add('light');
        if (state.session.token) {
            fetchMe().finally(() => {
                renderAuth();
            });
        } else {
            renderAuth();
        }
        renderZones();
        renderSensors();
        renderSchedule();
        renderAnalytics();
        renderAlerts();
        setInterval(tickSensors, 4000);
        setInterval(tickZonesAndUsage, 4000);
        window.addEventListener('resize', renderAnalytics);
        if (location.hash) {
            const key = location.hash.replace('#', '');
            const link = document.querySelector(`.nav-link[data-view="${key}"]`);
            if (link) switchView(key);
        }
    }

    document.addEventListener('DOMContentLoaded', init);
})();



