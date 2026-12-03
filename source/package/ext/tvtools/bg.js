// TV Tools background worker: hardware-video flag from the launcher, the user agent rule, tab unloading, the tab
// limit and the screen saver setting.
"use strict";
importScripts("settings.js");

// run.sh writes hw.json next to this file: {"hardware": true} when the TV's hardware decoder is in use, plus
// "h264": true when it decodes only H.264 (webOS 4, NDL API 1), and "lowmem" / "freeMB": whether the TV had less than
// 200 MB free when the browser started (Lite mode "Auto" is then on) and how much.
fetch(chrome.runtime.getURL("hw.json"))
  .then(function (r) { return r.json(); })
  .then(function (j) {
    return chrome.storage.local.set({ hardware: j.hardware !== false, hwH264: j.h264 === true, lowMem: j.lowmem === true,
                                      freeMB: typeof j.freeMB === "number" ? j.freeMB : null });
  })
  .catch(function () { return chrome.storage.local.set({ hardware: true, hwH264: false, lowMem: false, freeMB: null }); });

// USER AGENT for network requests (page.js covers navigator.userAgent). One dynamic rule: the TV or custom user
// agent on every request, except to and from the sites set to "desktop version". Client hints that would still say
// "Chromium on Linux" are removed so sites see one consistent browser.
var UA_RULE = 1, GOOGLE_RULE = 2;
var ALL_TYPES = ["main_frame", "sub_frame", "stylesheet", "script", "image", "font", "object", "xmlhttprequest",
  "ping", "csp_report", "media", "websocket", "webtransport", "webbundle", "other"];

function applyUserAgent(s) {
  var ua = tvUserAgent(s);
  var rules = [];
  if (ua) {
    // Cloudflare's challenge frames keep Chromium's own user agent, the one they see in navigator (page.js does not
    // run there): a header that differs from navigator fails the challenge.
    var condition = { resourceTypes: ALL_TYPES, excludedRequestDomains: ["challenges.cloudflare.com"] };
    if (s.desktopSites && s.desktopSites.length) {
      condition.excludedRequestDomains = condition.excludedRequestDomains.concat(s.desktopSites);
      condition.excludedInitiatorDomains = s.desktopSites.slice();
    }
    rules.push({
      id: UA_RULE, priority: 1, condition: condition,
      action: {
        type: "modifyHeaders",
        requestHeaders: [
          { header: "user-agent", operation: "set", value: ua },
          { header: "sec-ch-ua", operation: "remove" },
          { header: "sec-ch-ua-mobile", operation: "remove" },
          { header: "sec-ch-ua-platform", operation: "remove" },
          { header: "sec-ch-ua-full-version-list", operation: "remove" },
          { header: "sec-ch-ua-platform-version", operation: "remove" }
        ]
      }
    });
  }
  // Google search (2026-11-05): with the TV user agent Google drops udm=14, so its "Web" filter (and
  // tenbluelinks.org) didn't work. A higher-priority allow rule keeps the UA rule off Google's own hosts.
  if (ua && s.googleDesktop !== false) {
    rules.push({
      id: GOOGLE_RULE, priority: 2, action: { type: "allow" },
      condition: { regexFilter: "^https?://([^./]+\\.)*google\\.[a-z]{2,3}(\\.[a-z]{2})?(:[0-9]+)?/", resourceTypes: ALL_TYPES }
    });
  }
  return chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [UA_RULE, GOOGLE_RULE], addRules: rules })
    .catch(function (e) { console.warn("TV Tools: user agent rule", e); });
}

// TAB LIMIT: above the limit, close the tabs you used least recently. Never the visible tab, the new tab, a tab
// playing sound or a pinned tab.
function enforceTabLimit(s, newTabId) {
  var limit = Number(s.tabLimit) || 0;
  if (limit <= 0) return;
  chrome.tabs.query({}).then(function (tabs) {
    var extra = tabs.length - limit;
    if (extra <= 0) return;
    var victims = tabs.filter(function (t) {
      return !t.active && !t.pinned && !t.audible && t.id !== newTabId;
    }).sort(function (a, b) { return (a.lastAccessed || 0) - (b.lastAccessed || 0); }).slice(0, extra);
    if (victims.length) chrome.tabs.remove(victims.map(function (t) { return t.id; })).catch(function () {});
  });
}

// CLOUDFLARE CHALLENGE (bridge.js): a site that got the TV or custom user agent switches to the Desktop version and
// the tab reloads, once. Cloudflare's clearance only works with the user agent the challenge ran with.
chrome.runtime.onMessage.addListener(function (msg, sender) {
  if (!msg || msg.cfChallenge !== true || !sender.tab || sender.frameId !== 0 || !sender.url) return;
  var host;
  try { host = new URL(sender.url).hostname; } catch (e) { return; }
  tvLoad().then(function (r) {
    var s = r.settings;
    if (!host || !tvEffective(s, r.hardware, host, r.hwH264).ua) return;   // already Chromium's own user agent
    s.desktopSites = (s.desktopSites || []).concat([host]);
    return applyUserAgent(s)
      .then(function () { return tvSave(s); })
      .then(function () { return chrome.tabs.reload(sender.tab.id); });
  }).catch(function (e) { console.warn("TV Tools: Cloudflare challenge", e); });
});

