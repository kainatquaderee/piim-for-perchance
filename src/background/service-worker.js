/*
 * PIIM for Perchance - background service worker (MV3)
 * Responsibilities are intentionally tiny: seed defaults and open the options
 * page on request. No network, no remote code.
 */
importScripts('/src/core/patterns.js', '/src/core/storage.js');

const NS = globalThis.PIIMCore;

chrome.runtime.onInstalled.addListener(function () {
  NS.getSettings().then(function (s) {
    NS.saveSettings(s);
  });
});

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (msg && msg.type === 'piim:openOptions') {
    chrome.runtime.openOptionsPage();
    sendResponse({ ok: true });
    return true;
  }
  return false;
});
