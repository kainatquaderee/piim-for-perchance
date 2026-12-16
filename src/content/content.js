/*
 * PIIM for Perchance - content script
 * Finds Perchance's AI-helper chat field and masks PII the moment the message
 * is sent. Nothing is ever transmitted anywhere; masking is purely local.
 */
(function () {
  'use strict';
  const NS = globalThis.PIIMCore;
  if (!NS || !NS.overlay) return;

  const PLACEHOLDER_RE = /ask the ai|ai helper|build or change|change something/i;
  const SEND_RE = /^\s*send\s*$/i;
  const NOTICE_RE = /never enter private info/i;

  const state = {
    input: null,
    sendButton: null,
    attachedInput: null,
    settings: NS.DEFAULTS,
    stats: NS.DEFAULT_STATS(),
    bypass: false,
    lastRect: null
  };

  let liveTimer = null;

  /* ------------------------------ field finding ------------------------------ */

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 12) return false;
    const st = getComputedStyle(el);
    return !(st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0');
  }

  function findSendButtonFrom(el) {
    let node = el;
    for (let depth = 0; node && depth < 6; depth++) {
      const btns = node.querySelectorAll('button, [role="button"], input[type="submit"], a');
      for (let i = 0; i < btns.length; i++) {
        const b = btns[i];
        const label = (b.textContent || b.value || b.getAttribute('aria-label') || '').trim();
        if (SEND_RE.test(label.replace(/\s+/g, ' ')) && isVisible(b)) return b;
      }
      node = node.parentElement;
    }
    return null;
  }

  function ancestorHasNotice(el) {
    let node = el;
    for (let depth = 0; node && depth < 8; depth++) {
      if (NOTICE_RE.test(node.textContent || '')) return true;
      node = node.parentElement;
    }
    return false;
  }

  function scoreCandidate(el) {
    let score = 0;
    const ph = (el.getAttribute && (el.getAttribute('placeholder') || '')) + ' ' + (el.getAttribute && (el.getAttribute('aria-label') || ''));
    if (PLACEHOLDER_RE.test(ph)) score += 100;
    if (/^textarea$/i.test(el.tagName)) score += 15;
    if (findSendButtonFrom(el)) score += 25;
    if (ancestorHasNotice(el)) score += 20;
    return score;
  }

  function findChatInput() {
    const sel = 'textarea, input[type="text"], input:not([type]), [contenteditable="true"]';
    const nodes = Array.prototype.slice.call(document.querySelectorAll(sel));
    let best = null;
    let bestScore = 0;
    nodes.forEach(function (el) {
      if (!isVisible(el)) return;
      if (el.disabled || el.readOnly) return;
      const s = scoreCandidate(el);
      if (s > bestScore) { bestScore = s; best = el; }
    });
    return bestScore >= 20 ? best : null;
  }

  /* ----------------------------- single overlay ------------------------------ */

  // True only in the frame that really owns Perchance's AI-helper field. Every
  // other frame (preview iframes, editors, upload widgets) keeps quiet, so
  // exactly one overlay ever appears per page.
  function ownsField() {
    return !!(state.input && document.contains(state.input)) && !ancestorOwnsField();
  }

  // Nested frames defer to the page: if the top document carries the AI-helper
  // field, or is a different origin we cannot inspect, the frame stays quiet.
  // Only a same-origin frame whose top has no such field may show the overlay.
  function ancestorOwnsField() {
    if (window === window.top) return false;
    try {
      const doc = window.top.document;
      if (!doc) return true;
      const el = doc.getElementById('aiAgentInputEl');
      if (el && el.getClientRects().length) return true;
      const cands = doc.querySelectorAll('textarea, [contenteditable="true"]');
      for (let i = 0; i < cands.length; i++) {
        const ph = cands[i].getAttribute('placeholder') || '';
        if (PLACEHOLDER_RE.test(ph) && cands[i].getClientRects().length) return true;
      }
      return false;
    } catch (e) {
      return true;
    }
  }

  /* ----------------------------- value read/write ---------------------------- */

  function readValue(el) {
    if (!el) return '';
    if (el.isContentEditable) return el.textContent || '';
    return el.value || '';
  }

  function writeValue(el, text) {
    if (!el) return;
    if (el.isContentEditable) {
      el.textContent = text;
      el.dispatchEvent(new InputEvent('input', { bubbles: true }));
      return;
    }
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, text); else el.value = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    try { el.setSelectionRange(text.length, text.length); } catch (e) {}
  }

  /* --------------------------------- analysis -------------------------------- */

  function analyzeText(text) {
    try {
      return NS.maskText(text, state.settings);
    } catch (e) {
      return { text: text, findings: [], total: 0, counts: {}, error: String(e && e.message || e) };
    }
  }

  function analyze() {
    return analyzeText(readValue(state.input));
  }

  /* ---------------------------------- send ----------------------------------- */

  function deliver() {
    const btn = (state.sendButton && document.contains(state.sendButton)) ? state.sendButton : findSendButtonFrom(state.input);
    state.bypass = true;
    try {
      if (btn) {
        btn.click();
      } else if (state.input) {
        state.input.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true
        }));
      }
    } finally {
      setTimeout(function () { state.bypass = false; }, 80);
    }
  }

  function handleSend(res) {
    const mode = state.settings.mode;
    if (!state.settings.enabled) return false;

    if (mode === 'warn_block') {
      NS.overlay.setLive(res);
      NS.overlay.toast(res, { blocked: true });
      NS.overlay.openPanel();
      NS.overlay.setTab('findings');
      return true;
    }

    writeValue(state.input, res.text);
    NS.overlay.setLive({ findings: [], total: 0, counts: {} });
    if (mode === 'warn_replace') NS.overlay.toast(res, { blocked: false });
    else NS.overlay.hideToast();

    NS.bumpStats(res.findings).then(function (st) {
      state.stats = st;
      NS.overlay.setStats(st);
    });

    deliver();
    return true;
  }

  function onKeydown(e) {
    if (e.key !== 'Enter') return;
    if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (state.bypass) return;
    if (!state.settings.enabled) return;
    if (!state.input) return;
    const res = analyze();
    if (!res.total) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    handleSend(res);
  }

  function onClickCapture(e) {
    if (state.bypass) return;
    if (!state.settings.enabled) return;
    if (!state.input) return;
    const target = e.target;
    if (!target || !target.closest) return;
    const btn = target.closest('button, [role="button"], a, input[type="submit"]');
    if (!btn) return;
    const label = (btn.textContent || btn.value || btn.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ');
    if (!SEND_RE.test(label)) return;
    // Only intercept the send button belonging to our field's neighbourhood.
    const nearby = findSendButtonFrom(state.input);
    if (nearby && nearby !== btn && !nearby.contains(btn) && !btn.contains(nearby)) return;
    const res = analyze();
    if (!res.total) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    state.sendButton = btn;
    handleSend(res);
  }

  /* -------------------------------- live indicator ---------------------------- */

  function onInput() {
    if (liveTimer) clearTimeout(liveTimer);
    liveTimer = setTimeout(function () {
      if (!state.settings.liveIndicator) return;
      const res = analyze();
      NS.overlay.setLive(res);
    }, 150);
  }

  /* --------------------------------- attaching -------------------------------- */

  function attach(el) {
    if (!el || state.attachedInput === el) return;
    state.attachedInput = el;
    state.input = el;
    state.sendButton = findSendButtonFrom(el);
    el.addEventListener('keydown', onKeydown, true);
    el.addEventListener('input', onInput, true);
  }

  function ensureInput() {
    const found = findChatInput();
    if (found && found !== state.input) {
      attach(found);
      NS.overlay.setSettings(state.settings);
      NS.overlay.setStats(state.stats);
      NS.overlay.setLive(analyze());
    } else if (!found && state.input && !document.contains(state.input)) {
      state.input = null;
      state.attachedInput = null;
      NS.overlay.hideToast();
    }
    return state.input;
  }

  /* --------------------------------- positioning ------------------------------ */

  let rafPending = false;
  function reposition() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(function () {
      rafPending = false;
      const owned = ownsField();
      if (!owned) {
        NS.overlay.setChromeVisible(false);
        NS.overlay.forceHide();
        return;
      }
      const r = state.input.getBoundingClientRect();
      state.lastRect = { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
      NS.overlay.mount();
      NS.overlay.anchorTo({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
      const show = !!(state.settings.enabled && state.settings.overlayEnabled);
      NS.overlay.setChromeVisible(show);
      if (!show) NS.overlay.forceHide();
    });
  }

  /* ----------------------------------- boot ----------------------------------- */

  function refreshStats() {
    NS.getStats().then(function (st) {
      state.stats = st;
      NS.overlay.setStats(st);
    });
  }

  function boot() {
    NS.getSettings().then(function (s) {
      state.settings = s;
      NS.overlay.setSettings(s);
      NS.overlay.callbacks.onToggleEnabled = function (v) {
        NS.patchSettings({ enabled: v }).then(function (ns) { state.settings = ns; });
      };
      NS.overlay.callbacks.onModeChange = function (m) {
        NS.patchSettings({ mode: m }).then(function (ns) { state.settings = ns; NS.overlay.setSettings(ns); });
      };
      NS.overlay.callbacks.onSaveCustomRules = function (rules) {
        NS.patchSettings({ customRules: rules }).then(function (ns) {
          state.settings = ns;
          NS.overlay.setSettings(ns);
          NS.overlay.setLive(analyze());
        });
      };
      NS.overlay.callbacks.onOpenOptions = function () {
        try { chrome.runtime.openOptionsPage(); } catch (e) {}
      };
      NS.overlay.callbacks.onPanelChange = function (panel) {
        NS.patchSettings({ panel: panel }).then(function (ns) { state.settings = ns; });
      };
      refreshStats();
      ensureInput();
      reposition();
    });

    document.addEventListener('click', onClickCapture, true);
    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);
    setInterval(function () { ensureInput(); reposition(); }, 1500);
    new MutationObserver(function () { ensureInput(); reposition(); })
      .observe(document.documentElement, { childList: true, subtree: true });

    NS.onSettingsChanged(function (s) {
      state.settings = s;
      NS.overlay.setSettings(s);
      NS.overlay.setLive(analyze());
      reposition();
    });
  }

  /* ---------------------------- messages from popup --------------------------- */

  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (!msg || !msg.type) return;
    if (msg.type === 'piim:getState') {
      ensureInput();
      sendResponse({ ok: true, hasInput: ownsField(), live: analyze(), stats: state.stats });
      return true;
    }
    if (msg.type === 'piim:scanNow') {
      ensureInput();
      if (!ownsField()) { sendResponse({ ok: false }); return true; }
      const res = analyze();
      NS.overlay.mount();
      NS.overlay.setLive(res);
      if (res.total) { NS.overlay.openPanel(); NS.overlay.setTab('findings'); }
      sendResponse({ ok: true, live: res });
      return true;
    }
    if (msg.type === 'piim:openFilters') {
      ensureInput();
      if (!ownsField()) { sendResponse({ ok: false }); return true; }
      NS.overlay.mount();
      NS.overlay.openFilters();
      sendResponse({ ok: true });
      return true;
    }
    if (msg.type === 'piim:reposition') {
      ensureInput();
      reposition();
      sendResponse({ ok: true });
      return true;
    }
    return false;
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
