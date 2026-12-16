/*
 * PIIM for Perchance - PII pattern catalog
 * Classic script (no modules) so it loads in content scripts, popup and options.
 * Attaches to globalThis.PIIMCore.
 *
 * Token vocabulary follows the PIIM convention: [<STEM>_REDACTED]
 * (EMAIL -> [EMAIL_REDACTED], CUSTOM -> [CUSTOM_REDACTED], ...)
 */
(function () {
  'use strict';
  const NS = (globalThis.PIIMCore = globalThis.PIIMCore || {});

  /* ----------------------------- validators ------------------------------ */

  function digitsOf(s) {
    return String(s).replace(/\D/g, '');
  }

  function luhn(s) {
    const d = digitsOf(s);
    if (d.length < 12 || d.length > 19) return false;
    if (/^0+$/.test(d)) return false;
    let sum = 0;
    let alt = false;
    for (let i = d.length - 1; i >= 0; i--) {
      let n = d.charCodeAt(i) - 48;
      if (alt) {
        n *= 2;
        if (n > 9) n -= 9;
      }
      sum += n;
      alt = !alt;
    }
    return sum % 10 === 0;
  }

  function ipv4Valid(s) {
    const parts = s.split('.');
    if (parts.length !== 4) return false;
    return parts.every(function (o) {
      if (!/^\d{1,3}$/.test(o)) return false;
      if (o.length > 1 && o[0] === '0') return false;
      return Number(o) <= 255;
    });
  }

  function ipv6Valid(s) {
    if (!s.includes(':')) return false;
    // Reject lone "::" artefacts and things without a hex-ish body
    if (!/[0-9a-fA-F]/.test(s)) return false;
    const doubleColon = (s.match(/::/g) || []).length;
    if (doubleColon > 1) return false;
    const groups = s.split(':').filter(function (g) { return g.length > 0; });
    if (doubleColon === 0 && groups.length !== 8) return false;
    if (doubleColon === 1 && groups.length > 7) return false;
    return groups.every(function (g) { return /^[0-9a-fA-F]{1,4}$/.test(g); });
  }

  function ssnValid(s) {
    const m = /^(\d{3})-(\d{2})-(\d{4})$/.exec(s);
    if (!m) return false;
    const area = m[1];
    const group = m[2];
    const serial = m[3];
    if (area === '000' || area === '666' || area[0] === '9') return false;
    if (group === '00') return false;
    if (serial === '0000') return false;
    return true;
  }

  const IBAN_LENGTHS = {
    DE: 22, FR: 27, GB: 22, NL: 18, BE: 16, ES: 24, IT: 27, IE: 22, AT: 20,
    CH: 21, PL: 28, SE: 24, PT: 25, LU: 20, DK: 18, FI: 18, NO: 15, GR: 27,
    CZ: 24, HU: 28, RO: 24, BG: 22, HR: 21, SK: 24, SI: 19, LT: 20, LV: 21,
    EE: 20, MT: 31, CY: 28, IS: 26, LI: 21, TR: 26
  };

  function ibanValid(raw) {
    const s = String(raw).replace(/\s+/g, '').toUpperCase();
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
    const cc = s.slice(0, 2);
    if (IBAN_LENGTHS[cc] && IBAN_LENGTHS[cc] !== s.length) return false;
    const rearranged = s.slice(4) + s.slice(0, 4);
    let digits = '';
    for (let i = 0; i < rearranged.length; i++) {
      const ch = rearranged[i];
      if (ch >= 'A' && ch <= 'Z') digits += String(ch.charCodeAt(0) - 55);
      else digits += ch;
    }
    let rem = 0;
    for (let i = 0; i < digits.length; i++) {
      rem = (rem * 10 + (digits.charCodeAt(i) - 48)) % 97;
    }
    return rem === 1;
  }

  function phoneValid(s) {
    const digits = digitsOf(s);
    if (digits.length < 8 || digits.length > 15) return false;
    const t = s.trim();
    const hasPlus = t.startsWith('+');
    const hasSep = /[\s().-]/.test(t);
    if (!hasPlus && !hasSep) return false;
    // Without a country code, keep it to plausible national lengths. Numbers
    // written with a 00 international prefix may be a little longer.
    if (!hasPlus) {
      const maxNational = digits.startsWith('00') ? 15 : 12;
      if (digits.length > maxNational) return false;
    }
    if (/^0+$/.test(digits)) return false;                    // all-zero filler
    // plain date / version shapes
    if (/^\d{1,4}([./-])\d{1,2}\1\d{1,4}$/.test(t)) return false;
    // dotted quad (an IP) should not be read as a phone
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(t)) return false;
    return true;
  }

  const H = '[0-9a-fA-F]{1,4}';
  // Canonical IPv6 alternation, bounded so it never bites into surrounding hex
  // or scope operators such as std::vector / Foo::bar.
  const IPV6_RE = new RegExp(
    '(?<![0-9A-Za-z])(?:' +
    '(?:' + H + ':){7}' + H + '|' +
    '(?:' + H + ':){1,7}:|' +
    '(?:' + H + ':){1,6}:' + H + '|' +
    '(?:' + H + ':){1,5}(?::' + H + '){1,2}|' +
    '(?:' + H + ':){1,4}(?::' + H + '){1,3}|' +
    '(?:' + H + ':){1,3}(?::' + H + '){1,4}|' +
    '(?:' + H + ':){1,2}(?::' + H + '){1,5}|' +
    H + ':(?::' + H + '){1,6}|' +
    ':(?:(?::' + H + '){1,7}|:)' +
    ')(?![0-9A-Za-z:])'
  );

  /* ------------------------------ helpers -------------------------------- */

  // Only the value of a `key = value` credential is masked, key name is kept.
  function credentialFormat(f) {
    const raw = f.value;
    const m = /^([A-Za-z0-9_\- ]{2,40})(\s*[:=]\s*)([\s\S]+)$/.exec(raw);
    if (!m) return f.cat.token;
    let val = m[3].trim();
    let quote = '';
    if ((val[0] === '"' && val[val.length - 1] === '"') || (val[0] === "'" && val[val.length - 1] === "'")) {
      quote = val[0];
    }
    return m[1] + m[2] + quote + f.cat.token + quote;
  }

  /* ---------------------------- the catalog ------------------------------ */

  NS.PATTERNS = [
    {
      id: 'API_KEY',
      label: 'API key / token',
      token: '[API_KEY_REDACTED]',
      risk: 'high',
      priority: 96,
      default: true,
      regexes: [
        /\bsk-ant-[A-Za-z0-9_\-]{20,}/,                      // Anthropic
        /\bsk-(?:proj|svcacct|admin)-[A-Za-z0-9_\-]{20,}/,   // OpenAI project-scoped
        /\bsk-[A-Za-z0-9]{20,}/,                            // OpenAI-style
        /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/,       // GitHub
        /\bgithub_pat_[A-Za-z0-9_]{20,}/,                   // GitHub fine-grained
        /\bxox[baprs]-[A-Za-z0-9-]{10,}/,                   // Slack
        /\bAIza[0-9A-Za-z_\-]{30,}/,                        // Google API
        /\bya29\.[0-9A-Za-z_\-]{10,}/,                      // Google OAuth
        /\beyJ[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}/, // JWT
        /\bBearer\s+[A-Za-z0-9._\-]{15,}/i,                // Bearer header
        /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{10,}/     // Stripe
      ]
    },
    {
      id: 'AWS_KEY',
      label: 'AWS access key id',
      token: '[AWS_KEY_REDACTED]',
      risk: 'high',
      priority: 95,
      default: true,
      regexes: [/\b(?:AKIA|ASIA|AGPA|AIDA|AROA)[0-9A-Z]{16}\b/]
    },
    {
      id: 'CREDENTIAL',
      label: 'Password / secret assignment',
      token: '[CREDENTIAL_REDACTED]',
      risk: 'high',
      priority: 94,
      default: true,
      format: credentialFormat,
      regexes: [
        /\b(?:password|passwd|pwd|passphrase|api[_-]?key|apikey|secret|client[_-]?secret|access[_-]?token|auth[_-]?token|refresh[_-]?token|private[_-]?key|aws[_-]?secret[_-]?access[_-]?key|bearer[_-]?token)\b\s*[:=]\s*(?:"[^"\n]{4,200}"|'[^'\n]{4,200}'|[^\s,;]{6,200})/i
      ]
    },
    {
      id: 'EMAIL',
      label: 'Email address',
      token: '[EMAIL_REDACTED]',
      risk: 'medium',
      priority: 90,
      default: true,
      regexes: [/\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9](?:[A-Za-z0-9\-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9\-]{0,61}[A-Za-z0-9])?)+\b/]
    },
    {
      id: 'IBAN',
      label: 'IBAN bank account',
      token: '[IBAN_REDACTED]',
      risk: 'high',
      priority: 85,
      default: true,
      validate: function (s) { return ibanValid(s); },
      regexes: [/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){11,30}\b/]
    },
    {
      id: 'CARD',
      label: 'Credit / debit card',
      token: '[CARD_REDACTED]',
      risk: 'high',
      priority: 80,
      default: true,
      validate: function (s) { return luhn(s); },
      regexes: [/\b\d[0-9 -]{10,25}\d\b/]
    },
    {
      id: 'SSN',
      label: 'US SSN',
      token: '[SSN_REDACTED]',
      risk: 'high',
      priority: 78,
      default: true,
      validate: function (s) { return ssnValid(s); },
      regexes: [/\b\d{3}-\d{2}-\d{4}\b/]
    },
    {
      id: 'IP',
      label: 'IP address',
      token: '[IP_REDACTED]',
      risk: 'low',
      priority: 70,
      default: true,
      validate: function (s) { return s.includes(':') ? ipv6Valid(s) : ipv4Valid(s); },
      regexes: [
        /\b(?:\d{1,3}\.){3}\d{1,3}\b/,
        IPV6_RE
      ]
    },
    {
      id: 'PHONE',
      label: 'Phone number',
      token: '[PHONE_REDACTED]',
      risk: 'medium',
      priority: 40,
      default: true,
      validate: function (s) { return phoneValid(s); },
      regexes: [/(?<![\w.+\-])\+?\d[\d\s().\-]{5,}\d(?![\w])/]
    },
    {
      id: 'CUSTOM',
      label: 'Custom rule',
      token: '[CUSTOM_REDACTED]',
      risk: 'medium',
      priority: 60,
      default: true,
      custom: true,
      regexes: [] // filled from settings at runtime
    }
  ];

  NS.DEFAULT_CATEGORIES = {};
  NS.PATTERNS.forEach(function (c) {
    NS.DEFAULT_CATEGORIES[c.id] = c.default !== false;
  });

  NS.TOKEN_HELP = 'Tokens follow the PIIM convention, e.g. [EMAIL_REDACTED].';

  /* --------------------------- custom rules ------------------------------ */
  // A custom rule is { name, pattern, flags, enabled }. Invalid regexes are
  // skipped (and reported by the UI) rather than thrown.
  NS.compileCustomRules = function (rules) {
    const out = [];
    const errors = [];
    (rules || []).forEach(function (r, i) {
      if (!r || r.enabled === false || !r.pattern) return;
      try {
        out.push(new RegExp(r.pattern, r.flags || 'g'));
      } catch (e) {
        errors.push({ index: i, name: r.name || '', message: String(e && e.message || e) });
      }
    });
    return { regexes: out, errors: errors };
  };

  NS.activeCategories = function (settings) {
    const s = settings || {};
    const enabled = s.categories || {};
    const cats = [];
    NS.PATTERNS.forEach(function (c) {
      if (c.custom) return;
      const on = Object.prototype.hasOwnProperty.call(enabled, c.id) ? enabled[c.id] : (c.default !== false);
      if (on) cats.push(c);
    });
    const compiled = NS.compileCustomRules(s.customRules);
    const customDef = NS.PATTERNS.find(function (c) { return c.custom; });
    if (compiled.regexes.length && (enabled.CUSTOM !== false)) {
      cats.push(Object.assign({}, customDef, { regexes: compiled.regexes }));
    }
    return cats;
  };

  NS.redactPreview = function (value) {
    if (!value) return '';
    if (value.length <= 3) return '\u2022'.repeat(value.length);
    return value[0] + '\u2022'.repeat(Math.min(8, Math.max(1, value.length - 2))) + value[value.length - 1];
  };
})();