// SCREEN SAVER (2.6.0, issue #45): "Off" keeps the TV's screen saver away while the browser is in front. The launcher's
// screen saver guard reads keepscreen.json ({"keepScreenOn": true|false}; run.sh links it into this folder and sets it
// from the saved setting when the browser starts). While the browser runs, TV Tools changes it through the launcher,
// which Chrome starts as this extension's native messaging host. Checked when the worker starts, when the setting
// changes and with every unload check (30 s); after a failed message, again after 5 minutes.
// Only while the browser is in front: on webOS 4 and 5 the browser keeps running behind another app (Live TV, ...),
// and "Off" must not keep the screen saver away from that app. Its window then has no focus (Beanjar 4.4.3 and 5,
// 2026-12-03), so the focus change runs the check again. A window without focus counts only after 20 s: at every start
// the worker ran before the window had focus and turned Off off for 20-25 s (1.1.24 on Beanjar 4.4.3-10.3.2).
// The checks run one after another: the focus check of a start overtook that first one and saw nothing to change.
var TV_HOST = "io.github.sarahahzub.tvtools", hostFailedAt = 0, TV_UNFOCUSED_MS = 20000;
var unfocusedSince = 0, syncChain = Promise.resolve(), recheck = 0;
function browserInFront() {
  return chrome.windows.getAll({}).then(function (ws) {
    if (ws.some(function (w) { return w.focused; })) { unfocusedSince = 0; return true; }
    if (!unfocusedSince) unfocusedSince = Date.now();
    if (Date.now() - unfocusedSince >= TV_UNFOCUSED_MS) return false;
    clearTimeout(recheck);   // look again when the 20 s are over (the 30 s alarm may come later)
    recheck = setTimeout(function () { tvLoad().then(function (r) { syncScreenSaver(r.settings); }); },
                         TV_UNFOCUSED_MS - (Date.now() - unfocusedSince) + 500);
    return true;
  }).catch(function () { return true; });
}
function syncScreenSaver(s) {
  syncChain = syncChain.then(function () {
    if (s.screenSaver !== "off") return syncKeepScreen(false);
    return browserInFront().then(syncKeepScreen);
  });
  return syncChain;
}
function syncKeepScreen(want) {
  return fetch(chrome.runtime.getURL("keepscreen.json"), { cache: "no-store" })
    .then(function (r) { return r.json(); })
    .then(function (j) { return j.keepScreenOn === true; }, function () { return null; })
    .then(function (have) {
      if (have === want || (have === null && !want)) return;   // no file and nothing to keep away: nothing to do
      if (hostFailedAt && Date.now() - hostFailedAt < 300000) return;
      return chrome.runtime.sendNativeMessage(TV_HOST, { keepScreenOn: want }).then(function (r) {
        if (!r || r.keepScreenOn !== want) throw new Error(JSON.stringify(r));
        hostFailedAt = 0;
      });
    })
    .catch(function (e) { hostFailedAt = Date.now(); console.warn("TV Tools: screen saver setting", e); });
}

tvLoad().then(function (r) { applyUserAgent(r.settings); syncScreenSaver(r.settings); });
chrome.runtime.onStartup.addListener(function () {
  tvLoad().then(function (r) { syncScreenSaver(r.settings); });
});
chrome.windows.onFocusChanged.addListener(function () {
  tvLoad().then(function (r) { syncScreenSaver(r.settings); });
});
chrome.storage.onChanged.addListener(function (c, area) {
  if (area !== "local" || !c.settings) return;
  var s = Object.assign({}, TV_DEFAULTS, c.settings.newValue || {});
  applyUserAgent(s);
  enforceTabLimit(s, -1);
  hostFailedAt = 0;   // a change by the user is always tried
  syncScreenSaver(s);
});
chrome.tabs.onCreated.addListener(function (tab) {
  tvLoad().then(function (r) { enforceTabLimit(r.settings, tab.id); });
});

// TAB UNLOADING, every 30 s: tabs not used for the set minutes. With "Auto" (2.5.0): when the TV has less than
// TV_LOW_MEMORY_MB available, the least recently used background tab (one per check; all tabs share one renderer, so
// this frees memory before webOS closes the app or the memory guard ends that renderer and every tab with it), and
// every tab unused for 30 minutes (10 while Lite mode is on). Never the visible tab, a tab playing sound, a pinned tab, or one already unloaded.
// MemAvailable from run.sh (mem.json, every 5 s). chrome.system.memory is no use here: on Linux it reports
// MemFree + Cached, about 1 GB on a 1.2 GB TV with 150 MB available.
function tvAvailableMB() {
  return fetch(chrome.runtime.getURL("mem.json"), { cache: "no-store" })
    .then(function (r) { return r.json(); })
    .then(function (j) { return typeof j.availMB === "number" && j.availMB > 0 ? j.availMB : null; })
    .catch(function () { return null; });
}

chrome.alarms.create("tvtools-discard", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(function (alarm) {
  if (alarm.name !== "tvtools-discard") return;
  tvLoad().then(function (r) {
    syncScreenSaver(r.settings);
    var d = tvDiscard(r.settings, r.lowMem);
    if (d.minutes <= 0 && !d.onLowMemory) return;
    return Promise.all([chrome.tabs.query({}), d.onLowMemory ? tvAvailableMB() : null]).then(function (res) {
      var tabs = res[0].filter(function (t) {
        return !t.active && !t.audible && !t.pinned && !t.discarded && t.lastAccessed;
      });
      var cutoff = Date.now() - d.minutes * 60000, done = {};
      if (d.minutes > 0) {
        tabs.forEach(function (t) {
          if (t.lastAccessed < cutoff) { done[t.id] = true; chrome.tabs.discard(t.id).catch(function () {}); }
        });
      }
      var mb = res[1];
      if (typeof mb === "number" && mb < TV_LOW_MEMORY_MB) {
        var oldest = tabs.filter(function (t) { return !done[t.id]; })
          .sort(function (a, b) { return a.lastAccessed - b.lastAccessed; })[0];
        if (oldest) {
          console.log("TV Tools: " + Math.round(mb) + " MB available, unloading tab " + oldest.id);
          chrome.tabs.discard(oldest.id).catch(function () {});
        }
      }
    });
  });
});
