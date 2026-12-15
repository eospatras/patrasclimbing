// Forecast requests shared by the browser and the hourly GitHub Pages job.
(function () {
  const timezone = 'Europe/Athens';

  // The fields of a field file's text, each merged over the file's
  // `defaults`; throws a message for people if the text is not a valid file.
  function parseFieldConditions(text) {
    let configuration;
    try { configuration = JSON.parse(text); }
    catch (error) { throw new Error(`Το κείμενο δεν είναι έγκυρο JSON: ${error.message}`); }
    if (!configuration || typeof configuration.defaults !== 'object' || !Array.isArray(configuration.sites) || configuration.sites.length === 0) {
      throw new Error('Το αρχείο δεν περιέχει έγκυρη λίστα πεδίων.');
    }
    const ids = new Set();
    return configuration.sites.map(site => {
      if (!site.id || !site.area || !site.name || !Number.isFinite(site.latitude) || !Number.isFinite(site.longitude) || !Number.isFinite(site.aspect)) {
        throw new Error(`Το πεδίο «${site.name || site.id || '?'}» δεν έχει αναγνωριστικό, όνομα, περιοχή, συντεταγμένες ή προσανατολισμό.`);
      }
      if (ids.has(site.id)) throw new Error(`Το αναγνωριστικό πεδίου «${site.id}» χρησιμοποιείται περισσότερες από μία φορές.`);
      ids.add(site.id);
      const merged = { ...configuration.defaults, ...site };
      return { ...merged, defaultAspect: merged.aspect, defaultExposureHalfAngle: merged.exposureHalfAngle,
        defaultLatitude: merged.latitude, defaultLongitude: merged.longitude };
    });
  }

  function openMeteoAzimuth(compassBearing) {
    let azimuth = (compassBearing - 180 + 360) % 360;
    if (azimuth > 180) azimuth -= 360;
    return azimuth.toFixed(1);
  }

  // The address is also the key of each forecast in forecasts.json
  // (server/forecasts-cache.mjs uses this same function), so a page finds a
  // published forecast only for exactly the request it would make.
  function forecastUrl(site) {
    const params = new URLSearchParams({
      latitude: site.latitude,
      longitude: site.longitude,
      timezone,
      tilt: '90',
      azimuth: openMeteoAzimuth(site.aspect),
      current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m',
      hourly: 'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,dew_point_2m,cloud_cover,global_tilted_irradiance',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,precipitation_sum,precipitation_hours,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant,sunrise,sunset,sunshine_duration',
      past_days: '3',
      forecast_days: '7',
      wind_speed_unit: 'kmh'
    });
    return 'https://api.open-meteo.com/v1/forecast?' + params.toString();
  }

  // Open-Meteo refuses part of a burst of requests (503, or 429 once a
  // visitor has asked for many): the guide asks for every pinned field at
  // once. So download at most four forecasts at a time, and ask again,
  // after a pause, for one that was refused.
  const maxParallelDownloads = 4;
  let activeDownloads = 0;
  const waitingDownloads = [];
  async function downloadForecast(url, timeout) {
    if (activeDownloads >= maxParallelDownloads) await new Promise(resolve => waitingDownloads.push(resolve));
    activeDownloads += 1;
    try {
      for (let attempt = 0; ; attempt += 1) {
        const response = await fetch(url, timeout ? { signal: AbortSignal.timeout(timeout) } : undefined);
        if (![429, 503].includes(response.status) || attempt === 2) return response;
        await new Promise(resolve => setTimeout(resolve, 2000 * (attempt + 1)));
      }
    } finally {
      activeDownloads -= 1;
      waitingDownloads.shift()?.();
    }
  }

  async function fetchOpenMeteoForecast(url, timeout) {
    const response = await downloadForecast(url, timeout);
    if (!response.ok) throw new Error(`Η υπηρεσία πρόγνωσης απάντησε με ${response.status}.`);
    const forecast = await response.json();
    if (!forecast.hourly || !(forecast.daily?.time?.length >= 7)) throw new Error('Η πρόγνωση δεν επέστρεψε τις ημέρες που χρειάζονται.');
    return { forecast, fetchedAt: Date.now() };
  }

  const api = { fetchOpenMeteoForecast, forecastUrl, openMeteoAzimuth, parseFieldConditions, timezone };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.ClimbForecastData = api;
})();
