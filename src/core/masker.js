/*
 * PIIM for Perchance - masking engine
 * Classic script; requires src/core/patterns.js to have loaded first.
 */
(function () {
  'use strict';
  const NS = (globalThis.PIIMCore = globalThis.PIIMCore || {});

  function countBy(findings) {
    const counts = {};
    findings.forEach(function (f) {
      counts[f.category] = (counts[f.category] || 0) + 1;
    });
    return counts;
  }

  /*
   * Scan text and return the masked text plus a report of what was found.
   * Overlapping matches are resolved by category priority (higher wins),
   * then by match length, so a card number never gets half-eaten by the
   * phone rule.
   */
  NS.maskText = function (text, settings) {
    const src = typeof text === 'string' ? text : '';
    const cats = NS.activeCategories(settings);
    const raw = [];

    cats.forEach(function (cat) {
      (cat.regexes || []).forEach(function (re) {
        const g = new RegExp(re.source, re.flags.indexOf('g') === -1 ? re.flags + 'g' : re.flags);
        let m;
        while ((m = g.exec(src)) !== null) {
          if (m[0].length === 0) { g.lastIndex++; continue; }
          if (cat.validate && !cat.validate(m[0], m)) continue;
          raw.push({ cat: cat, start: m.index, end: m.index + m[0].length, value: m[0] });
        }
      });
    });

    raw.sort(function (a, b) {
      return (b.cat.priority - a.cat.priority) ||
        ((b.end - b.start) - (a.end - a.start)) ||
        (a.start - b.start);
    });

    const accepted = [];
    raw.forEach(function (f) {
      const clash = accepted.some(function (a) { return f.start < a.end && a.start < f.end; });
      if (!clash) accepted.push(f);
    });

    accepted.sort(function (a, b) { return a.start - b.start; });

    let out = '';
    let last = 0;
    const findings = [];
    accepted.forEach(function (f) {
      out += src.slice(last, f.start);
      out += f.cat.format ? f.cat.format(f) : f.cat.token;
      last = f.end;
      findings.push({
        category: f.cat.id,
        label: f.cat.label,
        token: f.cat.token,
        risk: f.cat.risk,
        start: f.start,
        end: f.end,
        length: f.value.length,
        preview: NS.redactPreview(f.value)
      });
    });
    out += src.slice(last);

    return {
      text: out,
      findings: findings,
      total: findings.length,
      counts: countBy(findings)
    };
  };

  /* Quick "is there anything here?" check without building the output. */
  NS.scan = function (text, settings) {
    return NS.maskText(text, settings);
  };

  /* Human summary like: "2 emails, 1 API key". */
  NS.summarise = function (findings) {
    const counts = countBy(findings);
    const labels = {};
    NS.PATTERNS.forEach(function (c) { labels[c.id] = c.label; });
    return Object.keys(counts).map(function (id) {
      const n = counts[id];
      return n + ' \u00d7 ' + (labels[id] || id);
    }).join(', ');
  };
})();
