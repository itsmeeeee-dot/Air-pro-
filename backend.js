/* Air-Pro Tech backend bridge: logins, shared data, live sync, offline queue, AI and voice.
   Gives the app the same interface it used inside Claude: window.claude.use(name). */
(function () {
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LSCFG = 'airpro-cfg', LSPROF = 'airpro-profile', LSOUT = 'airpro-outbox';
  const MODEL = 'claude-opus-5-5';

  /* ---------- config ---------- */
  function getCfg() {
    try {
      const q = new URLSearchParams(location.search);
      if (q.get('u') && q.get('k')) {
        localStorage.setItem(LSCFG, JSON.stringify({ url: q.get('u'), key: q.get('k') }));
        history.replaceState(null, '', location.pathname);
      }
    } catch (e) {}
    const c = window.AIRPRO_CONFIG || {};
    if (c.supabaseUrl && c.supabaseAnonKey) return { url: c.supabaseUrl.replace(/\/$/, ''), key: c.supabaseAnonKey, fromFile: true };
    try { const s = JSON.parse(localStorage.getItem(LSCFG) || 'null'); if (s && s.url && s.key) return { url: s.url.replace(/\/$/, ''), key: s.key }; } catch (e) {}
    return null;
  }

  /* ---------- overlay (setup, login, waiting) ---------- */
  let overlay;
  function show(html) {
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'gate';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:50;background:var(--bg,#0C0D0F);overflow:auto;padding:24px 16px';
      document.body.appendChild(overlay);
    }
    const logo = (document.querySelector('.brand svg') || {}).outerHTML || '';
    overlay.innerHTML = `<div style="max-width:420px;margin:0 auto"><div class="brand" style="margin:12px 0 20px">${logo}<div><b>AIR-PRO</b><small>Heating · Cooling</small></div></div>${html}</div>`;
    overlay.style.display = 'block';
  }
  function hide() { if (overlay) overlay.style.display = 'none'; }

  function showSetup() {
    show(`<h1>First-time setup</h1>
      <p class="mute">Paste the two values from Supabase &gt; Project Settings &gt; API. You only do this once; your techs get them through your invite link.</p>
      <label for="cfgUrl">Project URL</label><input id="cfgUrl" placeholder="https://xxxx.supabase.co" autocapitalize="off" autocorrect="off">
      <label for="cfgKey">Anon public key</label><textarea id="cfgKey" style="min-height:90px" autocapitalize="off" autocorrect="off"></textarea>
      <div style="margin-top:14px"><button class="p" id="cfgSave">Connect</button></div><p class="err" id="cfgErr"></p>`);
    $('#cfgSave').onclick = () => {
      const url = $('#cfgUrl').value.trim(), key = $('#cfgKey').value.trim();
      if (!/^https:\/\/.+/.test(url) || key.length < 20) { $('#cfgErr').textContent = 'Check both values and try again.'; return; }
      localStorage.setItem(LSCFG, JSON.stringify({ url, key }));
      location.reload();
    };
  }

  function showLogin(mode, msg) {
    const signup = mode === 'signup';
    show(`<h1>${signup ? 'Create account' : 'Sign in'}</h1>
      <p class="mute">${signup ? 'Use your work email. The owner approves new accounts.' : 'Sign in once; the app remembers you.'}</p>
      ${signup ? '<label for="lgName">Your name</label><input id="lgName" autocomplete="name">' : ''}
      <label for="lgEmail">Email</label><input id="lgEmail" type="email" autocomplete="email" autocapitalize="off">
      <label for="lgPass">Password</label><input id="lgPass" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}">
      <div style="margin-top:14px"><button class="p" id="lgGo">${signup ? 'Create account' : 'Sign in'}</button></div>
      <p class="${msg && msg.ok ? 'mute' : 'err'}" id="lgMsg">${esc(msg ? msg.text : '')}</p>
      <button id="lgSwap" style="width:100%;margin-top:8px;background:none">${signup ? 'Already have an account? Sign in' : 'New here? Create an account'}</button>
      ${signup ? '' : '<button id="lgReset" class="small" style="width:100%;margin-top:4px;background:none;color:var(--mute)">Forgot password</button>'}`);
    $('#lgSwap').onclick = () => showLogin(signup ? 'signin' : 'signup');
    const rs = $('#lgReset');
    if (rs) rs.onclick = async () => {
      const email = $('#lgEmail').value.trim(); if (!email) { $('#lgMsg').textContent = 'Type your email first.'; return; }
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
      $('#lgMsg').textContent = error ? error.message : 'Check your email for a reset link.';
    };
    $('#lgGo').onclick = async () => {
      const email = $('#lgEmail').value.trim(), password = $('#lgPass').value;
      const m = $('#lgMsg'); m.className = 'err';
      if (!email || password.length < 6) { m.textContent = 'Enter your email and a password of at least 6 characters.'; return; }
      $('#lgGo').disabled = true; m.textContent = '';
      try {
        if (signup) {
          const name = $('#lgName').value.trim();
          const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: location.origin + location.pathname } });
          if (error) throw error;
          if (!data.session) { showLogin('signin', { ok: true, text: 'Account made. Check your email to confirm it, then sign in here.' }); return; }
          await afterLogin(data.session.user);
        } else {
          const { data, error } = await sb.auth.signInWithPassword({ email, password });
          if (error) throw error;
          await afterLogin(data.user);
        }
      } catch (e) { m.textContent = e.message || 'Something went wrong. Try again.'; $('#lgGo').disabled = false; }
    };
  }

  function showWaiting(p) {
    show(`<h1>Almost in</h1><p>Thanks${p.name ? ', ' + esc(p.name) : ''}. The owner needs to approve your account. Ask them to open <b>Team</b> in Air-Pro Tech and tap Approve.</p>
      <div style="margin-top:14px"><button class="p" id="wtCheck">Check again</button></div>
      <button id="wtOut" style="width:100%;margin-top:8px;background:none">Sign out</button>`);
    $('#wtCheck').onclick = () => location.reload();
    $('#wtOut').onclick = signOut;
  }

  /* ---------- auth ---------- */
  let sb = null, me = null, profile = null, readyResolve;
  const ready = new Promise((r) => (readyResolve = r));
  window.AP = { pending: [], onChange: null, approve, removeTech, signOut, inviteLink, profile: () => profile };

  async function loadProfile(uid) {
    for (let i = 0; i < 4; i++) {
      try {
        const { data, error } = await sb.from('profiles').select('*').eq('id', uid).maybeSingle();
        if (error) throw error;
        if (data) { localStorage.setItem(LSPROF, JSON.stringify(data)); return data; }
      } catch (e) {
        const cached = JSON.parse(localStorage.getItem(LSPROF) || 'null');
        if (cached && cached.id === uid) return cached;
      }
      await new Promise((r) => setTimeout(r, 700));
    }
    return null;
  }

  async function afterLogin(user) {
    profile = await loadProfile(user.id);
    if (!profile) { showLogin('signin', { text: "Couldn't load your account. Check your signal and try again." }); return; }
    if (profile.role !== 'owner' && profile.role !== 'tech') { showWaiting(profile); return; }
    me = user.id;
    hide();
    startRealtime();
    flushOutbox();
    if (profile.role === 'owner') loadPending();
    readyResolve();
  }

  async function loadPending() {
    try {
      const { data } = await sb.from('profiles').select('id,name,email,role').eq('role', 'pending').order('created_at');
      window.AP.pending = data || [];
      if (window.AP.onChange) window.AP.onChange();
    } catch (e) {}
  }
  async function approve(id) { await sb.from('profiles').update({ role: 'tech' }).eq('id', id); await loadPending(); }
  async function removeTech(id) { await sb.from('profiles').update({ role: 'removed' }).eq('id', id); await loadPending(); }
  async function signOut() {
    try { await sb.auth.signOut(); } catch (e) {}
    ['platetech-v2', 'platetech-v1', 'platetech-chat', LSPROF, LSOUT].forEach((k) => localStorage.removeItem(k));
    Object.keys(localStorage).filter((k) => k.startsWith('platetech-up-')).forEach((k) => localStorage.removeItem(k));
    location.reload();
  }
  function inviteLink() {
    const c = getCfg(); if (!c) return location.href;
    const base = location.origin + location.pathname;
    return c.fromFile ? base : base + '?u=' + encodeURIComponent(c.url) + '&k=' + encodeURIComponent(c.key);
  }

  /* ---------- data (same shape the app already uses) ---------- */
  const subs = {};
  const outbox = () => { try { return JSON.parse(localStorage.getItem(LSOUT) || '[]'); } catch (e) { return []; } };
  const saveOut = (o) => { try { localStorage.setItem(LSOUT, JSON.stringify(o)); } catch (e) {} };
  const techFor = (c, obj) => (c === 'team' ? me : (obj && obj.tech) || (c === 'days' || c === 'jobs' ? me : null));
  const isNetErr = (e) => !navigator.onLine || /fetch|network|Failed/i.test(String(e && (e.message || e)));

  async function fetchColl(c) {
    const { data, error } = await sb.from('docs').select('data').eq('coll', c);
    if (error) throw error;
    const list = data.map((r) => r.data);
    const pend = outbox().filter((o) => o.coll === c);
    pend.forEach((o) => { const i = list.findIndex((x) => x && x.id === o.id); if (o.del) { if (i >= 0) list.splice(i, 1); } else if (i >= 0) list[i] = o.data; else list.push(o.data); });
    return list;
  }
  const snap = (list) => ({ docs: list.map((d) => ({ id: d && d.id, data: () => d })), metadata: { fromCache: false } });
  function refresh(c) { (subs[c] || []).forEach((fn) => fn()); }

  async function write(op) {
    try {
      if (op.del) {
        const { error } = await sb.from('docs').delete().eq('coll', op.coll).eq('id', op.id); if (error) throw error;
      } else {
        const { error } = await sb.from('docs').upsert({ coll: op.coll, id: op.id, tech: op.tech, data: op.data, updated_at: new Date().toISOString() });
        if (error) throw error;
      }
      return true;
    } catch (e) {
      if (isNetErr(e)) { const o = outbox().filter((x) => !(x.coll === op.coll && x.id === op.id)); o.push(op); saveOut(o); return false; }
      throw e;
    }
  }
  let flushing = false;
  async function flushOutbox() {
    if (flushing || !sb || !me || !navigator.onLine) return; flushing = true;
    try {
      for (const op of outbox()) {
        try { await write(op); saveOut(outbox().filter((x) => !(x.coll === op.coll && x.id === op.id && x.t === op.t))); }
        catch (e) { if (isNetErr(e)) break; saveOut(outbox().filter((x) => !(x.coll === op.coll && x.id === op.id && x.t === op.t))); }
      }
    } finally { flushing = false; }
    Object.keys(subs).forEach(refresh);
  }
  window.addEventListener('online', flushOutbox);
  setInterval(flushOutbox, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && me) { flushOutbox(); if (profile && profile.role === 'owner') loadPending(); } });

  const db = {
    collection(c) {
      return {
        get: async () => snap(await fetchColl(c)),
        onSnapshot(cb, ecb) {
          const run = async () => { try { cb(snap(await fetchColl(c))); } catch (e) { if (ecb) ecb(e); } };
          (subs[c] = subs[c] || []).push(run); run();
          return () => { subs[c] = (subs[c] || []).filter((f) => f !== run); };
        },
      };
    },
    doc(path) {
      const i = path.indexOf('/'); const c = path.slice(0, i), id = path.slice(i + 1);
      const get = async () => {
        const { data, error } = await sb.from('docs').select('data').eq('coll', c).eq('id', id).maybeSingle();
        if (error) throw error;
        return { exists: !!data, id, data: () => (data ? data.data : undefined) };
      };
      return {
        get,
        async set(obj) { const op = { coll: c, id, tech: techFor(c, obj), data: obj, t: Date.now() }; await write(op); refresh(c); },
        async delete() { await write({ coll: c, id, del: true, t: Date.now() }); refresh(c); },
        onSnapshot(cb, ecb) {
          const run = async () => { try { cb(await get()); } catch (e) { if (ecb) ecb(e); } };
          (subs[c] = subs[c] || []).push(run); run();
          return () => { subs[c] = (subs[c] || []).filter((f) => f !== run); };
        },
      };
    },
  };

  let rtTimers = {};
  function startRealtime() {
    try {
      sb.channel('docs-live').on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, (p) => {
        const c = (p.new && p.new.coll) || (p.old && p.old.coll);
        const run = (k) => { clearTimeout(rtTimers[k]); rtTimers[k] = setTimeout(() => refresh(k), 400); };
        if (c) run(c); else Object.keys(subs).forEach(run);
      }).subscribe();
    } catch (e) {}
  }

  /* ---------- people ---------- */
  const names = {};
  const user = {
    id: async () => me,
    isOwner: async () => !!profile && profile.role === 'owner',
    canEdit: async () => !!profile && profile.role === 'owner',
    async profiles(ids) {
      const need = ids.filter((x) => !(x in names));
      if (need.length) {
        try { const { data } = await sb.from('profiles').select('id,name,email').in('id', need); (data || []).forEach((p) => (names[p.id] = { name: p.name || (p.email || '').split('@')[0] })); } catch (e) {}
      }
      const out = {}; ids.forEach((x) => (out[x] = names[x] || { name: '' })); return out;
    },
  };

  /* ---------- AI (Claude through the 'ai' function) ---------- */
  async function callAI(body, signal) {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) throw { code: 'not_granted', message: 'Not signed in' };
    const r = await fetch(cfg.url + '/functions/v1/ai', {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token, apikey: cfg.key },
      body: JSON.stringify(body),
    });
    const txt = await r.text();
    let j; try { j = JSON.parse(txt); } catch (e) { j = { error: txt }; }
    if (!r.ok) throw { code: r.status === 429 || r.status === 529 ? 'rate_limited' : r.status === 403 ? 'not_granted' : 'error', message: (j.error && (j.error.message || j.error)) || txt };
    return j;
  }
  const toB64 = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(blob); });

  async function sample(input, opts = {}) {
    let msgs = typeof input === 'string' ? [{ role: 'user', content: input }] : input.map((m) => ({ role: m.role, content: m.content }));
    if (opts.images && opts.images.length) {
      const last = msgs[msgs.length - 1];
      const imgs = await Promise.all(opts.images.map(async (b) => ({ type: 'image', source: { type: 'base64', media_type: /png|webp|gif/.test(b.type) ? b.type : 'image/jpeg', data: await toB64(b) } })));
      last.content = [...imgs, { type: 'text', text: typeof last.content === 'string' ? last.content : '' }];
    }
    const tools = (opts.tools || []).map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema || { type: 'object', properties: {} } }));
    let text = '';
    for (let round = 0; round < 10; round++) {
      const r = await callAI({ model: MODEL, max_tokens: 4096, messages: msgs, tools }, opts.signal);
      const blocks = r.content || [];
      text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      if (r.stop_reason !== 'tool_use') break;
      msgs = [...msgs, { role: 'assistant', content: blocks }];
      const results = [];
      for (const b of blocks.filter((x) => x.type === 'tool_use')) {
        const t = (opts.tools || []).find((x) => x.name === b.name);
        try { const out = t ? await t.execute(b.input || {}) : { error: 'Unknown tool' }; results.push({ type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(out ?? null).slice(0, 60000) }); }
        catch (e) { results.push({ type: 'tool_result', tool_use_id: b.id, content: String(e && e.message || e), is_error: true }); }
      }
      msgs = [...msgs, { role: 'user', content: results }];
      if (opts.onText) opts.onText({ text: 'Looking that up…', delta: '' });
    }
    if (opts.onText) opts.onText({ text, delta: text });
    return { text, truncated: false };
  }
  sample.json = async (input, opts = {}) => {
    const { text } = await sample(input, opts);
    const t = text.replace(/```(?:json)?/g, '');
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b < a) throw { code: 'error', message: 'No JSON in answer' };
    return JSON.parse(t.slice(a, b + 1));
  };
  sample.limits = async () => ({ images: true, webSearch: false });

  /* ---------- voice (Safari speech recognition when available) ---------- */
  function makeDictation() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    let rec = null, hp = () => {}, hf = () => {}, hs = () => {};
    return {
      onPartial: (f) => (hp = f), onFinal: (f) => (hf = f), onState: (f) => (hs = f),
      start() {
        rec = new SR(); rec.lang = 'en-US'; rec.interimResults = true; rec.continuous = true;
        rec.onresult = (e) => { let interim = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) hf({ text: r[0].transcript.trim() }); else interim += r[0].transcript; } if (interim) hp({ text: interim.trim() }); };
        rec.onend = () => hs({ state: 'idle', reason: 'stopped' });
        rec.onerror = (e) => hs({ state: 'idle', reason: e.error });
        try { rec.start(); hs({ state: 'listening' }); return Promise.resolve(); } catch (e) { return Promise.reject({ code: 'dismissed' }); }
      },
      stop() { try { rec && rec.stop(); } catch (e) {} return Promise.resolve(); },
    };
  }

  /* ---------- the interface the app calls ---------- */
  const adapters = { db, user, sample, dictation: makeDictation() };
  window.claude = { use: (name) => ready.then(() => adapters[name] || null) };

  /* ---------- start ---------- */
  const cfg = getCfg();
  function boot() {
    if (!cfg) { showSetup(); return; }
    if (!window.supabase || !window.supabase.createClient) { show('<h1>No connection</h1><p class="mute">The app needs signal the first time it opens. Connect and reload.</p><button class="p" onclick="location.reload()">Reload</button>'); return; }
    sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') showNewPassword(); });
    sb.auth.getSession().then(({ data }) => { if (data.session) afterLogin(data.session.user); else showLogin('signin'); })
      .catch(() => showLogin('signin', { text: "Couldn't reach the server. Check your signal." }));
  }
  function showNewPassword() {
    show(`<h1>New password</h1><label for="npPass">New password</label><input id="npPass" type="password" autocomplete="new-password"><div style="margin-top:14px"><button class="p" id="npGo">Save password</button></div><p class="err" id="npMsg"></p>`);
    $('#npGo').onclick = async () => { const { error } = await sb.auth.updateUser({ password: $('#npPass').value }); if (error) $('#npMsg').textContent = error.message; else location.replace(location.pathname); };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
