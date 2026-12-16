/*
 * PIIM for Perchance - settings + stats persistence
 * Everything lives in chrome.storage.local; the extension never talks to a network.
 */
(function () {
  'use strict';
  const NS = (globalThis.PIIMCore = globalThis.PIIMCore || {});

  NS.MODES = [
    { id: 'warn_replace', label: 'Warn + replace', hint: 'Show what was found and send the masked text (default).' },
    { id: 'replace', label: 'Silently replace', hint: 'Mask and send without a notice.' },
    { id: 'warn_block', label: 'Warn + block', hint: 'Never send; show what was found so you can edit it yourself.' }
  ];

  NS.DEFAULT_PANEL = {
    docked: false,
    corner: 'tr',
    left: null,
    top: null,
    collapsed: false
  };

  NS.DEFAULTS = {
    enabled: true,
    mode: 'warn_replace',
    overlayEnabled: true,
    liveIndicator: true,
    showRawPreviews: false,
    panel: Object.assign({}, NS.DEFAULT_PANEL),
    categories: Object.assign({}, NS.DEFAULT_CATEGORIES),
    customRules: []
  };

  NS.DEFAULT_STATS = function () {
    return { total: 0, byCategory: {}, lastAt: 0 };
  };

  function mergeSettings(stored) {
    const s = Object.assign({}, NS.DEFAULTS, stored || {});
    s.panel = Object.assign({}, NS.DEFAULT_PANEL, (stored && stored.panel) || {});
    s.categories = Object.assign({}, NS.DEFAULT_CATEGORIES, (stored && stored.categories) || {});
    s.customRules = Array.isArray(s.customRules) ? s.customRules : [];
    return s;
  }

  NS.getSettings = function () {
    return new Promise(function (resolve) {
      chrome.storage.local.get({ settings: NS.DEFAULTS }, function (o) {
        resolve(mergeSettings(o.settings));
      });
    });
  };

  NS.saveSettings = function (settings) {
    return new Promise(function (resolve) {
      chrome.storage.local.set({ settings: mergeSettings(settings) }, function () {
        resolve(mergeSettings(settings));
      });
    });
  };

  NS.patchSettings = function (patch) {
    return NS.getSettings().then(function (s) {
      return NS.saveSettings(Object.assign({}, s, patch));
    });
  };

  NS.onSettingsChanged = function (cb) {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area === 'local' && changes.settings) {
        cb(mergeSettings(changes.settings.newValue));
      }
    });
  };

  NS.getStats = function () {
    return new Promise(function (resolve) {
      chrome.storage.local.get({ stats: NS.DEFAULT_STATS() }, function (o) {
        resolve(Object.assign(NS.DEFAULT_STATS(), o.stats || {}));
      });
    });
  };

  NS.saveStats = function (stats) {
    return new Promise(function (resolve) {
      chrome.storage.local.set({ stats: stats }, function () { resolve(stats); });
    });
  };

  NS.bumpStats = function (findings) {
    if (!findings || !findings.length) return Promise.resolve();
    return NS.getStats().then(function (st) {
      st.total = (st.total || 0) + findings.length;
      st.byCategory = st.byCategory || {};
      findings.forEach(function (f) {
        st.byCategory[f.category] = (st.byCategory[f.category] || 0) + 1;
      });
      st.lastAt = Date.now();
      return NS.saveStats(st);
    });
  };

  NS.resetStats = function () {
    return NS.saveStats(NS.DEFAULT_STATS());
  };
})();
