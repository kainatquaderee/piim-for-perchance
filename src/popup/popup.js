/* PIIM for Perchance - popup logic */
(function () {
  'use strict';
  const NS = globalThis.PIIMCore;
  const $ = function (id) { return document.getElementById(id); };

  function activeTab() {
    return new Promise(function (resolve) {
      try {
        chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
          resolve(tabs && tabs[0] ? tabs[0] : null);
        });
      } catch (e) { resolve(null); }
    });
  }

  function sendToTab(type) {
    return activeTab().then(function (tab) {
      return new Promise(function (resolve) {
        if (!tab || tab.id == null) return resolve(null);
        try {
          chrome.tabs.sendMessage(tab.id, { type: type }, function (resp) {
            if (chrome.runtime.lastError) return resolve(null);
            resolve(resp || null);
          });
        } catch (e) { resolve(null); }
      });
    });
  }

  function renderModes(settings) {
    const host = $('modes');
    host.innerHTML = '';
    NS.MODES.forEach(function (m) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = settings.mode === m.id ? 'active' : '';
      const t = document.createElement('span'); t.className = 't'; t.textContent = m.label;
      const h = document.createElement('span'); h.className = 'h'; h.textContent = m.hint;
      b.appendChild(t); b.appendChild(h);
      b.addEventListener('click', function () {
        NS.patchSettings({ mode: m.id }).then(function (s) {
          renderModes(s);
          renderLive();
        });
      });
      host.appendChild(b);
    });
  }

  function renderCats(settings) {
    const host = $('cats');
    host.innerHTML = '';
    NS.PATTERNS.forEach(function (c) {
      const label = document.createElement('label');
      label.title = c.label + ' -> ' + c.token;
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = settings.categories[c.id] !== false;
      cb.addEventListener('change', function () {
        settings.categories[c.id] = cb.checked;
        NS.patchSettings({ categories: settings.categories }).then(function (s) {
          settings = s;
          renderLive();
        });
      });
      const span = document.createElement('span');
      span.textContent = c.label;
      label.appendChild(cb); label.appendChild(span);
      host.appendChild(label);
    });
  }

  function renderLive() {
    sendToTab('piim:getState').then(function (resp) {
      const el = $('live');
      if (!resp) { el.className = 'live'; el.textContent = 'Open a Perchance page to scan its field.'; return; }
      if (!resp.hasInput) { el.className = 'live'; el.textContent = 'No AI helper field found on this page.'; return; }
      const total = resp.live ? resp.live.total : 0;
      el.className = 'live' + (total ? ' hit' : '');
      el.textContent = total ? (total + ' item' + (total > 1 ? 's' : '') + ' in the field: ' + NS.summarise(resp.live.findings))
        : 'Field looks clean.';
    });
  }

  function renderStats() {
    NS.getStats().then(function (st) {
      $('stat').textContent = (st.total || 0) + ' masked';
    });
  }

  function boot() {
    NS.getSettings().then(function (s) {
      $('enabled').checked = !!s.enabled;
      renderModes(s);
      renderCats(s);
      renderLive();
      renderStats();
    });

    $('enabled').addEventListener('change', function (e) {
      NS.patchSettings({ enabled: e.target.checked }).then(renderLive);
    });
    $('scan').addEventListener('click', function () {
      sendToTab('piim:scanNow').then(function (resp) {
        renderLive();
        renderStats();
      });
    });
    $('filters').addEventListener('click', function () {
      sendToTab('piim:openFilters');
    });
    $('opts').addEventListener('click', function () {
      chrome.runtime.openOptionsPage();
    });
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
