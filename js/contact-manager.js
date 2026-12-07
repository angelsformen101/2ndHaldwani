/**
 * CityHaldwani.com - Contact Manager & Analytics Tracker
 * Handles live dynamic contact numbers synced from /api/config, floating action buttons,
 * and click tracking with time spent on page before clicking Call / WhatsApp.
 */
(function () {
  const pageStartTime = Date.now();
  const STORAGE_KEY_CONFIG = 'cityhaldwani_contacts_config';
  const STORAGE_KEY_CLICKS = 'cityhaldwani_click_logs';

  function getPageKey() {
    let path = window.location.pathname.replace(/^\/+/, '').replace(/\/+$/, '');
    path = path.replace(/^cityhaldwani_com\//i, '');

    if (!path || path === '' || path === 'index.html') return 'index.html';

    if (!path.endsWith('.html') && !path.includes('.')) {
      if (path.startsWith('locations/')) {
        path = path + '.html';
      } else if (!path.includes('/')) {
        const locs = ['nainital', 'bhimtal', 'almora', 'ramnagar', 'haldwani', 'kaladhungi', 'rudrapur', 'kathgodam', 'kashipur', 'bajpur', 'khatima', 'sitarganj', 'kichha', 'jim-corbett', 'bhowali'];
        if (locs.includes(path)) path = 'locations/' + path + '.html';
        else path = path + '.html';
      }
    }
    return path;
  }

  function getActiveConfig() {
    let localCfg = null;
    try {
      const stored = localStorage.getItem(STORAGE_KEY_CONFIG);
      if (stored) localCfg = JSON.parse(stored);
    } catch (e) { }

    const staticCfg = window.SITE_CONTACTS_CONFIG || {
      master: { call: '+919876543210', whatsapp: '919876543210' },
      pages: {}
    };

    if (localCfg && localCfg.master) {
      return localCfg;
    }
    return staticCfg;
  }

  function getResolvedContacts() {
    const config = getActiveConfig();
    const master = config.master || { call: '+919876543210', whatsapp: '919876543210' };
    const pageKey = getPageKey();
    const pages = config.pages || {};
    const pageOverride = pages[pageKey] || pages['/' + pageKey] || (pageKey === 'index.html' ? pages['/'] : null) || {};

    const callNumber = (pageOverride.call && pageOverride.call.trim() !== '') ? pageOverride.call.trim() : master.call;
    const waNumber = (pageOverride.whatsapp && pageOverride.whatsapp.trim() !== '') ? pageOverride.whatsapp.trim() : master.whatsapp;

    return { call: callNumber, whatsapp: waNumber, pageKey: pageKey };
  }

  function formatWaNumber(num) {
    return String(num).replace(/[^0-9]/g, '');
  }

  function formatTelNumber(num) {
    const clean = String(num).trim();
    if (clean.startsWith('+')) return '+' + clean.replace(/[^0-9]/g, '');
    return clean.replace(/[^0-9]/g, '');
  }

  function formatDuration(sec) {
    if (sec < 60) return sec + 's';
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }

  function trackClick(type, label) {
    const durationSeconds = Math.max(1, Math.round((Date.now() - pageStartTime) / 1000));
    const resolved = getResolvedContacts();
    const payload = {
      id: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      type: type === 'whatsapp' ? 'whatsapp' : 'call',
      label: label || (type === 'whatsapp' ? 'WhatsApp Button' : 'Call Button'),
      page: resolved.pageKey,
      url: window.location.href,
      duration: durationSeconds,
      durationFormatted: formatDuration(durationSeconds),
      timestamp: new Date().toISOString()
    };

    try {
      const logs = JSON.parse(localStorage.getItem(STORAGE_KEY_CLICKS) || '[]');
      logs.unshift(payload);
      if (logs.length > 500) logs.pop();
      localStorage.setItem(STORAGE_KEY_CLICKS, JSON.stringify(logs));
    } catch (e) { }

    const isLiveServer5500 = window.location.port === '5500';
    if (!isLiveServer5500 && window.location.protocol.startsWith('http')) {
      try {
        const bodyJson = JSON.stringify(payload);
        let beaconOk = false;
        if (navigator.sendBeacon) {
          const blob = new Blob([bodyJson], { type: 'application/json' });
          beaconOk = navigator.sendBeacon('/api/track', blob);
        }
        if (!beaconOk) {
          fetch('/api/track', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: bodyJson,
            keepalive: true
          }).catch(function () { });
        }
      } catch (e) { }
    }
  }

  const PAGE_WA_MESSAGES = {
    'nainital': "Hello CityHaldwani, I am contacting for Nainital call girl or escort girl service. Please share available profiles and booking details.",
    'bhimtal': "Hello CityHaldwani, I am contacting for Bhimtal call girl or escort girl service. Please share available profiles and booking details.",
    'almora': "Hello CityHaldwani, I am contacting for Almora call girl or escort girl service. Please share available profiles and booking details.",
    'ramnagar': "Hello CityHaldwani, I am contacting for Ramnagar call girl or escort girl service. Please share available profiles and booking details.",
    'haldwani': "Hello CityHaldwani, I am contacting for Haldwani call girl or escort girl service. Please share available profiles and booking details.",
    'kaladhungi': "Hello CityHaldwani, I am contacting for Kaladhungi call girl or escort girl service. Please share available profiles and booking details.",
    'rudrapur': "Hello CityHaldwani, I am contacting for Rudrapur call girl or escort girl service. Please share available profiles and booking details.",
    'kathgodam': "Hello CityHaldwani, I am contacting for Kathgodam call girl or escort girl service. Please share available profiles and booking details.",
    'kashipur': "Hello CityHaldwani, I am contacting for Kashipur call girl or escort girl service. Please share available profiles and booking details.",
    'bajpur': "Hello CityHaldwani, I am contacting for Bajpur call girl or escort girl service. Please share available profiles and booking details.",
    'khatima': "Hello CityHaldwani, I am contacting for Khatima call girl or escort girl service. Please share available profiles and booking details.",
    'sitarganj': "Hello CityHaldwani, I am contacting for Sitarganj call girl or escort girl service. Please share available profiles and booking details.",
    'kichha': "Hello CityHaldwani, I am contacting for Kichha call girl or escort girl service. Please share available profiles and booking details.",
    'jim-corbett': "Hello CityHaldwani, I am contacting for Jim Corbett call girl or escort girl service. Please share available profiles and booking details.",
    'bhowali': "Hello CityHaldwani, I am contacting for Bhowali call girl or escort girl service. Please share available profiles and booking details.",
    'index': "Hello CityHaldwani, I am contacting for Haldwani & Uttarakhand call girl or escort girl service. Please share available profiles and booking details.",
    'about-us': "Hello CityHaldwani, I have an inquiry regarding CityHaldwani.com verified directory.",
    'contact-us': "Hello CityHaldwani, I want to contact customer support regarding CityHaldwani.com.",
    'safety-guide': "Hello CityHaldwani, I have a question regarding safety guidelines and zero advance policy.",
    'report-abuse': "Hello CityHaldwani, I want to report a directory issue or violation on CityHaldwani.com.",
    'terms': "Hello CityHaldwani, I have an inquiry regarding terms of service on CityHaldwani.com.",
    'privacy': "Hello CityHaldwani, I have an inquiry regarding privacy policy on CityHaldwani.com."
  };

  function getAutoWhatsAppMessage(pageKey) {
    if (!pageKey) return "Hello CityHaldwani, I am contacting for call girl or escort girl service. Please share available profiles and details.";
    const cleanKey = pageKey.replace(/^locations\//i, '').replace(/\.html$/i, '').toLowerCase();
    if (PAGE_WA_MESSAGES[cleanKey]) return PAGE_WA_MESSAGES[cleanKey];
    for (const [key, msg] of Object.entries(PAGE_WA_MESSAGES)) {
      if (cleanKey.includes(key)) return msg;
    }
    return "Hello CityHaldwani, I am contacting for call girl or escort girl service. Please share available profiles and details.";
  }

  function formatDisplayNumber(num) {
    const clean = String(num || '').trim();
    const digits = clean.replace(/\D+/g, '');
    if (digits.length === 12 && digits.startsWith('91')) {
      return '+91 ' + digits.slice(2, 7) + ' ' + digits.slice(7);
    }
    if (digits.length === 10) {
      return '+91 ' + digits.slice(0, 5) + ' ' + digits.slice(5);
    }
    return clean;
  }

  function maybeUpdateAnchorNumberText(el, formattedDisplay) {
    if (!el || el.children.length > 0) return;
    const raw = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (/^\+?(?:91[\s\-]*)?\d[\d\s\-]{7,}$/.test(raw)) {
      el.textContent = formattedDisplay;
    }
  }

  function applyContacts() {
    const resolved = getResolvedContacts();
    const cleanTel = formatTelNumber(resolved.call);
    const cleanWa = formatWaNumber(resolved.whatsapp);
    const displayTel = formatDisplayNumber(cleanTel);
    const displayWa = formatDisplayNumber(cleanWa);
    const defaultPageMsg = getAutoWhatsAppMessage(resolved.pageKey);

    document.querySelectorAll('a[href^="tel:"], .btn-call, .action-call, [data-contact="call"]').forEach(function (el) {
      el.setAttribute('href', 'tel:' + cleanTel);
      maybeUpdateAnchorNumberText(el, displayTel);
      if (!el.dataset.boundTrack) {
        el.dataset.boundTrack = '1';
        el.addEventListener('click', function () {
          const isFloat = el.id === 'ch-float-call-btn' || el.classList.contains('ch-float-call');
          const lbl = el.getAttribute('data-profile-name') || (isFloat ? 'Floating Call Icon' : 'Direct Call Button');
          trackClick('call', lbl);
        });
      }
    });

    document.querySelectorAll('a[href*="whatsapp.com"], a[href*="wa.me"], .btn-whatsapp, .action-wa, [data-contact="whatsapp"]').forEach(function (el) {
      const profileName = el.getAttribute('data-profile-name');
      const msg = profileName
        ? `Hello CityHaldwani, I am interested in booking ${profileName}. Please share availability and booking details.`
        : defaultPageMsg;
      const waUrl = 'https://api.whatsapp.com/send?phone=' + cleanWa + '&text=' + encodeURIComponent(msg);

      el.setAttribute('href', waUrl);
      el.setAttribute('target', '_blank');
      el.setAttribute('rel', 'noopener noreferrer');
      maybeUpdateAnchorNumberText(el, displayWa);
      if (!el.dataset.boundTrack) {
        el.dataset.boundTrack = '1';
        el.addEventListener('click', function () {
          const isFloat = el.id === 'ch-float-wa-btn' || el.classList.contains('ch-float-wa');
          const lbl = profileName || (isFloat ? 'Floating WhatsApp Icon' : 'Direct WhatsApp Button');
          trackClick('whatsapp', lbl);
        });
      }
    });

    document.querySelectorAll('[data-contact-var="call"], [data-contact="phone-display"]').forEach(function (el) {
      el.textContent = displayTel;
      if (el.tagName === 'A') el.setAttribute('href', 'tel:' + cleanTel);
    });
    document.querySelectorAll('[data-contact-var="whatsapp"]').forEach(function (el) {
      el.textContent = displayWa;
      if (el.tagName === 'A') el.setAttribute('href', 'https://api.whatsapp.com/send?phone=' + cleanWa + '&text=' + encodeURIComponent(defaultPageMsg));
    });

    document.querySelectorAll('script[type="application/ld+json"]').forEach(function (s) {
      if (s.textContent.indexOf('"telephone"') !== -1) {
        s.textContent = s.textContent.replace(/"telephone":\s*"[^"]+"/g, '"telephone": "' + cleanTel + '"');
      }
    });

    updateFloatingButtons(cleanTel, cleanWa, defaultPageMsg);
  }

  function updateFloatingButtons(cleanTel, cleanWa, pageMsg) {
    const callBtn = document.getElementById('ch-float-call-btn');
    if (callBtn) {
      callBtn.setAttribute('href', 'tel:' + cleanTel);
    }
    const waBtn = document.getElementById('ch-float-wa-btn');
    if (waBtn) {
      const waUrl = 'https://api.whatsapp.com/send?phone=' + cleanWa + '&text=' + encodeURIComponent(pageMsg);
      waBtn.setAttribute('href', waUrl);
    }
  }

  function injectFloatingButtons() {
    const resolved = getResolvedContacts();
    const cleanTel = formatTelNumber(resolved.call);
    const cleanWa = formatWaNumber(resolved.whatsapp);
    const autoMsg = getAutoWhatsAppMessage(resolved.pageKey);
    const waUrl = 'https://api.whatsapp.com/send?phone=' + cleanWa + '&text=' + encodeURIComponent(autoMsg);

    let container = document.getElementById('cityhaldwani-floating-buttons');
    if (!container) {
      container = document.createElement('div');
      container.id = 'cityhaldwani-floating-buttons';
      container.className = 'ch-floating-buttons';
      container.innerHTML = `
        <a href="tel:${cleanTel}" class="ch-float-btn ch-float-call" id="ch-float-call-btn" title="Call Support" aria-label="Call Support">
          <span class="ch-float-pulse"></span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.62 10.79a15.053 15.053 0 006.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/></svg>
        </a>
        <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="ch-float-btn ch-float-wa" id="ch-float-wa-btn" title="Chat on WhatsApp" aria-label="Chat on WhatsApp">
          <span class="ch-float-pulse"></span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.3 20.62C8.75 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 9.27 20.92 6.78 19.05 4.91C17.18 3.04 14.69 2 12.04 2M12.05 3.67C14.25 3.67 16.31 4.53 17.87 6.09C19.42 7.65 20.28 9.72 20.28 11.92C20.28 16.46 16.58 20.15 12.04 20.15C10.56 20.15 9.11 19.76 7.85 19L7.55 18.83L4.43 19.65L5.26 16.61L5.06 16.29C4.24 15 3.8 13.47 3.8 11.91C3.81 7.37 7.5 3.67 12.05 3.67M9.13 7.39C8.95 7.39 8.65 7.46 8.4 7.73C8.15 8 7.45 8.65 7.45 9.97C7.45 11.29 8.41 12.57 8.54 12.75C8.68 12.93 10.42 15.63 13.09 16.78C15.31 17.74 15.76 17.55 16.25 17.51C16.75 17.46 17.86 16.85 18.09 16.21C18.32 15.57 18.32 15.02 18.25 14.91C18.18 14.79 18 14.73 17.72 14.59C17.45 14.45 16.08 13.78 15.83 13.69C15.58 13.59 15.4 13.55 15.22 13.82C15.04 14.1 14.51 14.73 14.35 14.91C14.19 15.1 14.03 15.12 13.75 14.98C13.48 14.84 12.59 14.55 11.54 13.61C10.72 12.88 10.16 11.98 10 11.71C9.84 11.43 9.98 11.29 10.12 11.15C10.25 11.03 10.4 10.83 10.54 10.67C10.68 10.5 10.73 10.39 10.82 10.2C10.91 10.02 10.87 9.86 10.8 9.72C10.73 9.58 10.18 8.24 9.95 7.7C9.73 7.18 9.51 7.25 9.34 7.24C9.18 7.24 9.01 7.39 9.13 7.39Z"/></svg>
        </a>
      `;
      document.body.appendChild(container);
    } else {
      updateFloatingButtons(cleanTel, cleanWa, autoMsg);
    }

    const callEl = document.getElementById('ch-float-call-btn');
    if (callEl && !callEl.dataset.boundTrack) {
      callEl.dataset.boundTrack = '1';
      callEl.addEventListener('click', function () {
        trackClick('call', 'Floating Call Icon');
      });
    }

    const waEl = document.getElementById('ch-float-wa-btn');
    if (waEl && !waEl.dataset.boundTrack) {
      waEl.dataset.boundTrack = '1';
      waEl.addEventListener('click', function () {
        trackClick('whatsapp', 'Floating WhatsApp Icon');
      });
    }
  }

  function syncRemoteContacts() {
    const isLiveServer5500 = window.location.port === '5500';
    if (isLiveServer5500 || !window.location.protocol.startsWith('http')) return;

    fetch('/api/config?fresh=1&_=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (remoteCfg) {
        if (!remoteCfg || !remoteCfg.master) return;
        let hasLocal = false;
        let localTs = 0;
        try {
          const raw = localStorage.getItem(STORAGE_KEY_CONFIG);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.master) {
              hasLocal = true;
              localTs = Number(parsed.updatedAt || 0);
            }
          }
        } catch (e) { }

        const remoteTs = Number(remoteCfg.updatedAt || 0);
        const recentLocalEdit = hasLocal && localTs > remoteTs && (Date.now() - localTs) < 120000;
        if (!recentLocalEdit && (!hasLocal || remoteTs !== localTs || remoteTs > 0)) {
          window.SITE_CONTACTS_CONFIG = remoteCfg;
          try {
            localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(remoteCfg));
          } catch (e) { }
          applyContacts();
        }
      })
      .catch(function () { });
  }

  function setupImageFallbacks() {
    var inLoc = /\/locations(\/|$)/.test(window.location.pathname);
    var prefix = inLoc ? '../public/' : 'public/';
    document.querySelectorAll('img').forEach(function (img) {
      img.addEventListener('error', function () {
        if (!this.dataset.retried) {
          this.dataset.retried = '1';
          var originalSrc = this.getAttribute('src') || '';
          var filename = originalSrc.split('/').pop().split('?')[0];
          if (filename.includes('logo')) {
            this.src = prefix + 'city-logo.png';
          } else if (filename) {
            this.src = prefix + filename;
          }
        } else if (this.dataset.retried === '1') {
          this.dataset.retried = '2';
          var originalSrc = this.getAttribute('src') || '';
          var filename = originalSrc.split('/').pop().split('?')[0];
          if (filename.includes('logo')) {
            this.src = prefix + 'logo.png';
          } else {
            this.src = prefix + 'city-logo.png';
          }
        }
      });
    });
  }

  function boot() {
    setupImageFallbacks();
    applyContacts();
    injectFloatingButtons();
    syncRemoteContacts();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.addEventListener('storage', function (e) {
    if (e.key === STORAGE_KEY_CONFIG) {
      applyContacts();
    }
  });

  window.CityHaldwaniTracker = {
    track: trackClick,
    refresh: applyContacts,
    sync: syncRemoteContacts,
    getResolvedContacts: getResolvedContacts
  };
})();
