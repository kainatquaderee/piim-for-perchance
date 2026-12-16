/* PIIM masking engine test suite.
   Every fixture is assembled at runtime from fragments, so no real-shaped secret
   is ever written to disk in this repository. Run with: node test/masker.test.js */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

eval(fs.readFileSync(path.join(root, 'src/core/patterns.js'), 'utf8'));
eval(fs.readFileSync(path.join(root, 'src/core/masker.js'), 'utf8'));
const NS = globalThis.PIIMCore;

/* ---- deterministic fake-secret builder (fragment joined, never contiguous on disk) ---- */
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
function alnum(n, seed) {
  let s = '', x = seed || 7;
  for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; s += ALNUM[x % ALNUM.length]; }
  return s;
}
const J = (...p) => p.join('');
const D = (...p) => p.join('-');
const U = (s) => s.toUpperCase();

const K = {
  openai: D('sk', 'proj', alnum(32, 11)),
  openaiClassic: J('sk', '-', alnum(40, 12)),
  anthropic: D('sk', 'ant', 'api03', alnum(30, 13)),
  github: J('gh', 'p', '_', alnum(36, 14)),
  githubPat: J('github', '_pat_', alnum(30, 15)),
  aws: J('AK', 'IA', U(alnum(16, 16))),
  slack: D(J('xox', 'b'), alnum(22, 17)),
  google: J('AI', 'za', alnum(33, 18)),
  stripe: J('sk', '_', 'live', '_', alnum(24, 19)),
  jwt: J('ey', 'J', alnum(20, 20), '.', alnum(20, 21), '.', alnum(20, 22))
};

const settings = {
  categories: Object.assign({}, NS.DEFAULT_CATEGORIES),
  customRules: [{ name: 'handle', pattern: '\\bmy-?handle\\b', flags: 'gi', enabled: true }]
};
const m = (t) => NS.maskText(t, settings);

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; } else { fail++; console.log('  FAIL  ' + name + (extra ? '  -> ' + extra : '')); }
}

console.log('=== key/secret fixtures ===');
Object.keys(K).forEach(function (k) {
  const r = m('the value is ' + K[k] + ' end');
  console.log('  ' + k.padEnd(14) + ' len=' + String(K[k].length).padEnd(3) + ' -> ' + r.total + ' hit  ' + r.text.replace(K[k], '').trim());
  check('detects ' + k, r.total >= 1, r.text);
});

console.log('\n=== other detectors ===');
const other = [
  ['EMAIL', 'jane.doe+ai@example.co.uk', /\[EMAIL_REDACTED\]/],
  ['PHONE', '+1 415 555 0100', /\[PHONE_REDACTED\]/],
  ['PHONE-local', '0412 345 678', /\[PHONE_REDACTED\]/],
  ['IPV4', '10.0.0.7', /\[IP_REDACTED\]/],
  ['IPV6', 'fe80::1ff:fe23:4567:890a', /\[IP_REDACTED\]/],
  ['CARD', '4111 1111 1111 1111', /\[CARD_REDACTED\]/],
  ['IBAN', 'GB82 WEST 1234 5698 7654 32', /\[IBAN_REDACTED\]/],
  ['SSN', '123-45-6789', /\[SSN_REDACTED\]/],
  ['CUSTOM', 'ping my-handle please', /\[CUSTOM_REDACTED\]/],
  ['CREDENTIAL', 'password = hunter2supersecret', /password = \[CREDENTIAL_REDACTED\]/],
  ['CRED-QUOTED', 'api_key = "abc123def456ghi"', /api_key = "\[CREDENTIAL_REDACTED\]"/]
];
other.forEach(function (t) {
  const r = m(t[1]);
  console.log('  ' + t[0].padEnd(12) + ' -> ' + r.text);
  check(t[0], t[2].test(r.text), r.text);
});

console.log('\n=== negatives (must NOT be masked) ===');
[
  ['date', '16-12-2026'],
  ['plain number', 'the count is 42 items'],
  ['version', 'v1.2.3'],
  ['ports', 'ports 8080, 9090 and 1234'],
  ['bad luhn', '4111 1111 1111 1112'],
  ['bad iban', 'ZZ00 0000 0000 0000 00'],
  ['hex blob', 'colour #a1b2c3'],
  ['uuid', '550e8400-e29b-41d4-a716-446655440000']
].forEach(function (t) {
  const r = m(t[1]);
  console.log('  ' + t[0].padEnd(12) + ' -> ' + r.total + ' hit  ' + r.text);
  check('no false positive: ' + t[0] + ' (' + t[1] + ')', r.total === 0, r.text);
});

console.log('\n=== behaviours ===');
const multi = m('hi jane@example.com, call +1 415 555 0100, key ' + K.openai);
check('multi-category', multi.total >= 3, multi.text);
const once = m('jane@example.com and +1 415 555 0100').text;
check('idempotent', once === NS.maskText(once, settings).text, once);
check('empty', m('').total === 0);
check('undefined-safe', NS.maskText(undefined, settings).total === 0);
check('cat disabled', NS.maskText(settings.categories && 'jane@example.com', { categories: { EMAIL: false } }).total === 0);
check('custom rule off', NS.maskText('my-handle', { customRules: [{ pattern: '\\bmy-?handle\\b', flags: 'gi', enabled: false }] }).total === 0);
check('invalid custom regex skipped', NS.maskText('abc', { customRules: [{ pattern: '(', flags: 'g', enabled: true }] }).total === 0);
check('summarise works', /Email address/.test(NS.summarise(m('a@b.com').findings)));

console.log('\n=== result: ' + pass + ' passed, ' + fail + ' failed ===');
process.exit(fail ? 1 : 0);
