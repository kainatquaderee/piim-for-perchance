/*
 * PIIM for Perchance - in-page overlay (shadow DOM)
 * Exposes globalThis.PIIMCore.overlay.
 *
 * Provides: a status pill anchored near the chat field, a details panel with a
 * Findings tab and an in-page Filters editor (monospace regex rules + live
 * test box), and transient toasts. All rendering is local.
 */
(function () {
  'use strict';
  const NS = (globalThis.PIIMCore = globalThis.PIIMCore || {});
  const HOST_ID = 'piim-perchance-root';

  const SHIELD_SVG =
    '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">' +
    '<path fill="currentColor" d="M12 2l7.5 2.6v6c0 5.2-3.2 8.2-7.5 10.4C7.7 18.8 4.5 15.8 4.5 10.6v-6z"/>' +
    '<ellipse cx="12" cy="10.4" rx="4.6" ry="2.7" fill="#0e1117"/>' +
    '<circle cx="12" cy="10.4" r="1.5" fill="#fff"/>' +
    '<line x1="8.4" y1="14.6" x2="15.6" y2="6.2" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>' +
    '</svg>';

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Ubuntu, sans-serif; }
    .pill {
      pointer-events: auto;
      position: fixed;
      display: inline-flex; align-items: center; gap: 6px;
      padding: 4px 9px 4px 7px; border-radius: 999px;
      background: #171b24; color: #cfd6e4;
      border: 1px solid #2a3140; box-shadow: 0 4px 14px rgba(0,0,0,.45);
      font-size: 12px; font-weight: 600; cursor: pointer; user-select: none;
      transition: border-color .12s, transform .12s, background .12s;
    }
    .pill:hover { transform: translateY(-1px); border-color: #3d4761; }
    .pill .shield { display: inline-flex; color: #4c8bf5; }
    .pill.clean { border-color: #24503c; }
    .pill.clean .shield { color: #48c78e; }
    .pill.hit { border-color: #a4551f; background: #2a1c12; }
    .pill.hit .shield { color: #ffb020; }
    .pill .pill-count { min-width: 12px; text-align: center; }
    .pill.hit .pill-count { color: #ffb020; }
    .panel {
      pointer-events: auto;
      position: fixed;
      width: 340px; max-width: 92vw;
      max-height: min(72vh, 560px);
      display: flex; flex-direction: column;
      background: #12151c; color: #e6e9ef;
      border: 1px solid #2a3140; border-radius: 12px;
      box-shadow: 0 18px 50px rgba(0,0,0,.6);
      overflow: hidden; font-size: 13px;
    }
    header {
      display: flex; align-items: center; gap: 8px;
      padding: 10px 12px; border-bottom: 1px solid #232a37; background: #171b24;
    }
    .brand { display: inline-flex; align-items: center; gap: 7px; font-weight: 700; font-size: 13px; }
    .brand .shield { display: inline-flex; color: #4c8bf5; }
    .spacer { flex: 1 1 auto; }
    .icon {
      background: none; border: none; color: #8b93a7; cursor: pointer;
      font-size: 14px; line-height: 1; padding: 3px 6px; border-radius: 6px;
    }
    .icon:hover { background: #232a37; color: #e6e9ef; }
    .icon.on { background: #1d3050; color: #cfe0ff; }
    [hidden] { display: none !important; }
    header { touch-action: none; cursor: grab; }
    header.grabbing { cursor: grabbing; }
    header .switch, header .icon { cursor: pointer; }
    .minitab {
      pointer-events: auto; position: fixed; display: inline-flex; align-items: center; gap: 6px;
      padding: 5px 10px 5px 8px; border-radius: 999px; background: #171b24; color: #cfd6e4;
      border: 1px solid #2a3140; box-shadow: 0 6px 18px rgba(0,0,0,.5);
      font-size: 12px; font-weight: 600; cursor: pointer; user-select: none;
      transition: border-color .12s, transform .12s;
    }
    .minitab:hover { transform: translateY(-1px); border-color: #3d4761; }
    .minitab .shield { display: inline-flex; color: #4c8bf5; }
    .minitab .tab-count { min-width: 12px; text-align: center; }
    .minitab.hit { border-color: #a4551f; background: #2a1c12; }
    .minitab.hit .shield { color: #ffb020; }
    .minitab.hit .tab-count { color: #ffb020; }
    .switch { position: relative; width: 34px; height: 19px; flex: 0 0 auto; }
    .switch input { position: absolute; opacity: 0; width: 100%; height: 100%; margin: 0; cursor: pointer; }
    .switch span { position: absolute; inset: 0; background: #333c4d; border-radius: 999px; transition: background .15s; }
    .switch span::after {
      content: ""; position: absolute; top: 2px; left: 2px; width: 15px; height: 15px;
      background: #fff; border-radius: 50%; transition: transform .15s;
    }
    .switch input:checked + span { background: #3b73d1; }
    .switch input:checked + span::after { transform: translateX(15px); }
    .modes { display: flex; gap: 6px; padding: 10px 12px 4px; }
    .modes button {
      flex: 1; padding: 6px 4px; font-size: 11.5px; font-weight: 600;
      background: #1b2029; color: #9aa3b5; border: 1px solid #2a3140;
      border-radius: 8px; cursor: pointer;
    }
    .modes button.active { background: #1d3050; color: #cfe0ff; border-color: #3b73d1; }
    nav.tabs { display: flex; gap: 4px; padding: 8px 12px 0; border-bottom: 1px solid #232a37; }
    nav.tabs .tab {
      background: none; border: none; color: #8b93a7; cursor: pointer;
      padding: 6px 8px; font-size: 12px; font-weight: 600;
      border-bottom: 2px solid transparent; margin-bottom: -1px;
    }
    nav.tabs .tab.active { color: #e6e9ef; border-bottom-color: #4c8bf5; }
    .tabpane { padding: 10px 12px; overflow: auto; flex: 1 1 auto; }
    .empty { color: #8b93a7; font-size: 12px; padding: 8px 2px; }
    .fgroup { border: 1px solid #232a37; border-radius: 9px; margin-bottom: 8px; overflow: hidden; }
    .fgroup .fhead {
      display: flex; align-items: center; gap: 8px; padding: 7px 10px; background: #171b24;
    }
    .risk { width: 8px; height: 8px; border-radius: 50%; flex: 0 0 auto; }
    .risk.high { background: #ff5d5d; }
    .risk.medium { background: #ffb020; }
    .risk.low { background: #48c78e; }
    .fhead .flabel { font-weight: 600; }
    .fhead .fcount { color: #8b93a7; font-size: 11.5px; }
    .fhead .ftoken { margin-left: auto; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 10.5px; color: #7f9bd1; }
    .fbody { padding: 4px 10px 8px; }
    .fbody .fp { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 11px; color: #b9c0cf; padding: 2px 0; }
    .hint { color: #8b93a7; font-size: 11.5px; margin: 2px 0 6px; }
    .hint code { background: #1b2029; padding: 1px 4px; border-radius: 4px; font-size: 11px; }
    textarea {
      width: 100%; background: #0e1117; color: #dbe2ee; border: 1px solid #2a3140;
      border-radius: 8px; padding: 8px; font-family: ui-monospace, Menlo, Consolas, monospace;
      font-size: 11.5px; line-height: 1.5; resize: vertical; min-height: 96px;
    }
    textarea.test { min-height: 52px; }
    textarea:focus { outline: none; border-color: #3b73d1; }
    .row { display: flex; gap: 8px; margin: 8px 0; }
    .btn {
      padding: 6px 10px; font-size: 12px; font-weight: 600; cursor: pointer;
      background: #1b2029; color: #cfd6e4; border: 1px solid #2a3140; border-radius: 8px;
    }
    .btn:hover { border-color: #3d4761; }
    .btn.primary { background: #2c5bd6; border-color: #2c5bd6; color: #fff; }
    .btn.primary:hover { background: #3b73d1; }
    .test-out {
      margin: 6px 0 0; padding: 8px; min-height: 34px; white-space: pre-wrap; word-break: break-word;
      background: #0e1117; border: 1px solid #2a3140; border-radius: 8px;
      font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 11.5px; color: #9fe0b8;
    }
    .rule-errors { color: #ff8f8f; font-size: 11px; margin: 4px 0 0; white-space: pre-wrap; }
    footer {
      display: flex; align-items: center; gap: 8px; padding: 8px 12px;
      border-top: 1px solid #232a37; background: #171b24;
    }
    .link { background: none; border: none; color: #7f9bd1; cursor: pointer; font-size: 12px; padding: 2px 0; }
    .link:hover { text-decoration: underline; }
    .stat { color: #8b93a7; font-size: 11.5px; }
    .toast {
      pointer-events: auto;
      position: fixed; max-width: 92vw;
      background: #1c2330; color: #e6e9ef; border: 1px solid #a4551f;
      border-radius: 10px; padding: 9px 12px; font-size: 12.5px;
      box-shadow: 0 10px 30px rgba(0,0,0,.55); display: flex; align-items: center; gap: 10px;
    }
    .toast.blocked { border-color: #ff5d5d; background: #2a1618; }
    .toast.ok { border-color: #24503c; background: #12231b; }
    .toast .ttext { flex: 1 1 auto; }
    .toast button { background: none; border: none; color: #7f9bd1; cursor: pointer; font-size: 12px; font-weight: 600; }
  `;

  const HTML = `
    <div class="pill" id="pill" role="button" tabindex="0" title="PIIM for Perchance - click for details">
      <span class="shield">${SHIELD_SVG}</span>
      <span class="pill-count" id="pillCount">0</span>
    </div>
    <div class="minitab" id="miniTab" role="button" tabindex="0" title="PIIM for Perchance - show panel" hidden>
      <span class="shield">${SHIELD_SVG}</span>
      <span class="tab-count" id="tabCount">0</span>
    </div>
    <div class="panel" id="panel" hidden>
      <header id="header" title="Drag to move or re-pin the panel">
        <span class="brand"><span class="shield">${SHIELD_SVG}</span> PIIM for Perchance</span>
        <span class="spacer"></span>
        <label class="switch" title="Enable masking"><input type="checkbox" id="enabled"><span></span></label>
        <button class="icon" id="dockBtn" title="Dock to a corner">&#128204;</button>
        <button class="icon" id="close" title="Hide panel">&#10005;</button>
      </header>
      <div class="modes" id="modes"></div>
      <nav class="tabs">
        <button class="tab active" data-tab="findings">Findings</button>
        <button class="tab" data-tab="filters">Filters</button>
      </nav>
      <section class="tabpane" id="tab-findings">
        <div class="empty" id="findingsEmpty">Nothing detected in the field.</div>
        <div class="findings" id="findings"></div>
      </section>
      <section class="tabpane" id="tab-filters" hidden>
        <p class="hint">One rule per line: <code>name | pattern | flags</code></p>
        <textarea id="rules" spellcheck="false" placeholder="my-handle | \\bmyhandle\\b | gi"></textarea>
        <div class="rule-errors" id="ruleErrors"></div>
        <div class="row">
          <button class="btn primary" id="saveRules">Save rules</button>
          <button class="btn" id="reloadRules">Reload</button>
        </div>
        <p class="hint">Live test (stays on this device):</p>
        <textarea id="testIn" class="test" placeholder="Type text to preview masking..."></textarea>
        <pre class="test-out" id="testOut"></pre>
      </section>
      <footer>
        <button class="link" id="openOptions">All settings</button>
        <span class="spacer"></span>
        <span class="stat" id="statLine">0 masked</span>
      </footer>
    </div>
    <div class="toast" id="toast" hidden></div>
  `;

  const overlay = {
    mounted: false,
    host: null,
    shadow: null,
    el: {},
    settings: null,
    result: null,
    anchor: null,
    open: false,
    chromeVisible: true,
    dragging: false,
    panel: Object.assign({}, NS.DEFAULT_PANEL || { docked: false, corner: 'tr', left: null, top: null, collapsed: false }),
    callbacks: {
      onToggleEnabled: null,
      onModeChange: null,
      onSaveCustomRules: null,
      onOpenOptions: null,
      onPanelChange: null
    }
  };

  function rulesToText(rules) {
    return (rules || []).map(function (r) {
      return (r.name || '') + ' | ' + (r.pattern || '') + ' | ' + (r.flags || 'g');
    }).join('\n');
  }

  function textToRules(text) {
    const out = [];
    String(text || '').split('\n').forEach(function (line) {
      const t = line.trim();
      if (!t || t[0] === '#') return;
      const parts = t.split('|');
      const name = (parts[0] || '').trim();
      const pattern = (parts[1] || '').trim();
      let flags = (parts[2] || '').trim() || 'g';
      if (!pattern) return;
      if (flags.indexOf('g') === -1) flags += 'g';
      out.push({ name: name, pattern: pattern, flags: flags, enabled: true });
    });
    return out;
  }

  overlay.mount = function () {
    if (overlay.mounted || !document.documentElement) return;
    let host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = HOST_ID;
      document.documentElement.appendChild(host);
    }
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    shadow.appendChild(style);
    const wrap = document.createElement('div');
    wrap.innerHTML = HTML;
    while (wrap.firstChild) shadow.appendChild(wrap.firstChild);

    overlay.host = host;
    overlay.shadow = shadow;
    overlay.mounted = true;
    overlay.el = {
      pill: shadow.getElementById('pill'),
      pillCount: shadow.getElementById('pillCount'),
      miniTab: shadow.getElementById('miniTab'),
      tabCount: shadow.getElementById('tabCount'),
      panel: shadow.getElementById('panel'),
      header: shadow.getElementById('header'),
      dockBtn: shadow.getElementById('dockBtn'),
      enabled: shadow.getElementById('enabled'),
      close: shadow.getElementById('close'),
      modes: shadow.getElementById('modes'),
      findings: shadow.getElementById('findings'),
      findingsEmpty: shadow.getElementById('findingsEmpty'),
      rules: shadow.getElementById('rules'),
      ruleErrors: shadow.getElementById('ruleErrors'),
      saveRules: shadow.getElementById('saveRules'),
      reloadRules: shadow.getElementById('reloadRules'),
      testIn: shadow.getElementById('testIn'),
      testOut: shadow.getElementById('testOut'),
      statLine: shadow.getElementById('statLine'),
      openOptions: shadow.getElementById('openOptions'),
      toast: shadow.getElementById('toast')
    };
    overlay.bind();
    return overlay;
  };

  overlay.bind = function () {
    const el = overlay.el;
    el.pill.addEventListener('click', function () { overlay.togglePanel(); });
    el.pill.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); overlay.togglePanel(); }
    });
    el.close.addEventListener('click', function () { overlay.closePanel(); });
    el.dockBtn.addEventListener('click', function () { overlay.toggleDock(); });
    el.miniTab.addEventListener('click', function () { overlay.openPanel(); });
    el.miniTab.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); overlay.openPanel(); }
    });
    overlay.bindDrag();

    el.enabled.addEventListener('change', function () {
      if (overlay.callbacks.onToggleEnabled) overlay.callbacks.onToggleEnabled(el.enabled.checked);
    });

    el.modes.addEventListener('click', function (e) {
      const b = e.target.closest('button[data-mode]');
      if (!b) return;
      if (overlay.callbacks.onModeChange) overlay.callbacks.onModeChange(b.getAttribute('data-mode'));
    });

    overlay.shadow.querySelectorAll('.tab').forEach(function (t) {
      t.addEventListener('click', function () { overlay.setTab(t.getAttribute('data-tab')); });
    });

    el.saveRules.addEventListener('click', function () {
      const rules = textToRules(el.rules.value);
      if (overlay.callbacks.onSaveCustomRules) overlay.callbacks.onSaveCustomRules(rules);
      overlay.renderRuleErrors(rules);
      overlay.runTest();
    });
    el.reloadRules.addEventListener('click', function () {
      if (overlay.settings) el.rules.value = rulesToText(overlay.settings.customRules);
      overlay.renderRuleErrors();
    });
    el.testIn.addEventListener('input', function () { overlay.runTest(); });
    el.openOptions.addEventListener('click', function () {
      if (overlay.callbacks.onOpenOptions) overlay.callbacks.onOpenOptions();
    });
  };

  overlay.setTab = function (name) {
    const el = overlay.el;
    overlay.shadow.querySelectorAll('.tab').forEach(function (t) {
      t.classList.toggle('active', t.getAttribute('data-tab') === name);
    });
    const f = overlay.shadow.getElementById('tab-findings');
    const x = overlay.shadow.getElementById('tab-filters');
    f.hidden = name !== 'findings';
    x.hidden = name !== 'filters';
    if (name === 'filters') overlay.runTest();
  };

  /* ------------------------------- dock / hide -------------------------------- */

  const CORNERS = ['tl', 'tr', 'bl', 'br'];
  const PANEL_MARGIN = 10;

  function cornerPoint(corner, w, h) {
    const m = PANEL_MARGIN;
    switch (corner) {
      case 'tl': return { left: m, top: m };
      case 'tr': return { left: window.innerWidth - w - m, top: m };
      case 'bl': return { left: m, top: window.innerHeight - h - m };
      default: return { left: window.innerWidth - w - m, top: window.innerHeight - h - m };
    }
  }

  function nearestCorner(left, top, w, h) {
    let best = 'tr';
    let bestD = Infinity;
    CORNERS.forEach(function (c) {
      const pt = cornerPoint(c, w, h);
      const d = Math.abs(pt.left - left) + Math.abs(pt.top - top);
      if (d < bestD) { bestD = d; best = c; }
    });
    return best;
  }

  function rectOf(pt, w, h) {
    return { left: pt.left, top: pt.top, right: pt.left + w, bottom: pt.top + h };
  }

  function overlapArea(a, b) {
    const w = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    const h = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    return w * h;
  }

  // Corner pick that prefers not covering the chat field, then proximity to it.
  function chooseCorner(w, h, from) {
    const a = overlay.anchor;
    let best = 'tr';
    let bestScore = Infinity;
    CORNERS.forEach(function (c) {
      const rect = rectOf(cornerPoint(c, w, h), w, h);
      let score;
      if (a) {
        const ov = overlapArea(rect, a);
        const dx = Math.abs((rect.left + rect.right) - (a.left + a.right)) / 2;
        const dy = Math.abs((rect.top + rect.bottom) - (a.top + a.bottom)) / 2;
        score = ov > 0 ? 1e7 + ov : dx + dy;
      } else {
        const f = from || { left: 0, top: 0 };
        score = Math.abs(rect.left - f.left) + Math.abs(rect.top - f.top);
      }
      if (score < bestScore) { bestScore = score; best = c; }
    });
    return best;
  }

  overlay.savePanel = function (patch) {
    overlay.panel = Object.assign({}, overlay.panel, patch || {});
    overlay.applyPanelState(overlay.panel);
    if (overlay.callbacks.onPanelChange) overlay.callbacks.onPanelChange(Object.assign({}, overlay.panel));
  };

  overlay.applyPanelState = function (panel) {
    overlay.panel = Object.assign(
      { docked: false, corner: 'tr', left: null, top: null, collapsed: false },
      panel || {}
    );
    if (!overlay.mounted) return;
    const el = overlay.el;
    const p = overlay.panel;
    el.dockBtn.classList.toggle('on', !!p.docked);
    el.dockBtn.title = p.docked ? 'Undock (pinned ' + String(p.corner).toUpperCase() + ')' : 'Dock to a corner';
    if (p.collapsed) el.panel.hidden = true;
    else if (overlay.open) el.panel.hidden = false;
    overlay.applyChrome();
    if (overlay.open && !p.collapsed) overlay.positionPanel();
  };

  overlay.applyChrome = function () {
    if (!overlay.mounted) return;
    const el = overlay.el;
    const show = overlay.chromeVisible;
    el.pill.style.display = show ? '' : 'none';
    el.miniTab.hidden = !(show && overlay.panel && overlay.panel.collapsed);
    const total = overlay.result ? overlay.result.total : 0;
    el.miniTab.classList.toggle('hit', total > 0);
    el.tabCount.textContent = String(total);
    if (!el.miniTab.hidden) overlay.positionMiniTab();
  };

  overlay.positionMiniTab = function () {
    if (!overlay.mounted || overlay.el.miniTab.hidden) return;
    const tab = overlay.el.miniTab;
    const w = tab.offsetWidth || 64;
    const h = tab.offsetHeight || 26;
    const ps = overlay.panel;
    const corner = (ps.docked || ps.left == null) ? ps.corner : nearestCorner(ps.left, ps.top, w, h);
    const pt = cornerPoint(corner, w, h);
    tab.style.left = pt.left + 'px';
    tab.style.top = pt.top + 'px';
  };

  overlay.setChromeVisible = function (show) {
    overlay.chromeVisible = !!show;
    overlay.applyChrome();
  };

  overlay.forceHide = function () {
    if (overlay.mounted) overlay.el.panel.hidden = true;
  };

  overlay.togglePanel = function () {
    if (!overlay.mounted) overlay.mount();
    if (overlay.open) overlay.closePanel(); else overlay.openPanel();
  };

  overlay.openPanel = function () {
    if (!overlay.mounted) overlay.mount();
    overlay.open = true;
    if (overlay.panel.collapsed) overlay.savePanel({ collapsed: false });
    overlay.el.panel.hidden = false;
    overlay.applyChrome();
    overlay.positionPanel();
  };

  overlay.closePanel = function () {
    if (!overlay.mounted) return;
    overlay.open = false;
    overlay.savePanel({ collapsed: true });
  };

  overlay.toggleDock = function () {
    if (!overlay.mounted) overlay.mount();
    const r = overlay.el.panel.getBoundingClientRect();
    if (overlay.panel.docked) {
      overlay.savePanel({ docked: false, left: r.left, top: r.top });
    } else {
      overlay.savePanel({ docked: true, corner: chooseCorner(r.width, r.height, r) });
    }
  };

  overlay.openFilters = function () {
    overlay.openPanel();
    overlay.setTab('filters');
  };

  overlay.positionPanel = function () {
    if (!overlay.mounted || overlay.el.panel.hidden || overlay.dragging) return;
    const p = overlay.el.panel;
    const ps = overlay.panel;
    const width = Math.min(340, window.innerWidth - 2 * PANEL_MARGIN);
    p.style.width = width + 'px';
    p.style.right = 'auto';
    p.style.bottom = 'auto';

    if (ps.docked) {
      const h = p.getBoundingClientRect().height || 300;
      const pt = cornerPoint(ps.corner, width, h);
      p.style.left = pt.left + 'px';
      p.style.top = pt.top + 'px';
      p.style.maxHeight = Math.min(560, window.innerHeight - 2 * PANEL_MARGIN) + 'px';
      return;
    }

    if (ps.left != null && ps.top != null) {
      const rect = p.getBoundingClientRect();
      const h = rect.height || 300;
      p.style.left = Math.max(PANEL_MARGIN, Math.min(window.innerWidth - rect.width - PANEL_MARGIN, ps.left)) + 'px';
      p.style.top = Math.max(PANEL_MARGIN, Math.min(window.innerHeight - h - PANEL_MARGIN, ps.top)) + 'px';
      p.style.maxHeight = Math.min(560, window.innerHeight - 2 * PANEL_MARGIN) + 'px';
      return;
    }

    const r = overlay.anchor || { top: window.innerHeight - 60, right: window.innerWidth - 12, left: window.innerWidth - 60, bottom: window.innerHeight - 30 };
    const margin = 8;
    let left = Math.min(r.right - width, window.innerWidth - width - margin);
    left = Math.max(margin, left);
    p.style.left = left + 'px';
    const spaceAbove = r.top - margin;
    if (spaceAbove > 260) {
      p.style.top = 'auto';
      p.style.bottom = Math.max(margin, window.innerHeight - r.bottom + 44) + 'px';
      p.style.maxHeight = Math.min(560, spaceAbove - 8) + 'px';
    } else {
      p.style.top = Math.min(r.bottom + 8, window.innerHeight - 120) + 'px';
      p.style.maxHeight = Math.min(560, window.innerHeight - r.bottom - 20) + 'px';
    }
  };

  overlay.bindDrag = function () {
    const el = overlay.el;
    let drag = null;
    el.header.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest('button, label, input, a')) return;
      const r = el.panel.getBoundingClientRect();
      drag = {
        x: e.clientX, y: e.clientY, left: r.left, top: r.top,
        docked: !!overlay.panel.docked, moved: false
      };
      overlay.dragging = true;
      el.header.classList.add('grabbing');
      try { el.header.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    el.header.addEventListener('pointermove', function (e) {
      if (!drag) return;
      el.panel.style.left = (drag.left + (e.clientX - drag.x)) + 'px';
      el.panel.style.top = (drag.top + (e.clientY - drag.y)) + 'px';
      if (overlay.panel.docked) {
        overlay.panel.docked = false;
        el.dockBtn.classList.remove('on');
        el.dockBtn.title = 'Dock to a corner';
      }
      drag.moved = true;
    });
    const end = function (e) {
      if (!drag) return;
      const wasDocked = drag.docked;
      const moved = drag.moved;
      const r = el.panel.getBoundingClientRect();
      overlay.dragging = false;
      el.header.classList.remove('grabbing');
      try { el.header.releasePointerCapture(e.pointerId); } catch (err) {}
      drag = null;
      if (!moved) return;
      if (wasDocked) overlay.savePanel({ docked: true, corner: nearestCorner(r.left, r.top, r.width, r.height) });
      else overlay.savePanel({ docked: false, left: r.left, top: r.top });
    };
    el.header.addEventListener('pointerup', end);
    el.header.addEventListener('pointercancel', end);
  };

  overlay.setSettings = function (settings) {
    overlay.settings = settings;
    if (!overlay.mounted) return;
    overlay.applyPanelState(settings.panel);
    const el = overlay.el;
    el.enabled.checked = !!settings.enabled;
    el.modes.innerHTML = '';
    NS.MODES.forEach(function (m) {
      const b = document.createElement('button');
      b.setAttribute('data-mode', m.id);
      b.textContent = m.label;
      b.title = m.hint;
      if (settings.mode === m.id) b.classList.add('active');
      el.modes.appendChild(b);
    });
    if (document.activeElement !== el.rules) {
      el.rules.value = rulesToText(settings.customRules);
    }
    overlay.renderRuleErrors();
  };

  overlay.renderRuleErrors = function (rules) {
    const list = rules || (overlay.settings ? overlay.settings.customRules : []);
    const compiled = NS.compileCustomRules(list);
    overlay.el.ruleErrors.textContent = compiled.errors.map(function (e) {
      return '\u26a0 ' + (e.name || ('rule #' + (e.index + 1))) + ': ' + e.message;
    }).join('\n');
  };

  overlay.runTest = function () {
    if (!overlay.mounted) return;
    const el = overlay.el;
    const text = el.testIn.value;
    if (!text) { el.testOut.textContent = ''; return; }
    const rules = textToRules(el.rules.value);
    const settings = Object.assign({}, overlay.settings || {}, { customRules: rules, categories: Object.assign({}, NS.DEFAULT_CATEGORIES) });
    try {
      const res = NS.maskText(text, settings);
      el.testOut.textContent = res.text;
    } catch (e) {
      el.testOut.textContent = 'error: ' + e.message;
    }
  };

  overlay.setLive = function (result) {
    overlay.result = result;
    if (!overlay.mounted) return;
    const total = result ? result.total : 0;
    const pill = overlay.el.pill;
    pill.classList.toggle('hit', total > 0);
    overlay.el.pillCount.textContent = String(total);
    overlay.applyChrome();
    overlay.renderFindings(result);
  };

  overlay.renderFindings = function (result) {
    if (!overlay.mounted) return;
    const el = overlay.el;
    const findings = result ? result.findings : [];
    el.findings.innerHTML = '';
    if (!findings || !findings.length) {
      el.findingsEmpty.hidden = false;
      return;
    }
    el.findingsEmpty.hidden = true;
    const order = findings.map(function (f) { return f; });
    const groups = {};
    order.forEach(function (f) {
      if (!groups[f.category]) groups[f.category] = { meta: f, items: [] };
      groups[f.category].items.push(f);
    });
    const rank = { high: 0, medium: 1, low: 2 };
    Object.keys(groups).sort(function (a, b) {
      return (rank[groups[a].meta.risk] - rank[groups[b].meta.risk]);
    }).forEach(function (id) {
      const g = groups[id];
      const box = document.createElement('div');
      box.className = 'fgroup';
      const head = document.createElement('div');
      head.className = 'fhead';
      const dot = document.createElement('span');
      dot.className = 'risk ' + (g.meta.risk || 'low');
      const label = document.createElement('span');
      label.className = 'flabel';
      label.textContent = g.meta.label;
      const count = document.createElement('span');
      count.className = 'fcount';
      count.textContent = g.items.length + (g.items.length > 1 ? ' matches' : ' match');
      const token = document.createElement('span');
      token.className = 'ftoken';
      token.textContent = g.meta.token;
      head.appendChild(dot); head.appendChild(label); head.appendChild(count); head.appendChild(token);
      box.appendChild(head);
      const body = document.createElement('div');
      body.className = 'fbody';
      const max = 4;
      g.items.slice(0, max).forEach(function (f) {
        const p = document.createElement('div');
        p.className = 'fp';
        p.textContent = f.preview;
        body.appendChild(p);
      });
      if (g.items.length > max) {
        const more = document.createElement('div');
        more.className = 'fp';
        more.textContent = '+ ' + (g.items.length - max) + ' more';
        body.appendChild(more);
      }
      box.appendChild(body);
      el.findings.appendChild(box);
    });
  };

  overlay.setStats = function (stats) {
    if (!overlay.mounted) return;
    overlay.el.statLine.textContent = (stats && stats.total ? stats.total : 0) + ' masked';
  };

  overlay.anchorTo = function (rect) {
    overlay.anchor = rect;
    if (!overlay.mounted) return;
    const pill = overlay.el.pill;
    const margin = 8;
    const w = 52;
    let left = Math.min(Math.max(margin, rect.right - w), window.innerWidth - w - margin);
    let top = rect.top - 30;
    if (top < margin) top = Math.max(margin, rect.bottom + 6);
    pill.style.left = left + 'px';
    pill.style.top = top + 'px';
    if (!overlay.el.panel.hidden) overlay.positionPanel();
    overlay.positionMiniTab();
  };

  function toastTimeout() {}
  let toastTimer = null;
  overlay.toast = function (result, opts) {
    opts = opts || {};
    if (!overlay.mounted) overlay.mount();
    const el = overlay.el.toast;
    el.innerHTML = '';
    el.classList.toggle('blocked', opts.blocked === true);
    el.classList.toggle('ok', opts.blocked !== true);
    const text = document.createElement('span');
    text.className = 'ttext';
    if (opts.blocked) {
      text.textContent = 'Blocked - found ' + NS.summarise(result.findings) + '. Edit it or clear it before sending.';
    } else {
      text.textContent = 'Masked ' + result.total + ' item' + (result.total > 1 ? 's' : '') + ': ' + NS.summarise(result.findings);
    }
    const btn = document.createElement('button');
    btn.textContent = 'Details';
    btn.addEventListener('click', function () {
      overlay.openPanel();
      overlay.setTab('findings');
    });
    el.appendChild(text);
    el.appendChild(btn);
    el.hidden = false;
    const r = overlay.anchor || { right: window.innerWidth - 12, top: window.innerHeight - 80, bottom: window.innerHeight - 50 };
    const width = Math.min(360, window.innerWidth - 24);
    el.style.width = width + 'px';
    el.style.left = Math.max(12, Math.min(r.right - width, window.innerWidth - width - 12)) + 'px';
    el.style.top = Math.max(12, r.top - 6) + 'px';
    el.style.bottom = 'auto';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, opts.blocked ? 8000 : 4200);
  };

  overlay.hideToast = function () {
    if (overlay.mounted) overlay.el.toast.hidden = true;
  };

  NS.overlay = overlay;
})();
