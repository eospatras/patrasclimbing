const CACHE_NAME = 'patras-climbing-guide-v1';
const PAGE_URL = new URL('./', self.registration.scope).href;
const BASE_URL = self.registration.scope;
const VERSION_URL = new URL('offline-version.txt', BASE_URL).href;
const SAVED_VERSION_URL = new URL('__offline-saved-version__', BASE_URL).href;
// How many files the offline copy downloads at once, so that saving the guide
// in the background does not crowd out what the open page is loading.
const DOWNLOADS_AT_ONCE = 4;
// The photos' web copies (scripts/web_images.py) and the charts
// (pandocplot<hash>.svg) carry a hash of their content in their name, so one
// saved under the same address is up to date.
const PHOTOS_URL = new URL('img/', BASE_URL).href;
const CHART_FILE = /\/pandocplot\d+\.svg$/;
function neverChanges(url) {
  return url.startsWith(PHOTOS_URL) || CHART_FILE.test(new URL(url).pathname);
}

async function cacheOfflineGuide(markVersionAsSaved = false) {
  const cache = await caches.open(CACHE_NAME);
  let pageResponse;

  try {
    pageResponse = await fetch(PAGE_URL);
    if (pageResponse.ok) {
      await cache.put(PAGE_URL, pageResponse.clone());
    }
  } catch (_) {
    // Reuse the previously saved guide when this is requested offline.
  }

  if (!pageResponse || !pageResponse.ok) {
    pageResponse = await cache.match(PAGE_URL);
  }
  if (!pageResponse) {
    throw new Error('The guide page could not be downloaded.');
  }

  const html = await pageResponse.text();
  const localAssets = new Set([
    new URL('theme.css', BASE_URL).href,
    new URL('fonts/fonts.css', BASE_URL).href,
    new URL('fonts/NotoSans-greek.woff2', BASE_URL).href,
    new URL('fonts/NotoSans-latin.woff2', BASE_URL).href,
    new URL('fonts/NotoSans-latin-ext.woff2', BASE_URL).href,
    new URL('fonts/SourceSans3-greek.woff2', BASE_URL).href,
    new URL('fonts/SourceSans3-latin.woff2', BASE_URL).href,
    new URL('fonts/SourceSans3-latin-ext.woff2', BASE_URL).href,
    new URL('fonts/NotoSansMono-greek.woff2', BASE_URL).href,
    new URL('fonts/NotoSansMono-latin.woff2', BASE_URL).href,
    new URL('fonts/NotoSansMono-latin-ext.woff2', BASE_URL).href,
    new URL('manifest.webmanifest', BASE_URL).href,
    new URL('offline.js', BASE_URL).href,
    new URL('feedback.js', BASE_URL).href,
    new URL('analytics.js', BASE_URL).href,
    VERSION_URL,
    new URL('favicon.ico', BASE_URL).href,
    new URL('favicon.png', BASE_URL).href,
    new URL('favicon-16x16.png', BASE_URL).href,
    new URL('favicon-32x32.png', BASE_URL).href,
    new URL('icon-180.png', BASE_URL).href,
    new URL('icon-192.png', BASE_URL).href,
    new URL('icon-512.png', BASE_URL).href,
    // Climbing conditions: the guide's forecast and the full page it links to.
    new URL('conditions/', BASE_URL).href,
    new URL('conditions/index.html', BASE_URL).href,
    new URL('conditions/forecast-data.js', BASE_URL).href,
    new URL('conditions/model.js', BASE_URL).href,
    new URL('conditions/cards.js', BASE_URL).href,
    new URL('conditions/core.js', BASE_URL).href,
    new URL('conditions/guide.js', BASE_URL).href,
    new URL('conditions/conditions.css', BASE_URL).href,
    new URL('conditions/field-conditions.json', BASE_URL).href,
  ]);
  const assetPattern = /(?:src|href)=["']([^"']+)["']/g;
  // The PDF (about 12 MB) is left out: it repeats the guide, and the offline
  // copy already has the page and every image.
  const localAssetExtension = /\.(?:css|js|ico|jpg|jpeg|png|svg|webp|woff2?)(?:[?#].*)?$/i;

  for (const match of html.matchAll(assetPattern)) {
    const url = new URL(match[1], PAGE_URL);
    if (url.origin === self.location.origin && localAssetExtension.test(url.pathname)) {
      url.hash = '';
      localAssets.add(url.href);
    }
  }

  const queue = [...localAssets];
  async function downloadNext() {
    while (queue.length > 0) {
      const url = queue.shift();
      try {
        if (neverChanges(url) && await cache.match(url)) {
          continue;
        }
        const response = await fetch(url);
        if (response.ok) {
          await cache.put(url, response);
        }
      } catch (_) {
        // Keep saving the guide if an optional asset is unavailable.
      }
    }
  }
  await Promise.all(Array.from({ length: DOWNLOADS_AT_ONCE }, downloadNext));

  // Free the space of photos the guide no longer uses (a photo's copy gets a
  // new name when it changes) and of the PDF, which earlier versions saved.
  const savedFile = /\.(?:jpe?g|png|webp|pdf)$/i;
  for (const request of await cache.keys()) {
    const url = new URL(request.url);
    url.hash = '';
    if (savedFile.test(url.pathname) && !localAssets.has(url.href)) {
      await cache.delete(request);
    }
  }

  if (markVersionAsSaved) {
    const versionResponse = await cache.match(VERSION_URL);
    const version = versionResponse && (await versionResponse.text()).trim();
    if (!version) {
      throw new Error('The guide version could not be saved.');
    }
    await cache.put(SAVED_VERSION_URL, new Response(version));
  }

  return cache;
}

async function checkOfflineVersion() {
  const cache = await caches.open(CACHE_NAME);
  const savedResponse = await cache.match(SAVED_VERSION_URL);
  let currentResponse;

  try {
    currentResponse = await fetch(VERSION_URL, { cache: 'no-store' });
    if (currentResponse.ok) {
      await cache.put(VERSION_URL, currentResponse.clone());
    }
  } catch (_) {
    currentResponse = await cache.match(VERSION_URL);
  }

  if (!currentResponse || !currentResponse.ok) {
    currentResponse = await cache.match(VERSION_URL);
  }

  const savedVersion = savedResponse && (await savedResponse.text()).trim();
  const currentVersion = currentResponse && (await currentResponse.text()).trim();
  return {
    saved: Boolean(savedVersion),
    updateAvailable: Boolean(savedVersion && currentVersion && savedVersion !== currentVersion),
  };
}

// The guide is saved after the page has loaded, when offline.js asks for it
// (CHECK_OFFLINE_VERSION), not here: installing stays quick, and the download
// does not compete with the first visit's own page load.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'CHECK_OFFLINE_VERSION') {
    event.waitUntil((async () => {
      try {
        const state = await checkOfflineVersion();
        if (!state.saved || state.updateAvailable) {
          await cacheOfflineGuide(true);
        }
        event.ports[0]?.postMessage({
          saved: true,
          updateAvailable: false,
          updated: state.updateAvailable,
        });
      } catch (_) {
        event.ports[0]?.postMessage({ saved: false, updateAvailable: false });
      }
    })());
    return;
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter((name) => name.startsWith('patras-climbing-guide-') && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    // Start fetching a page while the worker is still starting up.
    await self.registration.navigationPreload?.enable();
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(BASE_URL)) {
    return;
  }

  // Save a copy for offline use without holding the response back: the page
  // gets it as it arrives, and the copy is stored alongside.
  function keepCopy(response) {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)));
    }
    return response;
  }

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        return keepCopy((await event.preloadResponse) || (await fetch(request)));
      } catch (_) {
        return (await caches.match(request, { ignoreSearch: true })) || (await caches.match(PAGE_URL)) || Response.error();
      }
    })());
    return;
  }

  // Files whose address changes whenever their content does (photos, charts,
  // and styles and scripts the pages ask for with ?v=) are served from the
  // saved copy when there is one, with no trip to the network.
  if (neverChanges(request.url) || url.searchParams.has('v')) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) {
        return cached;
      }
      try {
        return keepCopy(await fetch(request));
      } catch (_) {
        return (await caches.match(request, { ignoreSearch: true })) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    try {
      return keepCopy(await fetch(request));
    } catch (_) {
      // The pages ask for their styles and scripts with a version (?v=...),
      // but the copies saved for offline use may be stored without one.
      const cached = (await caches.match(request)) || (await caches.match(request, { ignoreSearch: true }));
      if (cached) {
        return cached;
      }
      return Response.error();
    }
  })());
});
