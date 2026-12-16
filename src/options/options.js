/* PIIM for Perchance - options page logic */
(function () {
  'use strict';
  const NS = globalThis.PIIMCore;
  const $ = function (id) { return document.getElementById(id); };
  let settings = null;

  function note(msg) { $('note').textContent = msg || ''; }

  function renderModes() {
    const host = $('modes');
    host.innerHTML = '';
    NS.MODES.forEach(function (m) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = settings.mode === m.id ? 'active' : '';
      const t = document.createElement('span'); t.className = 't'; t.textContent = m.label;
      const h = document.createElement('span'); h.className = 'h'; h.textContent = m.hint;
      b.appendChild(t); b.appendChild(h);
      b.addEventListener('click', function () { settings.mode = m.id; renderModes(); save(true); });
      host.appendChild(b);
    });
  }

  function renderCats() {
    const host = $('cats');
    host.innerHTML = '';
    NS.PATTERNS.forEach(function (c) {
      const label = document.createElement('label');
      label.className = 'citem';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = settings.categories[c.id] !== false;
      cb.addEventListener('change', function () {
        settings.categories[c.id] = cb.checked;
        save(true);
      });
      const dot = document.createElement('span');
      dot.className = 'dot ' + (c.risk || 'low');
      const meta = document.createElement('span');
      meta.className = 'meta';
      const name = document.createElement('span'); name.textContent = c.label;
      const tok = document.createElement('span'); tok.className = 'tok'; tok.textContent = c.token;
      meta.appendChild(name); meta.appendChild(tok);
      label.appendChild(cb); label.appendChild(dot); label.appendChild(meta);
      host.appendChild(label);
    });
  }

  function renderRules() {
    const host = $('rules');
    host.innerHTML = '';
    if (!settings.customRules.length) {
      const empty = document.createElement('p');
      empty.className = 'hint';
      empty.textContent = 'No custom rules yet.';
      host.appendChild(empty);
    }
    settings.customRules.forEach(function (rule, i) {
      const row = document.createElement('div');
      row.className = 'rule';

      const name = document.createElement('input');
      name.type = 'text'; name.className = 'f'; name.placeholder = 'name';
      name.value = rule.name || '';
      name.addEventListener('input', function () { rule.name = name.value; });

      const pat = document.createElement('input');
      pat.type = 'text'; pat.className = 'f mono grow'; pat.placeholder = '\\bmy-?handle\\b';
      pat.value = rule.pattern || '';
      pat.addEventListener('input', function () { rule.pattern = pat.value; save(true); });

      const flags = document.createElement('input');
      flags.type = 'text'; flags.className = 'f mono'; flags.placeholder = 'gi';
      flags.value = rule.flags || 'g';
      flags.addEventListener('input', function () { rule.flags = flags.value; save(true); });

      const on = document.createElement('label');
      on.className = 'on';
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = rule.enabled !== false;
      cb.addEventListener('change', function () { rule.enabled = cb.checked; save(true); });
      const onText = document.createElement('span'); onText.textContent = 'on';
      on.appendChild(cb); on.appendChild(onText);

      const del = document.createElement('button');
      del.type = 'button'; del.className = 'icon'; del.title = 'Remove rule'; del.textContent = '\u2715';
      del.addEventListener('click', function () {
        settings.customRules.splice(i, 1);
        renderRules(); save(true);
      });

      row.appendChild(name); row.appendChild(pat); row.appendChild(flags); row.appendChild(on); row.appendChild(del);
      host.appendChild(row);
    });
  }

  function renderErrors() {
    const compiled = NS.compileCustomRules(settings.customRules);
    $('errors').textContent = compiled.errors.map(function (e) {
      return '\u26a0 ' + (e.name || ('rule #' + (e.index + 1))) + ': ' + e.message;
    }).join('\n');
  }

  function runTest() {
    const text = $('testIn').value;
    if (!text) { $('testOut').textContent = '-'; return; }
    try {
      const res = NS.maskText(text, settings);
      $('testOut').textContent = res.total
        ? res.text + '\n\n' + res.total + ' masked (' + NS.summarise(res.findings) + ')'
        : '(no matches)';
    } catch (e) {
      $('testOut').textContent = 'error: ' + e.message;
    }
  }

  function renderStats() {
    NS.getStats().then(function (st) {
      $('stat').textContent = (st.total || 0) + ' items masked since install';
    });
  }

  function save(silent) {
    return NS.saveSettings(settings).then(function (s) {
      settings = s;
      renderErrors();
      runTest();
      if (!silent) note('Settings saved.');
    });
  }

  function bind() {
    $('enabled').addEventListener('change', function (e) {
      settings.enabled = e.target.checked; save(true);
    });
    $('liveIndicator').addEventListener('change', function (e) {
      settings.liveIndicator = e.target.checked; save(true);
    });
    $('overlayEnabled').addEventListener('change', function (e) {
      settings.overlayEnabled = e.target.checked; save(true);
    });
    $('addRule').addEventListener('click', function () {
      settings.customRules.push({ name: '', pattern: '', flags: 'gi', enabled: true });
      renderRules();
      note('New rule added - give it a pattern, then Save.');
    });
    $('save').addEventListener('click', function () { save(false); });
    $('testIn').addEventListener('input', runTest);
    $('resetStats').addEventListener('click', function () {
      NS.resetStats().then(function () { renderStats(); note('Counters reset.'); });
    });
    $('export').addEventListener('click', function () {
      const blob = new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'piim-perchance-settings.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
      note('Settings exported.');
    });
    $('import').addEventListener('click', function () { $('file').click(); });
    $('file').addEventListener('change', function (e) {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = function () {
        try {
          const parsed = JSON.parse(String(reader.result));
          settings = Object.assign({}, NS.DEFAULTS, parsed);
          save(true).then(function () {
            hydrate();
            note('Settings imported.');
          });
        } catch (err) {
          note('Import failed: ' + err.message);
        }
      };
      reader.readAsText(f);
      e.target.value = '';
    });
    $('reset').addEventListener('click', function () {
      settings = JSON.parse(JSON.stringify(NS.DEFAULTS));
      settings.categories = Object.assign({}, NS.DEFAULT_CATEGORIES);
      save(true).then(function () { hydrate(); note('Reset to defaults.'); });
    });
  }

  function hydrate() {
    $('enabled').checked = !!settings.enabled;
    $('liveIndicator').checked = !!settings.liveIndicator;
    $('overlayEnabled').checked = !!settings.overlayEnabled;
    renderModes();
    renderCats();
    renderRules();
    renderErrors();
    runTest();
  }

  function boot() {
    NS.getSettings().then(function (s) {
      settings = s;
      if (settings.customRules.length === 0) {
        settings.customRules = [{ name: 'example-handle', pattern: '\\bexample-?handle\\b', flags: 'gi', enabled: false }];
      }
      hydrate();
      renderStats();
      bind();
      note('Rules are stored on this device only.');
    });
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
