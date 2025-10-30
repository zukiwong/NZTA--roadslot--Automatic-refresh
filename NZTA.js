// ==UserScript==
// @name         NZTA Slot Watcher – Any Location (Sound + Notification + SPA Stable)
// @namespace    zuki-nzta-watcher
// @version      4.1
// @description  Automatically detect whether any NZTA driving test centers have available booking slots; supports voice reminders, desktop notifications, top notification bars, SPA dynamic pages, and anti-re-entry throttling mechanism.
// @match        https://transact.nzta.govt.nz/dlv2/practical-test*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  /* ========== Customizable parameters ========== */
  const PERIOD_MS = 20 * 1000;        // ⏱ Detection interval (default 20 seconds)
  const TARGET_SITES = [
    // write multiple point names (just match the text on the page completely).
    'VTNZ Tawn Place',
    'VTNZ Frankton',
    'Cambridge',
    'East Waikato',
  ];
  const NO_SLOT = /No times available/i; 
  const log = (...a) => console.log('[NZTA Watcher]', ...a);

  let counter = 0;
  let isRunning = false;
  let lastRun = 0;
  let nextTimer = null;
  let ignoreMutationsUntil = 0;
  let alarmAudio = null;
  let bannerEl = null;

  function findByTextList(texts) {
    return Array.from(document.querySelectorAll('*')).find(el =>
      el.textContent && texts.some(t => el.textContent.trim().includes(t))
    );
  }

  function smartClick(el) {
    if (!el) return false;
    try { el.scrollIntoView({ block: 'center' }); } catch {}
    const r = el.getBoundingClientRect();
    const opt = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    ['pointerover', 'pointerdown', 'mousedown', 'mouseup', 'click']
      .forEach(t => el.dispatchEvent(new MouseEvent(t, opt)));
    return true;
  }

  function scheduleNext(delay = PERIOD_MS) {
    clearTimeout(nextTimer);
    nextTimer = setTimeout(runCycle, delay);
    log(`⏱ The next inspection has been planned.：${Math.round(delay / 1000)} second later`);
  }

  function ensureBanner(siteName) {
    if (bannerEl) return bannerEl;
    bannerEl = document.createElement('div');
    bannerEl.style.cssText = `
      position:fixed;z-index:999999;left:0;right:0;top:0;
      background:#1565c0;color:#fff;font:14px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto;
      display:flex;align-items:center;gap:12px;padding:10px 16px;box-shadow:0 2px 6px rgba(0,0,0,.2);
    `;
    bannerEl.innerHTML = `
      <strong>🎉 NZTA：${siteName} There are available booking slots! </strong>
      <button id="nzta-go" style="background:#fff;color:#1565c0;border:none;border-radius:6px;padding:6px 10px;cursor:pointer;">Please go to the appointment immediately.</button>
      <button id="nzta-mute" style="background:#fff;color:#333;border:none;border-radius:6px;padding:6px 10px;cursor:pointer;">Stop the prompt sound</button>
      <span style="opacity:.85">（The ${counter} th detection）</span>`;
    document.body.appendChild(bannerEl);
    bannerEl.querySelector('#nzta-go').onclick = () => { stopAlarm(); window.focus(); };
    bannerEl.querySelector('#nzta-mute').onclick = stopAlarm;
    return bannerEl;
  }

  function playAlarm() {
    if (!alarmAudio) {
      alarmAudio = new Audio('https://actions.google.com/sounds/v1/alarms/beep_short.ogg');
      alarmAudio.loop = true;
      alarmAudio.volume = 0.85;
    }
    alarmAudio.currentTime = 0;
    alarmAudio.play().catch(() => {
      try {
        const u = new SpeechSynthesisUtterance('New test slot available. Please book now.');
        u.lang = 'en-US';
        speechSynthesis.speak(u);
      } catch {}
    });
  }

  function stopAlarm() {
    try { alarmAudio?.pause(); } catch {}
    if (bannerEl) { bannerEl.remove(); bannerEl = null; }
  }

  function notifyAvailable(siteName) {
    ensureBanner(siteName);
    playAlarm();
    if ('Notification' in window) {
      if (Notification.permission === 'granted') {
        new Notification(`NZTA ${siteName}`, { body: 'Detected available time slot, please book immediately!', requireInteraction: true });
      } else if (Notification.permission !== 'denied') {
        Notification.requestPermission().then(p => {
          if (p === 'granted')
            new Notification(`NZTA ${siteName}`, { body: 'Detected available time slot, please book immediately!', requireInteraction: true });
        });
      }
    }
    alert(`🎉 ${siteName} There are available time slots! Please immediately complete the reservation on the page.`);
  }

  async function runCycle() {
    const now = Date.now();
    if (isRunning) return;
    const since = now - lastRun;
    if (since < PERIOD_MS - 200) return scheduleNext(PERIOD_MS - since);

    isRunning = true;
    lastRun = now;
    counter++;
    log(`🔄 The ${counter} th detection start (${new Date().toLocaleTimeString()})`);

    try {
      const site = findByTextList(TARGET_SITES);
      ignoreMutationsUntil = Date.now() + 2000;
      if (site) {
        smartClick(site);
        log('Click on the test point:', site.textContent.trim());
      } else {
        log('No specified exam point button found.');
      }

      await new Promise(r => setTimeout(r, 1500));
      const hasSlot = !NO_SLOT.test(document.body.innerText);
      if (hasSlot) {
        const foundName = site ? site.textContent.trim() : 'Unknown test point';
        notifyAvailable(foundName);
      } else {
        log('Still displays: No times available');
      }
    } catch (e) {
      console.warn('[NZTA Watcher] runCycle error:', e);
    } finally {
      isRunning = false;
      scheduleNext(PERIOD_MS);
    }
  }

  const observer = new MutationObserver(() => {
    const now = Date.now();
    if (now < ignoreMutationsUntil) return;
    if (!isRunning && now - lastRun >= PERIOD_MS) {
      scheduleNext(500);
      log('Detected page re-render, schedule detection after 0.5 seconds');
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  log('✅ NZTA Watcher Operation started (Multi-point / Sound + Notification + Tooltip / SPA Stable Version)');
  scheduleNext(1000);

  window.addEventListener('keydown', e => {
    if (e.shiftKey && (e.key === 'L' || e.code === 'KeyL')) {
      e.preventDefault();
      if (isRunning) {
        log('A round of inspection is being performed…');
      } else {
        clearTimeout(nextTimer);
        runCycle();
      }
    }
  });
})();
