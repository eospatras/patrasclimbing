/* analytics.js: visit counts with Google Analytics 4, used by the guide and
   the conditions page.

   It uses the same property as www.eospatras.gr, and like that site it
   starts in Consent Mode with every storage type denied: until the reader
   accepts, Google Analytics sets no cookies and receives only cookieless
   pings. The first visit shows a short notice with Accept and Reject; the
   choice is kept in localStorage (the club site's own cookie banner is on
   another host, so its choice does not carry over). A "Cookies μέτρησης"
   button at the end of the page lets the reader change it later.

   It also reports how fast the page is for real readers: web-vitals.js
   (Google's library, kept next to this file) measures LCP, INP, CLS, FCP
   and TTFB, and each is sent as a GA4 event named after the metric, with
   the element responsible in debug_target.

   The Google script (about 180 KB) is fetched only once the page has
   loaded and the browser is idle, so it does not hold up the page; the
   calls made before then wait in dataLayer. Offline it simply fails to
   load; nothing else depends on it. */
(function () {
  const measurementId = 'G-TKYBLESD02';
  const webVitalsUrl = new URL('web-vitals.js', document.currentScript.src).href;
  const storageKey = 'patras-climbing-analytics-consent';

  window.dataLayer = window.dataLayer || [];
  // gtag must push the arguments object itself, not an array.
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = window.gtag || gtag;

  function storedChoice() {
    try {
      const value = localStorage.getItem(storageKey);
      return value === 'granted' || value === 'denied' ? value : null;
    } catch {
      return null;
    }
  }

  function saveChoice(value) {
    try { localStorage.setItem(storageKey, value); } catch { /* private mode */ }
    gtag('consent', 'update', { analytics_storage: value });
  }

  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: storedChoice() === 'granted' ? 'granted' : 'denied',
  });
  gtag('js', new Date());
  gtag('config', measurementId);

  function loadGoogleScript() {
    const loader = document.createElement('script');
    loader.async = true;
    loader.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
    document.head.append(loader);
    loadWebVitals();
  }

  // The element a metric is about, as a short CSS selector (from the
  // library's attribution data), so slow parts of the page can be found.
  function metricTarget(metric) {
    const a = metric.attribution || {};
    return a.target || a.interactionTarget || a.largestShiftTarget || '';
  }

  function sendMetric(metric) {
    gtag('event', metric.name, {
      // GA4 sums "value"; CLS is a small fraction, so it is sent in thousandths.
      value: Math.round(metric.name === 'CLS' ? metric.delta * 1000 : metric.delta),
      metric_id: metric.id,
      metric_value: metric.value,
      metric_delta: metric.delta,
      metric_rating: metric.rating,
      debug_target: metricTarget(metric).slice(0, 100),
      non_interaction: true,
    });
  }

  // The library reads the browser's own records, so loading it late still
  // measures the whole visit.
  function loadWebVitals() {
    const script = document.createElement('script');
    script.async = true;
    script.src = webVitalsUrl;
    script.onload = () => {
      const vitals = window.webVitals;
      if (!vitals) return;
      vitals.onLCP(sendMetric);
      vitals.onINP(sendMetric);
      vitals.onCLS(sendMetric);
      vitals.onFCP(sendMetric);
      vitals.onTTFB(sendMetric);
    };
    document.head.append(script);
  }
  function whenIdle() {
    if ('requestIdleCallback' in window) requestIdleCallback(loadGoogleScript, { timeout: 3000 });
    else setTimeout(loadGoogleScript, 1000);
  }
  if (document.readyState === 'complete') whenIdle();
  else window.addEventListener('load', whenIdle, { once: true });

  const style = document.createElement('style');
  style.textContent = `
    .analytics-notice { position: fixed; left: 12px; right: 12px; bottom: 12px; z-index: 1000;
      max-width: 640px; margin: 0 auto; padding: 12px 14px; display: flex; flex-wrap: wrap;
      align-items: center; gap: 10px 14px; background: #fff; color: #1c2024;
      border: 1px solid #d9d9e0; border-radius: 10px; box-shadow: 0 6px 24px rgba(0, 0, 0, .14);
      font: 14px/1.45 system-ui, sans-serif; }
    .analytics-notice p { flex: 1 1 260px; margin: 0; }
    .analytics-notice-buttons { display: flex; gap: 8px; }
    .analytics-notice button, .analytics-settings button { font: inherit; cursor: pointer; }
    .analytics-notice button { padding: 6px 14px; border-radius: 6px; border: 1px solid #0d74ce;
      background: #fff; color: #0d74ce; }
    .analytics-notice button.accept { background: #0d74ce; color: #fff; }
    .analytics-settings { margin: 24px 0 8px; font-size: .8rem; text-align: center; }
    .analytics-settings button { border: 0; padding: 0; background: none; color: #60646c;
      text-decoration: underline; }
    @media print { .analytics-notice, .analytics-settings { display: none; } }
  `;
  document.head.append(style);

  function showNotice() {
    if (document.querySelector('.analytics-notice')) return;
    const notice = document.createElement('div');
    notice.className = 'analytics-notice';
    notice.setAttribute('role', 'region');
    notice.setAttribute('aria-label', 'Cookies μέτρησης');
    notice.innerHTML = `
      <p>Ο ΕΟΣ Πατρών χρησιμοποιεί το Google Analytics για να μετρά πόσοι επισκέπτονται τον οδηγό. Επιτρέπετε τα cookies μέτρησης;</p>
      <span class="analytics-notice-buttons">
        <button type="button" class="reject">Απόρριψη</button>
        <button type="button" class="accept">Αποδοχή</button>
      </span>`;
    const answer = (value) => { saveChoice(value); notice.remove(); };
    notice.querySelector('.accept').addEventListener('click', () => answer('granted'));
    notice.querySelector('.reject').addEventListener('click', () => answer('denied'));
    document.body.append(notice);
  }

  // The pages carry the "Cookies μέτρησης" button in their markup, so it
  // takes its place from the start; add it only to a page without one.
  function addSettingsLink() {
    let settings = document.querySelector('.analytics-settings');
    if (!settings) {
      settings = document.createElement('p');
      settings.className = 'analytics-settings';
      settings.innerHTML = '<button type="button">Cookies μέτρησης</button>';
      (document.querySelector('main') || document.body).append(settings);
    }
    settings.querySelector('button').addEventListener('click', showNotice);
  }

  function start() {
    addSettingsLink();
    if (!storedChoice()) showNotice();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
