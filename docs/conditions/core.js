// The data behind the climbing conditions forecast, for the full page
// (conditions/index.html) and the guide (conditions/guide.js): the fields, the
// personal settings kept in this browser, and each field's forecast (saved
// here or downloaded). Its model comes from model.js through
// createConditionsModel below. Exported on window.ClimbConditions.
// Loaded after forecast-data.js and model.js.
(function () {
      const scriptUrl = typeof document === 'undefined' ? null : document.currentScript?.src;
      const forecastCacheUrl = scriptUrl ? new URL('forecasts.json', scriptUrl) : null;
      const { fetchOpenMeteoForecast, forecastUrl, parseFieldConditions, timezone } = window.ClimbForecastData;
      // Fields come from field-conditions.json, each merged over the file's
      // `defaults`, so every field below has every property. The model reads:
      //   id, area, name, latitude, longitude;
      //   aspect: compass bearing the face looks to (°);
      //   exposureHalfAngle: winds within ± this of the aspect hit the face (°);
      //   windScale: field wind ÷ forecast wind (local shelter or funnelling);
      //   rainExposure: share of the rain that reaches the rock (0–1, caves < 1);
      //   wettingScale, dryingScale: how fast this rock takes up / loses water (1 = typical);
      //   summerShadeAfter (optional): hour from which the face is shaded in June–August;
      //   kind (optional): shown next to the aspect;
      //   located (optional): false while the position (and aspect) are only a
      //     rough placeholder, e.g. the area's parking, waiting to be set on the
      //     full page's map; such fields stay out of the guide's overview.
      const fieldConditionsUrl = './field-conditions.json';
      // A maintainer can replace the published field file with a local copy,
      // edited on the full page and kept in this browser until reset; the
      // full page and the guide then both read it. Stored as the raw text, so
      // a download gives back the file exactly as it was written.
      const localFieldConditionsKey = 'patras-climbing-field-conditions-local-v1';

      // The local field file: { text, savedAt } or null.
      function readLocalFieldConditions() {
        try {
          const stored = JSON.parse(localStorage.getItem(localFieldConditionsKey));
          return typeof stored?.text === 'string' ? stored : null;
        } catch (_) { return null; }
      }
      // Validates the text first; throws (and keeps the old copy) if it is not a valid file.
      function saveLocalFieldConditions(text) {
        parseFieldConditions(text);
        localStorage.setItem(localFieldConditionsKey, JSON.stringify({ text, savedAt: Date.now() }));
      }
      function clearLocalFieldConditions() {
        localStorage.removeItem(localFieldConditionsKey);
      }

      // The text of the field file in use: the local copy if there is a valid
      // one, otherwise the published file. { text, local }.
      async function fieldConditionsText(url = fieldConditionsUrl) {
        const local = readLocalFieldConditions();
        if (local) {
          try { parseFieldConditions(local.text); return { text: local.text, local: true }; } catch (_) { }
        }
        const response = await fetch(url, { cache: 'no-cache' });
        if (!response.ok) throw new Error(`Η φόρτωση απάντησε με ${response.status}.`);
        return { text: await response.text(), local: false };
      }

      async function loadFieldConditions(url = fieldConditionsUrl) {
        return parseFieldConditions((await fieldConditionsText(url)).text);
      }
      const cacheDuration = 60 * 60 * 1000;
      const recommendationStorageKey = 'patras-climbing-recommendation-settings-v1';
      const recommendationDefaults = {
        sunSensitivity: 100, windTolerance: 100, windBreezeBenefit: 100, gustTolerance: 100, rainTolerance: 100,
        rockSensitivity: 100, minFeelsOK: 5, maxFeelsOK: 30, minWindowHours: 2, humiditySensitivity: 100
      };
      const recommendationProfiles = {
        // Profiles set personal tolerances only; per-field drying speed describes
        // the crag itself and is kept when switching profile.
        strict: { sunSensitivity: 150, windTolerance: 80, windBreezeBenefit: 75, gustTolerance: 75, rainTolerance: 75, rockSensitivity: 125, minFeelsOK: 8, maxFeelsOK: 28, minWindowHours: 3, humiditySensitivity: 125 },
        balanced: { ...recommendationDefaults },
        flexible: { sunSensitivity: 50, windTolerance: 125, windBreezeBenefit: 125, gustTolerance: 125, rainTolerance: 125, rockSensitivity: 75, minFeelsOK: 3, maxFeelsOK: 32, minWindowHours: 1, humiditySensitivity: 75 }
      };
      // Personal settings, kept in this browser and shared by the full page and
      // the guide: the sliders (the keys of recommendationDefaults) and, per
      // field, what the user set on the full page:
      //   orientationBySite[id] = { aspect, exposureHalfAngle }  (dial, map arc)
      //   locationBySite[id] = { latitude, longitude }           (map)
      //   fieldDryingSpeedBySite[id] = 50–150, in %              (drying slider)
      // Only this file knows that shape: pages change it with the functions
      // below. A field's own value is dropped once it equals the field file's,
      // so a later change to the published file still reaches that field.
      function defaultRecommendationSettings() {
        return { ...recommendationDefaults, orientationBySite: {}, locationBySite: {}, fieldDryingSpeedBySite: {} };
      }

      // The name of the profile whose values `settings` has, or 'custom'.
      function matchingProfile(settings) {
        const named = Object.entries(recommendationProfiles).find(([, values]) =>
          Object.entries(values).every(([key, value]) => settings[key] === value));
        return named ? named[0] : 'custom';
      }

      // { settings, profile } as last saved, with anything invalid left out.
      function readStoredRecommendationSettings() {
        let stored = null;
        try { stored = JSON.parse(localStorage.getItem(recommendationStorageKey)); } catch (_) {}
        const settings = defaultRecommendationSettings();
        Object.keys(recommendationDefaults).forEach(key => { if (Number.isFinite(stored?.[key])) settings[key] = stored[key]; });
        const entries = name => Object.entries(stored?.[name] && typeof stored[name] === 'object' ? stored[name] : {});
        settings.orientationBySite = Object.fromEntries(entries('orientationBySite')
          .filter(([, value]) => Number.isFinite(value?.aspect) && Number.isFinite(value?.exposureHalfAngle)));
        settings.locationBySite = Object.fromEntries(entries('locationBySite')
          .filter(([, value]) => Number.isFinite(value?.latitude) && Number.isFinite(value?.longitude)));
        settings.fieldDryingSpeedBySite = Object.fromEntries(entries('fieldDryingSpeedBySite').filter(([, value]) => Number.isFinite(value)));
        const savedProfile = stored?.profile;
        const profile = ['strict', 'balanced', 'flexible', 'custom'].includes(savedProfile) ? savedProfile : matchingProfile(settings);
        return { settings, profile };
      }

      function saveRecommendationSettings(settings, profile) {
        try { localStorage.setItem(recommendationStorageKey, JSON.stringify({ ...settings, profile })); } catch (_) {}
      }

      // `settings` with a profile's slider values; the per-field values are kept,
      // since they describe the crags, not the climber.
      function withProfile(settings, profileName) {
        const profile = recommendationProfiles[profileName];
        return { ...settings, ...Object.fromEntries(Object.entries(recommendationDefaults).map(([key, value]) => [key, profile[key] ?? value])) };
      }

      // A settings file is a field file with the reader's tolerances added
      // under `preferences`: { profile, ...the keys of recommendationDefaults }.
      // Field files ignore that key, so such a file still works as one.
      function preferencesForFile(settings, profile) {
        return { profile, ...Object.fromEntries(Object.keys(recommendationDefaults).map(key => [key, settings[key]])) };
      }

      // `settings` with the tolerances and profile of a settings file's
      // `preferences`, or null when the file has none. Invalid values are left
      // as they were.
      function withFilePreferences(settings, configuration) {
        const preferences = configuration?.preferences;
        if (!preferences || typeof preferences !== 'object') return null;
        const updated = { ...settings };
        Object.keys(recommendationDefaults).forEach(key => {
          if (Number.isFinite(preferences[key])) updated[key] = preferences[key];
        });
        const profile = ['strict', 'balanced', 'flexible', 'custom'].includes(preferences.profile)
          && (preferences.profile === 'custom' || matchingProfile(updated) === preferences.profile)
          ? preferences.profile : matchingProfile(updated);
        return { settings: updated, profile };
      }

      // Drops every field's own values, e.g. when a new field file is loaded.
      function clearFieldSettings(settings) {
        settings.orientationBySite = {};
        settings.locationBySite = {};
        settings.fieldDryingSpeedBySite = {};
      }

      // Records the user's own values for a field: any of { aspect,
      // exposureHalfAngle }, { latitude, longitude } and { dryingSpeed }.
      function setFieldSettings(settings, site, { aspect, exposureHalfAngle, latitude, longitude, dryingSpeed } = {}) {
        const keep = (map, value, isFileValue) => { if (isFileValue) delete map[site.id]; else map[site.id] = value; };
        if (Number.isFinite(aspect) && Number.isFinite(exposureHalfAngle)) {
          keep(settings.orientationBySite, { aspect, exposureHalfAngle }, aspect === site.defaultAspect && exposureHalfAngle === site.defaultExposureHalfAngle);
        }
        if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
          keep(settings.locationBySite, { latitude, longitude }, latitude === site.defaultLatitude && longitude === site.defaultLongitude);
        }
        if (Number.isFinite(dryingSpeed)) keep(settings.fieldDryingSpeedBySite, dryingSpeed, dryingSpeed === 100);
      }

      // The field as the user has set it: the field file's values (as
      // parseFieldConditions keeps them, in default*) with the user's own
      // orientation and location. The model reads the drying speed itself.
      function fieldAsSet(site, settings) {
        const orientation = settings.orientationBySite[site.id];
        const location = settings.locationBySite[site.id];
        return {
          ...site,
          aspect: orientation ? orientation.aspect : site.defaultAspect,
          exposureHalfAngle: orientation ? orientation.exposureHalfAngle : site.defaultExposureHalfAngle,
          latitude: location ? location.latitude : site.defaultLatitude,
          longitude: location ? location.longitude : site.defaultLongitude
        };
      }

      function fieldDryingSpeed(site, settings) {
        const value = settings.fieldDryingSpeedBySite?.[site.id];
        return Number.isFinite(value) ? Math.max(50, Math.min(150, value)) : 100;
      }

      // A field is located once the field file says so (no `located: false`)
      // or the user has set its position on the map.
      function isLocated(site, settings) {
        return site.located !== false || Boolean(settings.locationBySite[site.id]);
      }

      // Writes the user's own values for `site` into `entry`, the field as it is
      // written in a field file (or a field settings file): position,
      // orientation, and the drying speed folded into dryingScale, so the file
      // describes the field as the user sees it. Returns whether there were any.
      function writeFieldSettings(entry, site, settings) {
        const orientation = settings.orientationBySite[site.id];
        const location = settings.locationBySite[site.id];
        const dryingSpeed = fieldDryingSpeed(site, settings);
        if (location) Object.assign(entry, location);
        if (orientation) Object.assign(entry, orientation);
        if (isLocated(site, settings)) delete entry.located;
        if (dryingSpeed !== 100) entry.dryingScale = Number((site.dryingScale * dryingSpeed / 100).toFixed(2));
        return Boolean(orientation || location || dryingSpeed !== 100);
      }

      function cacheKeyForSite(site) {
        return `patras-climbing-conditions-v2:${site.latitude.toFixed(5)}:${site.longitude.toFixed(5)}:${site.aspect}`;
      }

      // What this browser keeps for a field, under its cache key:
      // { forecast, fetchedAt } once a forecast has been downloaded, and
      // failedAt after a download that failed (dropped by the next success).
      function readSavedEntry(cacheKey) {
        try { return JSON.parse(localStorage.getItem(cacheKey)) || {}; } catch (_) { return {}; }
      }
      // The saved forecast: { forecast, fetchedAt } or null.
      function readSavedForecast(cacheKey) {
        const saved = readSavedEntry(cacheKey);
        return saved.forecast?.daily && saved.forecast.hourly && Number.isFinite(saved.fetchedAt) ? saved : null;
      }

      function saveForecast(cacheKey, value) {
        try { localStorage.setItem(cacheKey, JSON.stringify(value)); } catch (_) {}
      }

      // After a failed download, no new one for this long (on either page, or on
      // reloading), so someone retrying while offline or while Open-Meteo is
      // refusing does not keep sending requests.
      const failedDownloadPause = 60 * 1000;

      // Downloads in progress, by cache key, so that the overview and a
      // section asking for the same field share one download.
      const forecastRequests = new Map();
      // GitHub Pages serves a snapshot that CI refreshes hourly, but GitHub
      // often runs scheduled workflows late or skips them. An hourly forecast
      // a few hours old is still good for planning a climb, so the snapshot
      // is used for up to 3 hours; only after that (or for a field missing
      // from it) does the browser ask Open-Meteo itself.
      const publishedForecastMaxAge = 3 * 60 * 60 * 1000;
      let forecastCacheRequest = null;
      let forecastCacheCheckedAt = 0;
      function forecastCacheFile() {
        if (!forecastCacheUrl) return Promise.resolve(null);
        const now = Date.now();
        if (!forecastCacheRequest || now - forecastCacheCheckedAt >= 5 * 60 * 1000) {
          forecastCacheCheckedAt = now;
          forecastCacheRequest = fetch(forecastCacheUrl, { cache: 'no-cache' })
            .then(response => (response.ok ? response.json() : null))
            .catch(() => null);
        }
        return forecastCacheRequest;
      }

      // A field's forecast, fresh from the published snapshot or from
      // Open-Meteo: { forecast, fetchedAt }. Throws a message for people if
      // neither has it.
      async function downloadForecast(site) {
        const url = forecastUrl(site);
        const cached = (await forecastCacheFile())?.forecasts?.[url];
        if (cached?.forecast && Date.now() - cached.fetchedAt < publishedForecastMaxAge) {
          return { forecast: cached.forecast, fetchedAt: cached.fetchedAt };
        }
        return fetchOpenMeteoForecast(url);
      }

      // A field's forecast, the one way the guide and the full page get it.
      // The copy saved in this browser is used if it is under an hour old;
      // otherwise a new one is downloaded and saved, for the next visit to
      // either page. If the download fails, an older saved copy is returned
      // with stale: true and the download's error. Within a minute of a failed
      // download there is no new attempt: the same applies, with an error
      // saying so.
      // `onSaved`, if given, first receives any saved copy, even an old one
      // ({ forecast, fetchedAt, stale }), so a page can show it while waiting.
      // Resolves to { forecast, fetchedAt, downloaded, stale, error };
      // rejects with a message for people when there is no forecast at all.
      function getForecast(site, { onSaved } = {}) {
        const cacheKey = cacheKeyForSite(site);
        const saved = readSavedForecast(cacheKey);
        const savedIsFresh = saved && Date.now() - saved.fetchedAt < cacheDuration;
        if (saved && onSaved) onSaved({ forecast: saved.forecast, fetchedAt: saved.fetchedAt, stale: !savedIsFresh });
        if (savedIsFresh) return Promise.resolve({ forecast: saved.forecast, fetchedAt: saved.fetchedAt, downloaded: false, stale: false });
        const withoutDownload = error => (saved
          ? Promise.resolve({ forecast: saved.forecast, fetchedAt: saved.fetchedAt, downloaded: false, stale: true, error })
          : Promise.reject(error));
        const failedAt = readSavedEntry(cacheKey).failedAt;
        if (!forecastRequests.has(cacheKey) && Number.isFinite(failedAt) && Date.now() - failedAt < failedDownloadPause) {
          return withoutDownload(new Error('Η προηγούμενη προσπάθεια λήψης απέτυχε πριν από λιγότερο από ένα λεπτό· θα γίνει νέα σε λίγο.'));
        }
        if (!forecastRequests.has(cacheKey)) {
          const request = downloadForecast(site)
            .then(({ forecast, fetchedAt }) => {
              saveForecast(cacheKey, { forecast, fetchedAt });
              return { forecast, fetchedAt };
            }, error => {
              saveForecast(cacheKey, { ...readSavedEntry(cacheKey), failedAt: Date.now() });
              throw error;
            })
            .finally(() => forecastRequests.delete(cacheKey));
          forecastRequests.set(cacheKey, request);
        }
        return forecastRequests.get(cacheKey).then(
          ({ forecast, fetchedAt }) => ({ forecast, fetchedAt, downloaded: true, stale: false }),
          withoutDownload);
      }

      // The conditions model (model.js) for a field as set (fieldAsSet) and the
      // personal settings: the model sees the slider values and this field's
      // drying speed, not how the settings are kept.
      function createConditionsModel(forecast, site, settings) {
        const sliders = Object.fromEntries(Object.keys(recommendationDefaults).map(key => [key, settings[key]]));
        return window.ClimbModel.createConditionsModel(forecast, site, { ...sliders, fieldDryingSpeed: fieldDryingSpeed(site, settings) });
      }

      // What the full page and the guide use; everything else stays inside.
      const api = { clearFieldSettings, clearLocalFieldConditions, createConditionsModel, defaultRecommendationSettings, fieldAsSet, fieldConditionsText, fieldDryingSpeed, getForecast, isLocated, loadFieldConditions, matchingProfile, parseFieldConditions, preferencesForFile, readLocalFieldConditions, readStoredRecommendationSettings, recommendationDefaults, saveLocalFieldConditions, saveRecommendationSettings, setFieldSettings, timezone, withFilePreferences, withProfile, writeFieldSettings };
      window.ClimbConditions = api;
})();
