# PIIM for Perchance

**Client-side PII masking for Perchance's AI helper chat field.**

Perchance tells you that the AI helper may route your message through external
inference providers it treats as untrusted. We think the right answer to that is
not a bigger warning banner — it is making sure the sensitive data was never in
the message in the first place.

PIIM for Perchance does exactly that. It watches the AI helper text box, and the
moment you press **Enter** or click **Send**, it scrubs personal and secret data
out of your text **inside your browser**, replacing each match with a safe token
(`[EMAIL_REDACTED]`, `[PHONE_REDACTED]`, …). The text that reaches the network is
already clean.

**Manifest V3 · vanilla JS · no build step · no network, no sync, no analytics.**

---

## Why we built it

Perchance generators are fun, and its AI helper is genuinely useful — but a chat
box that is explicitly described as untrusted is a bad place for your email
address, your phone number, or an API key you pasted to debug something.

Most "redaction" tooling lives on the server, which is too late: the data has
already crossed the boundary you were worried about. So we moved it to the only
place where it can actually help — the client, in the same frame as the input,
one event before the send.

We keep that promise narrowly and honestly:

- **We mask structured data**, the things a regular expression can find and a
  validator can confirm. We do not claim to catch free-form personal details
  like "my sister Jane in Berlin", and the [Limits](#limits) section says so.
- **We mask on send**, so normal typing is never touched, rewritten or slowed
  down mid-sentence.
- **We validate, not just match**, because a masking tool that mangles your
  message is worse than no tool at all.

---

## What it does

- **Masks on send.** Enter key and the Send button, on the real Perchance page.
- **Ten detector families** covering emails, phones, IPs, cards, IBANs, SSNs,
  API keys, AWS keys, `password=`/`api_key:` assignments, and your own rules.
- **Checksum and range validation.** Cards pass Luhn, IBANs pass mod-97, SSNs
  and IPs are range-checked — so ordinary numbers survive untouched.
- **Custom filter rules.** Your handles, client names and internal ids, as regex.
- **Three modes.** Warn + replace (default), silently replace, or warn + block.
- **An in-page, monospace filter editor** with a live test box, so you can see a
  rule work before you rely on it.
- **A dockable panel.** Dock it to the chat field so it sits just above the box,
  drag it anywhere, or collapse it to a mini-tab; we remember how you left it.
- **Desktop and mobile Chromium.**

---

## How it works

Masking is a three-stage pipeline that runs locally, in order, in the page:

1. **Detect.** Each message is scanned against the detector catalogue. Every
   candidate must survive its validator (Luhn, mod-97, IPv4/IPv6 ranges, SSN
   ranges, phone plausibility) before it is considered a match.
2. **Resolve.** Matches are ranked by severity — credentials and API keys first,
   phone numbers last — and overlapping ranges are resolved deterministically, so
   an email that looks like it contains an IP is reported once, correctly.
3. **Replace.** Matches become fixed tokens, then the action you chose
   (replace/warn/block) is applied and the field is handed back to Perchance.

Because the catalogue is regex-driven and the reporting layer is separate, the
engine is fully testable without a browser — see [Development](#development).

---

## Install

### Desktop — Chrome, Edge, Thorium, Brave, Chromium

1. Copy this repository somewhere permanent.
2. Open the extensions page: `chrome://extensions` (Chrome / Thorium),
   `edge://extensions` (Edge), `brave://extensions` (Brave).
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and select the folder containing `manifest.json`.
5. Pin the extension, then open or reload any `perchance.org` page.

### Android — Kiwi, Lemur, Mises, Cromite

Official Chrome for Android does not support extensions, so use a Chromium fork
that does.

1. Copy the folder to the device, or zip it (the repo root is the extension
   root — `manifest.json` must sit at the top level of the archive).
2. Open the browser's extensions page (for example `kiwi://extensions`).
3. Choose **Install from .zip** and select the archive, or enable developer mode
   and use **Load unpacked** to pick the extracted folder.
4. Open a `perchance.org` page. Zip support varies between forks; if the archive
   is rejected, extract it and load the folder instead.

Content scripts attach on page load, so reload any `perchance.org` tab that was
already open when you installed.

---

## Using it

A small **shield pill** sits next to the AI helper text box. Its number is how
many items we currently detect in the field, live as you type.

- **Findings tab** — what we found, grouped by type, newest first, with the token
  that will replace it.
- **Filters tab** — the in-page rule editor with a live preview.
- **All settings** — the full options page, plus a running masked-items counter.

### The panel: dock, move, hide

Only one overlay ever appears per page. On a page with nested frames, the frame
that actually owns the AI-helper field is the one that shows it; every other
frame stays silent.

- **Dock / undock** — the pin in the header docks the panel to the chat field:
  right-aligned inside the field's width and stacked just above it, so it never
  covers the box you are reading. It is kept inside the viewport and cannot be
  pushed off-screen. Press the pin again to undock and float freely.
- **Move** — drag the panel by its header. Dragging unpins it: drop it anywhere
  to leave it there, or press the pin to dock it back onto the field.
- **Hide / show** — the **×** collapses the panel into a small shield mini-tab
  showing the current match count, landing exactly where the pill sits. Click the
  mini-tab to bring the full panel back. Dock state, position and hidden state
  are remembered per browser.

### Modes

| Mode | What happens when you send |
| --- | --- |
| **Warn + replace** *(default)* | We mask the text, send it, and show a toast listing exactly what was replaced. |
| **Silently replace** | We mask and send, with no notice. |
| **Warn + block** | Nothing is sent. The panel opens showing what we found, so you can decide for yourself. |

---

## Detectors

| Token | Detects | Notes |
| --- | --- | --- |
| `[EMAIL_REDACTED]` | Email addresses | |
| `[PHONE_REDACTED]` | Phone numbers | Requires separators or a leading `+`; skips dates, versions and dotted quads. |
| `[IP_REDACTED]` | IPv4 and IPv6 | Range- and format-validated. |
| `[CARD_REDACTED]` | Credit / debit card numbers | Must pass the Luhn checksum. |
| `[IBAN_REDACTED]` | IBAN bank accounts | Must pass the mod-97 checksum. |
| `[SSN_REDACTED]` | US Social Security numbers | Impossible ranges are rejected. |
| `[API_KEY_REDACTED]` | API keys and tokens | OpenAI / Anthropic, GitHub, Slack, Google, Stripe, JWTs, `Bearer` headers. |
| `[AWS_KEY_REDACTED]` | AWS access key ids | `AKIA` / `ASIA` and friends. |
| `[CREDENTIAL_REDACTED]` | `password = …`, `api_key: …` | We mask only the **value**; the key name stays readable. |
| `[CUSTOM_REDACTED]` | Your own rules | See below. |

Every family can be toggled independently in the popup or the options page. We
keep the least aggressive default for phone numbers on purpose: a bare digit run
with no separators is left alone rather than mangled.

---

## Custom filter rules

In the in-page **Filters** tab, one rule per line:

```
name | pattern | flags
```

- `name` — a label for the rule.
- `pattern` — a JavaScript regular-expression source.
- `flags` — optional; `g` is added for you.

```
my-handle   | \bmy-?handle\b   | gi
client-acme | Acme\s+Widgets   | i
```

Invalid expressions are reported inline and skipped rather than silently
breaking the scan. The options page manages the same rules as a table
(add / remove / enable / disable) and can **import / export** all settings as
JSON.

---

## Privacy

Privacy is the product here, so we hold ourselves to the same standard we are
asking Perchance to meet.

- **No network.** The extension ships no request code paths, no remote scripts,
  no sync, no telemetry, no analytics, no update pings.
- **One permission.** We request `storage` and nothing else. The only pages we
  ever touch are `perchance.org` and its subdomains, by content-script match.
- **Local state only.** Settings, custom rules and counters live in
  `chrome.storage.local` on your machine.
- **Nothing is transmitted.** Not your messages, not the matches, not the
  statistics, not the fact that you installed us.

You can verify all of this by reading the source — it is small, unminified and
has no build step, so what is in this repository is exactly what runs.

---

## Verification

We do not ship a masking engine on the strength of a regex looking plausible, so
we test it the way it fails in real life.

- **Engine tests.** `node test/masker.test.js` exercises the catalogue and the
  masking engine directly — 37 assertions covering every detector, validator
  rejections, overlap and severity resolution, idempotency, custom-rule compile
  errors, and `undefined`/empty input.
- **Live end-to-end.** We loaded the unpacked extension into a real, headed
  Chromium and drove the actual Perchance AI-helper field with real PII, then
  inspected the outgoing requests. Raw values never left the browser; the
  request body carried the masked tokens; the field was emptied as usual; and
  the page stayed exception-free.
- **Both send paths.** The trusted **Enter** key and a trusted click on the Send
  button are verified separately, because a masker that only covers one of them
  is a masker you cannot rely on.
- **Both surfaces.** We verify the desktop page and the nested generator
  iframes, and confirm that exactly one overlay appears per page — the frame that
  owns the helper field is the only one that shows chrome.

Run the suite yourself with the command above; it needs nothing but Node.

---

## Development

There is no build step. Edit a file, reload the extension, reload the page.

```
manifest.json                    MV3 manifest
src/core/patterns.js             detector catalogue + validators
src/core/masker.js               masking engine (overlap resolution, reporting)
src/core/storage.js              settings + stats persistence
src/content/content.js           finds the chat field, masks on send
src/content/overlay.js           shadow-DOM pill / panel / toasts
src/content/overlay.css          overlay host styles
src/popup/*                      toolbar popup
src/options/*                    full settings page
src/background/service-worker.js service worker
icons/                           icon set (generated from icons/icon.svg)
test/masker.test.js              engine test suite
```

The core attaches to `globalThis.PIIMCore`, and the scripts are classic (non-module)
by design, so the same code loads unchanged in content scripts, the popup, the
options page and Node.

To iterate on the UI, load the folder unpacked as above. To run the engine suite:

```sh
node test/masker.test.js
```

---

## Limits

We would rather state these plainly than have you discover them.

- We detect **structured** PII. Free-form personal detail — names, addresses,
  relationships — is out of scope; there is no NER model here, by choice.
- Phone detection is conservative. A number written with no separators and no
  `+` is left alone so we never mangle ordinary numbers.
- Detection runs on the text you send. Text already sitting elsewhere on the
  page is not in scope.
- Mobile coverage depends on a Chromium fork that supports extensions; official
  Chrome for Android does not.

---

## License

Released under the MIT License — see [LICENSE](LICENSE).

## Contributing

Issues and pull requests are welcome. If you are reporting a missed detection,
include the shape of the value (not the real one) and what you expected, and we
will add a case to the test suite alongside the fix.
