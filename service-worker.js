const CACHE_NAME = 'patras-climbing-guide-v1';
const PAGE_URL = new URL('./', self.registration.scope).href;
const BASE_URL = self.registration.scope;
const VERSION_URL = new URL('offline-version.txt', BASE_URL).href;
const SAVED_VERSION_URL = new URL('__offline-saved-version__', BASE_URL).href;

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
    new URL('MonaspaceNeon-Regular.woff', BASE_URL).href,
    new URL('manifest.webmanifest', BASE_URL).href,
    VERSION_URL,
    new URL('favicon.ico', BASE_URL).href,
    new URL('favicon.png', BASE_URL).href,
    new URL('icon-180.png', BASE_URL).href,
    new URL('icon-192.png', BASE_URL).href,
    new URL('icon-512.png', BASE_URL).href,
  ]);
  const assetPattern = /(?:src|href)=["']([^"']+)["']/g;
  const localAssetExtension = /\.(?:css|ico|jpg|jpeg|png|svg|webp|woff2?|pdf)(?:[?#].*)?$/i;

  for (const match of html.matchAll(assetPattern)) {
    const url = new URL(match[1], PAGE_URL);
    if (url.origin === self.location.origin && localAssetExtension.test(url.pathname)) {
      url.hash = '';
      localAssets.add(url.href);
    }
  }

  await Promise.all([...localAssets].map(async (url) => {
    try {
      const response = await fetch(url);
      if (response.ok) {
        await cache.put(url, response);
      }
    } catch (_) {
      // Keep saving the guide if an optional asset is unavailable.
    }
  }));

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

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    await cacheOfflineGuide();
    await self.skipWaiting();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'CHECK_OFFLINE_VERSION') {
    event.waitUntil((async () => {
      try {
        event.ports[0]?.postMessage(await checkOfflineVersion());
      } catch (_) {
        event.ports[0]?.postMessage({ saved: false, updateAvailable: false });
      }
    })());
    return;
  }

  if (event.data?.type !== 'CACHE_OFFLINE') {
    return;
  }

  event.waitUntil((async () => {
    try {
      const cache = await cacheOfflineGuide(true);
      event.ports[0]?.postMessage({ ok: true, cachedFiles: (await cache.keys()).length });
    } catch (_) {
      event.ports[0]?.postMessage({ ok: false });
    }
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter((name) => name.startsWith('patras-climbing-guide-') && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(BASE_URL)) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      } catch (_) {
        return (await caches.match(request)) || (await caches.match(PAGE_URL)) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch (_) {
      const cached = await caches.match(request);
      if (cached) {
        return cached;
      }
      return Response.error();
    }
  })());
});
