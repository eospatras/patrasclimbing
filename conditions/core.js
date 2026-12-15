// Shared code of the climbing conditions forecast: the model, the card
// markup and the forecast download. Used by the full page (conditions/index.html)
// and by the guide (conditions/guide.js). Everything is exported on
// window.ClimbConditions.
(function () {
      const scriptUrl = typeof document === 'undefined' ? null : document.currentScript?.src;
      const forecastCacheUrl = scriptUrl ? new URL('forecasts.json', scriptUrl) : null;
      const { fetchOpenMeteoForecast, forecastUrl, openMeteoAzimuth, parseFieldConditions, timezone } = window.ClimbForecastData;
      // Fields come from field-conditions.json (shared with conditions.html),
      // each merged over the file's `defaults`, so every field below has every
      // property. The model reads:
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
      const dayFormatter = new Intl.DateTimeFormat('el-GR', { weekday: 'short', timeZone: timezone });
      const dateFormatter = new Intl.DateTimeFormat('el-GR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: timezone });
      const shortDateFormatter = new Intl.DateTimeFormat('el-GR', { day: 'numeric', month: 'short', timeZone: timezone });
      const number = (value, digits = 0) => Number.isFinite(value) ? Number(value).toFixed(digits).replace('.', ',') : '—';
      // Like number(), but drops trailing zeros: 3 → "3", 1.50 → "1,5".
      const shortNumber = (value, digits = 1) => Number.isFinite(value) ? String(Number(Number(value).toFixed(digits))).replace('.', ',') : '—';
      const hoursText = value => `${shortNumber(value)} ${Number(value.toFixed(1)) === 1 ? 'ώρα' : 'ώρες'}`;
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
      function readStoredRecommendationSettings() {
        let stored = null;
        try { stored = JSON.parse(localStorage.getItem(recommendationStorageKey)); } catch (_) {}
        const settings = Object.fromEntries(Object.entries(recommendationDefaults).map(([key, fallback]) => [key, Number.isFinite(stored?.[key]) ? stored[key] : fallback]));
        const storedOrientations = stored?.orientationBySite && typeof stored.orientationBySite === 'object' ? stored.orientationBySite : {};
        settings.orientationBySite = Object.fromEntries(Object.entries(storedOrientations)
          .filter(([, value]) => Number.isFinite(value?.aspect) && Number.isFinite(value?.exposureHalfAngle)));
        const storedLocations = stored?.locationBySite && typeof stored.locationBySite === 'object' ? stored.locationBySite : {};
        settings.locationBySite = Object.fromEntries(Object.entries(storedLocations)
          .filter(([, value]) => Number.isFinite(value?.latitude) && Number.isFinite(value?.longitude)));
        settings.fieldDryingSpeedBySite = stored?.fieldDryingSpeedBySite && typeof stored.fieldDryingSpeedBySite === 'object' ? stored.fieldDryingSpeedBySite : {};
        const savedProfile = stored?.profile;
        const profile = ['strict', 'balanced', 'flexible', 'custom'].includes(savedProfile) ? savedProfile
          : Object.entries(recommendationDefaults).some(([key, value]) => settings[key] !== value) ? 'custom' : 'balanced';
        return { settings, profile };
      }
      // Weather icons: line drawings on a 24×24 grid, coloured by CSS (.wx-*),
      // so they look the same on every device and match the compass.
      const weatherIconParts = (() => {
        const sun = '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>';
        const cloudPath = 'M7.5 18.5h9.5a3.5 3.5 0 0 0 .4-6.98 5 5 0 0 0-9.6-1.1A4 4 0 0 0 7.5 18.5z';
        const cloud = (dy = 0) => `<path class="wx-cloud" transform="translate(0 ${dy})" d="${cloudPath}"/>`;
        return {
          clear: `<g class="wx-sun">${sun}</g>`,
          partly: `<g class="wx-sun" transform="translate(-1.2 -1.2) scale(.8)">${sun.replace(/\/>/g, ' vector-effect="non-scaling-stroke"/>')}</g><path class="wx-cloud" transform="translate(2.2 3)" d="${cloudPath}"/>`,
          cloudy: cloud(0),
          fog: `${cloud(-3.5)}<path class="wx-fog" d="M4 19h12M8 22h12"/>`,
          drizzle: `${cloud(-3.5)}<path class="wx-precip" d="M9 18.5v.6M13 19.5v.6M17 18.5v.6M11 21.6v.6M15 21.6v.6"/>`,
          rain: `${cloud(-3.5)}<path class="wx-precip" d="M9 18l-1.2 3.5M13 18l-1.2 3.5M17 18l-1.2 3.5"/>`,
          snow: `${cloud(-3.5)}<path class="wx-precip wx-flakes" d="M8.5 19.5h.01M12.5 18.5h.01M16.5 19.5h.01M10.5 22h.01M14.5 22h.01"/>`,
          storm: `${cloud(-3.5)}<path class="wx-bolt" d="M13 16.5l-2.5 3.5h3l-2 3.5"/>`,
          unknown: '<path class="wx-cloud" d="M10 14.5V5a2 2 0 0 1 4 0v9.5a3.5 3.5 0 1 1-4 0z"/><path class="wx-precip" d="M12 9v7"/>'
        };
      })();

      // [icon SVG markup, description] for an Open-Meteo weather code.
      function weatherInfo(code) {
        const icon = kind => `<svg class="wx-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${weatherIconParts[kind]}</svg>`;
        if (code === 0) return [icon('clear'), 'Αίθριος'];
        if (code === 1) return [icon('partly'), 'Κυρίως αίθριος'];
        if (code === 2) return [icon('partly'), 'Μερική συννεφιά'];
        if (code === 3) return [icon('cloudy'), 'Συννεφιά'];
        if (code === 45 || code === 48) return [icon('fog'), 'Ομίχλη'];
        if ([51, 53, 55, 56, 57].includes(code)) return [icon('drizzle'), 'Ψιχάλα'];
        if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return [icon('rain'), 'Βροχή'];
        if ([71, 73, 75, 77, 85, 86].includes(code)) return [icon('snow'), 'Χιόνι'];
        if ([95, 96, 97, 99].includes(code)) return [icon('storm'), 'Καταιγίδα'];
        return [icon('unknown'), 'Μεταβλητός καιρός'];
      }
      function dateAtNoon(isoDate) {
        return new Date(isoDate + 'T12:00:00Z');
      }

      function todayDateString() {
        const parts = new Intl.DateTimeFormat('en', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: timezone }).formatToParts(new Date());
        const part = type => parts.find(item => item.type === type).value;
        return `${part('year')}-${part('month')}-${part('day')}`;
      }

      function cacheKeyForSite(site) {
        return `patras-climbing-conditions-v2:${site.latitude.toFixed(5)}:${site.longitude.toFixed(5)}:${site.aspect}`;
      }

      function compassPoint(radius, degrees) {
        const angle = degrees * Math.PI / 180;
        return { x: 50 + radius * Math.sin(angle), y: 50 - radius * Math.cos(angle) };
      }

      function compassSector(radius, start, end) {
        const from = compassPoint(radius, start);
        const to = compassPoint(radius, end);
        const largeArc = end - start > 180 ? 1 : 0;
        return `M 50 50 L ${from.x} ${from.y} A ${radius} ${radius} 0 ${largeArc} 1 ${to.x} ${to.y} Z`;
      }

      // Compass for a day card, two concentric circles: the inner one shows the
      // face's exposure sector (aspect ± exposureHalfAngle) as a soft wedge; on the
      // outer one an arc marks the direction the wind comes from, coloured by its
      // strength. Arc on the same side as the wedge = wind on the face.
      function compassMarkup(direction, speed, site) {
        const label = compassDirection(direction);
        const intensity = !Number.isFinite(speed) ? 'wind-unknown' : speed <= 10 ? 'wind-calm' : speed <= 20 ? 'wind-moderate' : speed <= 30 ? 'wind-strong' : 'wind-very-strong';
        const speedLabel = Number.isFinite(speed) ? number(speed) : '—';
        const aspectLabel = compassDirection(site.aspect);
        const halfAngle = site.exposureHalfAngle;
        const inner = 31, outer = 44;
        const point = (radius, degrees) => {
          const { x, y } = compassPoint(radius, degrees);
          return `${x.toFixed(1)} ${y.toFixed(1)}`;
        };
        const windArc = Number.isFinite(direction)
          ? `<path class="compass-wind ${intensity}" d="M${point(outer, direction - 22.5)} A${outer} ${outer} 0 0 1 ${point(outer, direction + 22.5)}"/>`
          : '';
        const ticks = [0, 90, 180, 270].map(degrees => `<path class="compass-tick" d="M${point(inner - 4, degrees)} L${point(inner, degrees)}"/>`).join('');
        return `<span class="wind-compass" role="img" aria-label="Εκτιμώμενος άνεμος στο πεδίο από ${label}, μέγιστη ταχύτητα ημέρας ${speedLabel} km/h. Προσανατολισμός όψης ${aspectLabel}· ο τομέας στον εσωτερικό κύκλο δείχνει εύρος έκθεσης ${shortNumber(halfAngle * 2)} μοιρών και το τόξο στον εξωτερικό κύκλο από πού φυσά ο άνεμος."><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="compass-ring compass-outer" cx="50" cy="50" r="${outer}"/>${windArc}<circle class="compass-disc" cx="50" cy="50" r="${inner}"/><path class="compass-face" d="${compassSector(inner, site.aspect - halfAngle, site.aspect + halfAngle)}"/><circle class="compass-ring" cx="50" cy="50" r="${inner}"/>${ticks}<text class="compass-north" x="50" y="${50 - inner + 15}" text-anchor="middle">Β</text></svg><span>${label} · ${speedLabel} km/h</span></span>`;
      }

      function compassDirection(degrees) {
        if (!Number.isFinite(degrees)) return '—';
        return ['Β', 'ΒΒΑ', 'ΒΑ', 'ΑΒΑ', 'Α', 'ΑΝΑ', 'ΝΑ', 'ΝΝΑ', 'Ν', 'ΝΝΔ', 'ΝΔ', 'ΔΝΔ', 'Δ', 'ΔΒΔ', 'ΒΔ', 'ΒΒΔ'][Math.round(degrees / 22.5) % 16];
      }
      // A day's rating. Levels 0–3 are the weather scale the model works in;
      // "Βρεγμένα" is shown instead of "Κακές" when the weather alone would allow
      // climbing but the rock does not. `key` is the cards' data-rating (CSS).
      const ratings = {
        poor: { key: 'poor', level: 0, label: 'Κακές' },
        mixed: { key: 'mixed', level: 1, label: 'Μέτριες' },
        good: { key: 'good', level: 2, label: 'Καλές' },
        excellent: { key: 'excellent', level: 3, label: 'Εξαιρετικές' },
        wet: { key: 'wet', level: 0, label: 'Βρεγμένα' }
      };
      const ratingsByLevel = [ratings.poor, ratings.mixed, ratings.good, ratings.excellent];

      // Notes a day can carry, most important first. The cards show the first
      // one; its tooltip names the rest.
      const dayFlags = [
        // `hint` is both the card tooltip and the flag list in "Πώς υπολογίζονται";
        // keep it in step with weatherFlagKeys. `lowersRating` marks the flags that
        // explain a lower rating; the rest are informational.
        { key: 'wetRock', label: 'Υγρός βράχος', lowersRating: true, hint: 'Ο βράχος δεν έχει στεγνώσει αρκετά από πρόσφατη βροχή και χαμηλώνει τη σύσταση.' },
        { key: 'rainAtFace', label: 'Πιθανή βροχή', hint: 'Βροχή που φτάνει στο πεδίο: πιθανότητα ≥50% σε τουλάχιστον 2 ώρες ημέρας ή ≥0,5 mm συνολικά.' },
        { key: 'windOnFace', label: 'Άνεμος στην όψη', hint: 'Άνεμος που φυσά προς την όψη πάνω από 25 km/h σε τουλάχιστον 2 ώρες, ή ριπή πάνω από 40 km/h.' },
        { key: 'wind', label: 'Άνεμος', hint: 'Άνεμος στο πεδίο πάνω από 30 km/h σε τουλάχιστον 2 ώρες, ή ριπή πάνω από 45 km/h.' },
        { key: 'cold', label: 'Κρύο', hint: 'Αισθητή θερμοκρασία κάτω από 8°C σε τουλάχιστον 3 ώρες ημέρας.' },
        { key: 'hot', label: 'Ζέστη', hint: 'Αισθητή πάνω από 30°C, ή από 27°C με ήλιο στην όψη, σε τουλάχιστον 3 ώρες ημέρας.' },
        { key: 'sunHeat', label: 'Ήλιος / ζέστη', lowersRating: true, hint: 'Ο ήλιος στην όψη ζεσταίνει πολύ τον βράχο· χωρίς αυτόν η σύσταση θα ήταν υψηλότερη.' },
        { key: 'lowSun', label: 'Λίγος άμεσος ήλιος', lowersRating: true, hint: 'Νότια όψη τον χειμώνα με λιγότερες από 2 ώρες άμεσου ήλιου σε δροσερό παράθυρο· χωρίς αυτό η σύσταση θα ήταν υψηλότερη.' },
        { key: 'humidity', label: 'Αίσθηση υγρασίας', lowersRating: true, hint: 'Η υγρή αίσθηση στα πιασίματα κόβει ώρες από τα υψηλότερα επίπεδα· χωρίς αυτήν η σύσταση θα ήταν υψηλότερη.' },
        { key: 'rainInArea', label: 'Βροχή στην περιοχή', hint: 'Βρέχει στην περιοχή, αλλά το πεδίο είναι προστατευμένο και φτάνει λίγη βροχή στον βράχο.' }
      ];

      // What an hour must meet for each level, at the default settings.
      // This is the only place the limits are written: the rating, the slider
      // markers, the "Τώρα" sentences and the table in "Πώς υπολογίζονται"
      // all read them through the model's effectiveLimits().
      // - minFeels/maxFeels: apparent temperature, °C (level 1 = the cold/heat sliders' default);
      // - maxRainChance: % reaching the face (inclusive only for level 3); maxRain: mm per hour;
      // - maxWind/maxGust: km/h at the field; maxSunLoad: see sunLoadAt;
      // - extraHours: hours beyond the "Συνεχόμενες ώρες" setting.
      const levelLimits = {
        3: { minFeels: 12, maxFeels: 24, maxRainChance: 10, maxRainChanceInclusive: true, maxRain: 0, maxWind: 20, maxGust: 30, maxSunLoad: 0.35, maxHoldHumidity: 65, extraHours: 1 },
        2: { minFeels: 8, maxFeels: 27, maxRainChance: 40, maxRainChanceInclusive: false, maxRain: 0.1, maxWind: 30, maxGust: 45, maxSunLoad: 0.65, maxHoldHumidity: 80, extraHours: 0 },
        1: { minFeels: 5, maxFeels: 30, maxRainChance: 60, maxRainChanceInclusive: false, maxRain: 0.4, maxWind: 40, maxGust: 55, maxSunLoad: Infinity, maxHoldHumidity: Infinity, extraHours: 0 }
      };

      // Sun load of one hour, 0–1: sun on the face (full from 200 W/m²) × warmth
      // (none below sunWarmthStartC, full sunWarmthRangeC higher) × lack of cooling wind.
      // An hour is too hot for a level when its load reaches that level's maxSunLoad.
      const sunWarmthStartC = 15;
      const sunWarmthRangeC = 7;

      // Air temperature from which an hour of full sun in calm air reaches maxSunLoad.
      function sunLimitTemperature(maxSunLoad) {
        return maxSunLoad < 1 ? sunWarmthStartC + sunWarmthRangeC * maxSunLoad : Infinity;
      }

      // Rock moisture model: one hourly series drives both the "Βρεγμένα" card
      // and the rating, so the two can never disagree.
      const rockMoistureThresholds = { nearlyDry: 0.2, drying: 0.65, wet: 1.5 };
      const rockWettingPerMm = 1.4;
      // Rain on a dry cliff mostly runs off; only rain on consecutive meaningful
      // rain days soaks in fully (see rockMoistureSeries).
      const singleRainDayFactor = 0.2;
      const meaningfulRainDayMm = 2;

      function rockLevelLimit(moisture) {
        if (!Number.isFinite(moisture) || moisture < rockMoistureThresholds.nearlyDry) return 3;
        if (moisture < rockMoistureThresholds.drying) return 2;
        if (moisture < rockMoistureThresholds.wet) return 1;
        return 0;
      }

      const rockStates = [
        { label: 'Υγρός', tone: 'wet' },
        { label: 'Στεγνώνει', tone: 'drying' },
        { label: 'Σχεδόν στεγνός', tone: 'nearly-dry' },
        { label: 'Στεγνός', tone: 'dry' }
      ];

      function rockState(moisture) {
        return rockStates[rockLevelLimit(moisture)];
      }

      function rockStateText(state) {
        return state.from ? `${state.label} από ${state.from}` : state.label;
      }

      // The "Βράχος" line of a day: the rock's state in the climbing hours, plus
      // how the holds feel in those same hours. Only the two ends are shown:
      // "υγρή αίσθηση" (colours the line like "Στεγνώνει") and, on dry or nearly
      // dry rock, "ξηρή αίσθηση". "Μέτρια" covers about a third of all days and
      // would be noise; on wet rock the water says it all.
      function rockLine(rock, humidityFeel) {
        const humid = humidityFeel?.label === 'Υγρή' && rock.level > 0;
        const dry = humidityFeel?.label === 'Ξηρή' && rock.level >= 2;
        return {
          text: rockStateText(rock) + (humid ? ' · υγρή αίσθηση' : dry ? ' · ξηρή αίσθηση' : ''),
          tone: humid && rock.level >= 2 ? 'drying' : rock.tone
        };
      }

      // Evaporation from the rock, per hour (share of moisture lost = 1 − e^−rate):
      // - sun on the face dries even in humid air;
      // - the air dries in proportion to its vapour pressure deficit (how far
      //   from saturation it is), and wind multiplies that effect.
      // Tuned so a typical 24 h cycle (day 15°C / 65%, night 10°C / 85%,
      // 10 km/h) dries as much as the earlier temperature-and-wind version:
      // the overall pace is unchanged until calibrated against field days;
      // only dry air now dries faster and humid air slower.
      const vapourDryingPerKpa = 0.065;
      const fallbackVpdKpa = 0.4;
      // Dew: on a calm, sunless hour within 1°C of the dew point the rock takes
      // up a little moisture, but dew alone never makes it worse than "Σχεδόν στεγνός".
      // Rock warming in full sun on the face, calm air (°C); used for hold humidity.
      const rockSunWarmingC = 8;
      const dewSpreadC = 1;
      const dewPerHour = 0.02;
      const dewMoistureCap = 0.4;

      function saturationVapourPressure(temperature) {
        return 0.6108 * Math.exp(17.27 * temperature / (temperature + 237.3)); // kPa
      }

      function vapourPressureDeficit(temperature, dewPoint) {
        if (!Number.isFinite(temperature) || !Number.isFinite(dewPoint)) return NaN;
        return Math.max(0, saturationVapourPressure(temperature) - saturationVapourPressure(Math.min(dewPoint, temperature)));
      }

      // ---- Conditions model ----
      // Everything the panel says about a field's conditions is computed here.
      // createConditionsModel works only on its arguments — no page state, no
      // DOM — so the same forecast, field and settings always give the same
      // answer, and several fields could be rated side by side.
      //   forecast: the Open-Meteo response for the field (may be missing before
      //             the first download; then only the settings-based functions work);
      //   site:     an entry of `sites`;
      //   settings: recommendation settings (read only; pass a copy).
      // Model functions take indexes into forecast.hourly / forecast.daily.
      function createConditionsModel(forecast, site, settings) {
        let rockSeries = null;
        const hourly = forecast?.hourly;

        function currentFieldDryingSpeed() {
          const value = settings.fieldDryingSpeedBySite?.[site.id];
          return Number.isFinite(value) ? Math.max(50, Math.min(150, value)) : 100;
        }

        function windExposureAtSpeed(direction, regionalSpeed) {
          const localWind = site.windScale;
          if (!Number.isFinite(direction) || (Number.isFinite(regionalSpeed) && regionalSpeed < 5)) {
            return { sector: 'unknown', factor: localWind };
          }
          const difference = Math.abs(((direction - site.aspect + 540) % 360) - 180);
          let directionFactor;
          if (difference <= 45) directionFactor = 1.2;
          else if (difference <= 75) directionFactor = 1.2 - (difference - 45) / 30 * 0.2;
          else if (difference <= 120) directionFactor = 1;
          else if (difference <= 150) directionFactor = 1 - (difference - 120) / 30 * 0.8;
          else directionFactor = 0.2;
          return {
            sector: difference <= site.exposureHalfAngle ? 'exposed' : difference >= 150 ? 'lee' : 'cross',
            factor: directionFactor * localWind
          };
        }

        // Weather notes for a day, independent of the rock and of the rating:
        // the keys of dayFlags that apply.
        function weatherFlagKeys(dayIndex) {
          const hourly = forecast.hourly;
          const indexes = daylightHourlyIndexes(dayIndex);
          // Rain: "at the face" uses the field's rain exposure, like the rating;
          // "in the area" is the raw regional forecast, shown only for sheltered fields.
          const rainFlagHours = 2, rainFlagChance = 50, rainFlagTotal = 0.5;
          const faceRainHours = indexes.filter(index => exposedRainProbability(hourly.precipitation_probability[index]) >= rainFlagChance).length;
          const faceRainTotal = indexes.reduce((sum, index) => sum + exposedRainAmount(hourly.precipitation[index] || 0), 0);
          const areaRainHours = indexes.filter(index => hourly.precipitation_probability[index] >= rainFlagChance).length;
          const areaRainTotal = indexes.reduce((sum, index) => sum + (hourly.precipitation[index] || 0), 0);
          const rainAtFace = faceRainHours >= rainFlagHours || faceRainTotal >= rainFlagTotal;
          const rainInArea = areaRainHours >= rainFlagHours || areaRainTotal >= rainFlagTotal;
          // Wind: every note uses the estimated wind at the field. These are warnings,
          // not limits: they fire near the Καλές limits, so a day can be rated Καλές
          // and still be noted as windy.
          const fieldWinds = indexes.map(fieldWindAt);
          const windsOverLimit = fieldWinds.filter(wind => wind.speed > 30).length;
          const gustsOverLimit = fieldWinds.some(wind => wind.gust > 45);
          const exposedWindHours = fieldWinds.filter(wind => wind.sector === 'exposed' && wind.speed > 25).length;
          const gustsOnFace = fieldWinds.some(wind => wind.sector === 'exposed' && wind.gust > 40);
          const coldHours = indexes.filter(index => hourly.apparent_temperature[index] < 8).length;
          const hotHours = indexes.filter(index => hourly.apparent_temperature[index] > 30 || (hourly.apparent_temperature[index] >= 27 && surfaceIrradiance(index) >= 200)).length;
          const windOnFace = exposedWindHours >= 2 || gustsOnFace;
          return [
            rainAtFace && 'rainAtFace',
            !rainAtFace && rainInArea && 'rainInArea',
            windOnFace && 'windOnFace',
            !windOnFace && (windsOverLimit >= 2 || gustsOverLimit) && 'wind',
            coldHours >= 3 && 'cold',
            hotHours >= 3 && 'hot'
          ].filter(Boolean);
        }

        function surfaceIrradiance(hourlyIndex) {
          const hour = Number(forecast.hourly.time[hourlyIndex].slice(11, 13));
          const month = Number(forecast.hourly.time[hourlyIndex].slice(5, 7));
          if (site.summerShadeAfter && month >= 6 && month <= 8 && hour >= site.summerShadeAfter) return 0;
          return forecast.hourly.global_tilted_irradiance[hourlyIndex] || 0;
        }

        function exposedRainAmount(amount) {
          return amount * site.rainExposure;
        }

        // Hours in a row a day needs for the lower levels: the setting, shortened
        // on days too short for it.
        function minWindowHoursFor(date) {
          const setting = settings.minWindowHours;
          return forecast?.daily ? Math.min(setting, maxWindowHoursForDate(date)) : setting;
        }

        // The limits after the user's sliders, for the given day: { 1: {...}, 2: {...}, 3: {...} },
        // same fields as levelLimits plus `level` and `minHours`.
        function effectiveLimits(date) {
          const coldShift = settings.minFeelsOK - levelLimits[1].minFeels;
          const heatShift = settings.maxFeelsOK - levelLimits[1].maxFeels;
          const rain = settings.rainTolerance / 100;
          const sun = settings.sunSensitivity / 100;
          const humidity = settings.humiditySensitivity / 100;
          const hours = minWindowHoursFor(date);
          return Object.fromEntries([1, 2, 3].map(level => {
            const base = levelLimits[level];
            return [level, {
              ...base,
              level,
              minFeels: base.minFeels + coldShift,
              maxFeels: base.maxFeels + heatShift,
              maxRainChance: base.maxRainChance * rain,
              maxRain: base.maxRain * rain,
              maxWind: base.maxWind * settings.windTolerance / 100,
              maxGust: base.maxGust * settings.gustTolerance / 100,
              maxSunLoad: sun > 0 ? base.maxSunLoad / sun : Infinity,
              // Sensitivity stretches the distance from the neutral score 50.
              maxHoldHumidity: humidity > 0 ? 50 + (base.maxHoldHumidity - 50) / humidity : Infinity,
              minHours: hours + base.extraHours
            }];
          }));
        }

        function sunLoadAt(index) {
          const clamp = value => Math.max(0, Math.min(1, value));
          const temperature = forecast.hourly.temperature_2m[index];
          const warmth = Number.isFinite(temperature) ? clamp((temperature - sunWarmthStartC) / sunWarmthRangeC) : 0;
          return clamp(surfaceIrradiance(index) / 200) * warmth * sunLoadWindFactor(fieldWindAt(index).speed);
        }

        // Share of the sun load that remains with this wind at the field (1 = calm).
        function sunLoadWindFactor(fieldWind) {
          if (!Number.isFinite(fieldWind)) return 0;
          const clamp = value => Math.max(0, Math.min(1, value));
          return clamp((18 - fieldWind) / 12) * (1 - 0.45 * clamp(fieldWind / 15) * settings.windBreezeBenefit / 100);
        }

        function fieldWindAt(index) {
          const hourly = forecast.hourly;
          const speed = hourly.wind_speed_10m[index];
          const gust = hourly.wind_gusts_10m[index];
          const exposure = windExposureAtSpeed(hourly.wind_direction_10m[index], speed);
          return {
            speed: Number.isFinite(speed) ? speed * exposure.factor : NaN,
            gust: Number.isFinite(gust) ? gust * exposure.factor : NaN,
            sector: exposure.sector
          };
        }

        // Chance that rain reaches the face: sheltered fields scale it down,
        // otherwise a 90% shower would rule out a dry cave.
        function exposedRainProbability(probability) {
          return probability * site.rainExposure;
        }

        // Everything shown for a day: { rating, weatherRating (ratings entries),
        // wet, rockLimited (the rock lowered the rating), flags (dayFlags entries,
        // most important first), humidityFeel ({ score, label }
        // over humidityIndexes: the window, or daylight without one), windowRun,
        // windowMin/windowMax (°C), climbingRock, recentRain }.
        // Sun warms the rock above the air, so the air right at the holds is
        // drier than the forecast's: estimate the rock temperature (air + up to
        // rockSunWarmingC in full sun, less with wind) and take the relative
        // humidity the dew point gives at that temperature.
        const holdHumidityCache = new Map();
        function holdHumidityAt(index) {
          if (!holdHumidityCache.has(index)) holdHumidityCache.set(index, computeHoldHumidity(index));
          return holdHumidityCache.get(index);
        }
        function computeHoldHumidity(index) {
          const clamp = value => Math.max(0, Math.min(1, value));
          const temperature = hourly.temperature_2m[index];
          const dewPoint = hourly.dew_point_2m[index];
          if (!Number.isFinite(temperature) || !Number.isFinite(dewPoint)) return NaN;
          const wind = fieldWindAt(index).speed;
          const calm = 1 - 0.5 * clamp((Number.isFinite(wind) ? wind : 0) / 20);
          const rockTemperature = temperature + rockSunWarmingC * clamp(surfaceIrradiance(index) / 800) * calm;
          const surfaceHumidity = 100 * saturationVapourPressure(Math.min(dewPoint, rockTemperature)) / saturationVapourPressure(rockTemperature);
          return humidityScore(surfaceHumidity, dewPoint, wind, hourly.wind_direction_10m[index]);
        }

        // Mean hold humidity over the given hours: { score, label }.
        function holdHumidityFeel(indexes) {
          const scores = indexes.map(holdHumidityAt).filter(Number.isFinite);
          const score = scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length) : NaN;
          return { score, label: humidityFeelLabel(score) };
        }

        function dayEvaluation(dayIndex) {
          const rockMoisture = rockMoistureSeries();
          const weather = evaluateDayConditions(dayIndex, null);
          const result = evaluateDayConditions(dayIndex, rockMoisture);
          const rockLimited = result.ratingLevel < weather.ratingLevel;
          const wet = rockLimited && result.ratingLevel === 0;
          const daylightIndexes = daylightHourlyIndexes(dayIndex);
          // Hold humidity for the climbing window, or the whole daylight when there is none.
          const humidityIndexes = result.windowRun.length ? result.windowRun : daylightIndexes;
          const humidityFeel = holdHumidityFeel(humidityIndexes);
          // Hold humidity is shown on the "Βράχος" line (rockLine); as a note it
          // appears only when it lowered the rating (result.adjustments).
          const flagKeys = new Set([...weatherFlagKeys(dayIndex), ...result.adjustments, rockLimited && 'wetRock']);
          const flags = dayFlags.filter(flag => flagKeys.has(flag.key));
          const referenceIndex = result.windowRun[0] ?? weather.windowRun[0] ?? daylightIndexes[0];
          return {
            rating: wet ? ratings.wet : ratingsByLevel[result.ratingLevel],
            weatherRating: ratingsByLevel[weather.ratingLevel],
            wet,
            rockLimited,
            flags,
          humidityFeel,
          humidityIndexes,
            windowRun: result.windowRun,
            windowMin: result.windowMin,
            windowMax: result.windowMax,
            // With no window left, show the rock during the hours the weather alone would allow.
            climbingRock: climbingRockState(rockMoisture, result.windowRun.length ? result.windowRun : weather.windowRun, daylightIndexes),
            recentRain: recentRainBefore(referenceIndex)
          };
        }

        // The rating level (0–3) and its window for one day.
        // rockMoisture: the hourly series from rockMoistureSeries(), or null to rate on weather alone.
        // adjustments: keys of dayFlags for the corrections that lowered the level.
        function evaluateDayConditions(dayIndex, rockMoisture) {
          const hourly = forecast.hourly;
          const date = forecast.daily.time[dayIndex];
          const indexes = daylightHourlyIndexes(dayIndex);
          const longestRunIndexes = predicate => {
            let current = [];
            let longest = [];
            indexes.forEach(index => {
              if (predicate(index)) {
                current.push(index);
                if (current.length > longest.length) longest = [...current];
              } else {
                current = [];
              }
            });
            return longest;
          };
          const limitsByLevel = effectiveLimits(date);
          const usable = (index, limits) => {
            const feels = hourly.apparent_temperature[index];
            const wind = fieldWindAt(index);
            const gust = Number.isFinite(wind.gust) ? wind.gust : 0;
            const chance = exposedRainProbability(hourly.precipitation_probability[index]);
            const chanceOkay = limits.maxRainChanceInclusive ? chance <= limits.maxRainChance : chance < limits.maxRainChance;
            const rockOkay = !rockMoisture || rockLevelLimit(rockMoisture[index]) >= limits.level;
            return rockOkay && feels >= limits.minFeels && feels <= limits.maxFeels && chanceOkay &&
              exposedRainAmount(hourly.precipitation[index] || 0) <= limits.maxRain &&
              wind.speed <= limits.maxWind && gust <= limits.maxGust;
          };
          // Sun is judged hour by hour, like temperature and wind: an hour with
          // strong sun on the face in warm, still air is too hot for the higher levels.
          const sunOkay = (index, limits) => sunLoadAt(index) < limits.maxSunLoad;
          // Hold humidity likewise: a humid hour (sea air, shade near the dew
          // point) does not count for the higher levels, even on dry rock.
          const humidityOkay = (index, limits) => !(holdHumidityAt(index) >= limits.maxHoldHumidity);
          const runsFor = (checkSun, checkHumidity) => [1, 2, 3].reduce((runs, level) => {
            const limits = limitsByLevel[level];
            return {
              ...runs,
              [level]: longestRunIndexes(index => usable(index, limits) &&
                (!checkSun || sunOkay(index, limits)) && (!checkHumidity || humidityOkay(index, limits)))
            };
          }, {});
          const month = Number(date.slice(5, 7));
          const coolSeason = month <= 3 || month >= 10;
          const levelFromRuns = runs => [3, 2, 1].find(level => runs[level].length >= limitsByLevel[level].minHours) ?? 0;
          const runs = runsFor(true, true);
          let ratingLevel = levelFromRuns(runs);
          const sunLimited = levelFromRuns(runsFor(false, true)) > ratingLevel;
          const humidityLimited = levelFromRuns(runsFor(true, false)) > ratingLevel;
          const runForLevel = level => runs[level] || [];
          const coolSeasonSouthernFace = coolSeason && site.aspect >= 135 && site.aspect <= 225;
          const directSunHoursInExcellentWindow = runs[3].filter(index => surfaceIrradiance(index) >= 120).length;
          // Winter sun matters for warmth: a window that is already mild needs none.
          const coolExcellentWindow = meanOf(runs[3], 'temperature_2m') < 15;
          const directSunRequirementFailed = ratingLevel === 3 && coolSeasonSouthernFace && coolExcellentWindow && directSunHoursInExcellentWindow < 2;
          if (directSunRequirementFailed) ratingLevel = 2;
          const windowRun = runForLevel(ratingLevel);
          const windowTemperatures = windowRun.map(index => hourly.temperature_2m[index]).filter(Number.isFinite);
          const windowMin = windowTemperatures.length ? Math.min(...windowTemperatures) : NaN;
          const windowMax = windowTemperatures.length ? Math.max(...windowTemperatures) : NaN;
          const adjustments = [
            directSunRequirementFailed && 'lowSun',
            sunLimited && 'sunHeat',
            humidityLimited && 'humidity'
          ].filter(Boolean);
          return { ratingLevel, adjustments, windowMin, windowMax, windowRun };
        }

        // Rock state for the hours that matter: the wettest hour of the given
        // window, or, with no window at all, the driest the rock gets in daylight.
        // `from` is the first daylight hour the rock reaches that state, when it
        // is not dry enough from sunrise.
        function climbingRockState(rockMoisture, windowRun, daylightIndexes) {
          const levelAt = index => rockLevelLimit(rockMoisture[index]);
          if (!daylightIndexes.length) return { ...rockStates[3], level: 3, from: null };
          const level = windowRun.length
            ? Math.min(...windowRun.map(levelAt))
            : Math.max(...daylightIndexes.map(levelAt));
          const firstIndex = daylightIndexes.find(index => levelAt(index) >= level);
          const from = firstIndex !== undefined && firstIndex !== daylightIndexes[0] ? forecast.hourly.time[firstIndex].slice(11, 16) : null;
          return { ...rockStates[level], level, from };
        }

        function rockWettingScale() {
          return rockWettingPerMm * site.wettingScale * settings.rockSensitivity / 100;
        }

        function hourlyRockDryingRate(irradiance, vpdKpa, fieldWind) {
          const scale = site.dryingScale * currentFieldDryingSpeed() / 100;
          const sun = irradiance > 20 ? 0.035 + Math.min(irradiance, 800) / 800 * 0.065 : 0;
          const wind = Number.isFinite(fieldWind) ? Math.min(Math.max(0, fieldWind), 40) : 0;
          const vpd = Number.isFinite(vpdKpa) ? vpdKpa : fallbackVpdKpa;
          const air = vapourDryingPerKpa * vpd * (1 + wind / 20);
          return (sun + air) * scale;
        }

        // One continuous hourly series over the whole forecast (indexed like
        // forecast.hourly), so a day's rock state always follows on from the
        // previous evening. Computed once per model, on first use.
        function rockMoistureSeries() {
          rockSeries ??= computeRockMoistureSeries();
          return rockSeries;
        }

        function computeRockMoistureSeries() {
          const hourly = forecast.hourly;
          const rainByDate = new Map();
          hourly.time.forEach((time, index) => {
            const day = time.slice(0, 10);
            rainByDate.set(day, (rainByDate.get(day) || 0) + exposedRainAmount(hourly.precipitation[index] || 0));
          });
          const meaningful = day => (rainByDate.get(day) || 0) >= meaningfulRainDayMm;
          const shiftDay = (day, offset) => new Date(Date.parse(`${day}T12:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
          // Rain soaks in fully only when the rock was already wetted by a
          // meaningful rain day within the previous two days.
          const soakFactor = day => meaningful(day) && (meaningful(shiftDay(day, -1)) || meaningful(shiftDay(day, -2))) ? 1 : singleRainDayFactor;
          const baseWetting = rockWettingScale();
          let moisture = 0;
          return hourly.time.map((time, index) => {
            moisture += Math.max(0, exposedRainAmount(hourly.precipitation[index] || 0)) * baseWetting * soakFactor(time.slice(0, 10));
            const irradiance = surfaceIrradiance(index);
            const temperature = hourly.temperature_2m[index];
            const dewPoint = hourly.dew_point_2m[index];
            if (irradiance <= 20 && Number.isFinite(temperature) && Number.isFinite(dewPoint) && temperature - dewPoint <= dewSpreadC) {
              moisture = Math.max(moisture, Math.min(dewMoistureCap, moisture + dewPerHour));
            }
            moisture *= Math.exp(-hourlyRockDryingRate(irradiance, vapourPressureDeficit(temperature, dewPoint), fieldWindAt(index).speed));
            return moisture;
          });
        }

        function recentRainBefore(referenceIndex) {
          const hourly = forecast.hourly;
          if (!Number.isInteger(referenceIndex)) return { rain24: 0, rain48: 0, rain72: 0 };
          const referenceTime = Date.parse(`${hourly.time[referenceIndex]}:00Z`);
          const rainForHours = hours => hourly.time.reduce((sum, time, index) => {
            const timestamp = Date.parse(`${time}:00Z`);
            return timestamp >= referenceTime - hours * 3600000 && timestamp < referenceTime
              ? sum + exposedRainAmount(hourly.precipitation[index] || 0)
              : sum;
          }, 0);
          return { rain24: rainForHours(24), rain48: rainForHours(48), rain72: rainForHours(72) };
        }

        // Climbing window in whole hours (the forecast is hourly): from the first
        // hour to one hour after the last, but not past sunset rounded to the
        // nearest hour. Null when the day has no window.
        function windowTimes(windowRun, dayIndex) {
          if (!windowRun.length) return null;
          const hourOf = time => Number(time.slice(11, 13)) + Number(time.slice(14, 16)) / 60;
          const startHour = Math.round(hourOf(forecast.hourly.time[windowRun[0]]));
          const lastHour = Math.round(hourOf(forecast.hourly.time[windowRun[windowRun.length - 1]]));
          const endHour = Math.max(startHour + 1, Math.min(lastHour + 1, Math.round(hourOf(forecast.daily.sunset[dayIndex]))));
          const clock = hour => `${String(hour).padStart(2, '0')}:00`;
          return { start: startHour * 60, end: endHour * 60, text: `${clock(startHour)}–${clock(endHour)}` };
        }

        function meanOf(indexes, key) {
          const values = indexes.map(index => forecast.hourly[key][index]).filter(Number.isFinite);
          return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : NaN;
        }

        function daylightTemperatureRange(dayIndex) {
          const indexes = daylightHourlyIndexes(dayIndex);
          const temperatures = indexes.map(index => forecast.hourly.temperature_2m[index]).filter(Number.isFinite);
          const feels = indexes.map(index => forecast.hourly.apparent_temperature[index]).filter(Number.isFinite);
          return {
            high: temperatures.length ? Math.max(...temperatures) : NaN,
            low: temperatures.length ? Math.min(...temperatures) : NaN,
            feelsHigh: feels.length ? Math.max(...feels) : NaN
          };
        }

        function selectedHourlyIndexes(date) {
          return forecast.hourly.time.map((time, index) => time.slice(0, 10) === date ? index : -1).filter(index => index >= 0);
        }

        // Hours of the day (each hourly value stands for the hour that starts at
        // it) that are at least half in daylight.
        function daylightHourlyIndexes(dayIndex) {
          const date = forecast.daily.time[dayIndex];
          const hourOf = time => Number(time.slice(11, 13)) + Number(time.slice(14, 16)) / 60;
          const sunrise = hourOf(forecast.daily.sunrise[dayIndex]);
          const sunset = hourOf(forecast.daily.sunset[dayIndex]);
          return selectedHourlyIndexes(date).filter(index => {
            const hour = hourOf(forecast.hourly.time[index]);
            return hour >= sunrise - 0.5 && hour + 1 <= sunset + 0.5;
          });
        }

        function maxWindowHoursForDate(date) {
          if (!forecast?.daily) return 6;
          const dayIndex = forecast.daily.time.indexOf(date);
          if (dayIndex < 0) return 6;
          const minutes = value => {
            const [hours, mins] = value.slice(11, 16).split(':').map(Number);
            return hours * 60 + mins;
          };
          const daylightHours = (minutes(forecast.daily.sunset[dayIndex]) - minutes(forecast.daily.sunrise[dayIndex])) / 60;
          return Math.max(1, Math.min(6, Math.floor(daylightHours - 2)));
        }

        function peakWindForDay(dayIndex) {
          const indexes = daylightHourlyIndexes(dayIndex);
          let peakIndex = -1;
          let peakFieldSpeed = -Infinity;
          indexes.forEach(index => {
            const fieldSpeed = fieldWindAt(index).speed;
            if (Number.isFinite(fieldSpeed) && fieldSpeed > peakFieldSpeed) {
              peakIndex = index;
              peakFieldSpeed = fieldSpeed;
            }
          });
          return peakIndex < 0 ? { speed: NaN, direction: NaN } : {
            speed: peakFieldSpeed,
            regionalSpeed: forecast.hourly.wind_speed_10m[peakIndex],
            direction: forecast.hourly.wind_direction_10m[peakIndex]
          };
        }

        return { dayEvaluation, effectiveLimits, minWindowHoursFor, maxWindowHoursForDate, currentFieldDryingSpeed, rockWettingScale, hourlyRockDryingRate, sunLoadWindFactor, windowTimes, meanOf, daylightTemperatureRange, selectedHourlyIndexes, daylightHourlyIndexes, peakWindForDay, fieldWindAt, surfaceIrradiance, exposedRainAmount, exposedRainProbability, windExposureAtSpeed, sunLoadAt };
      }
      // Hover explanations for each part of a day card, as attribute-safe text.
      function cardTips({ site, date, description, evaluation, rock, climbWindow, wind, windLabel, dayFeelsHigh, dayLow }) {
        const levelWord = evaluation.rating.label;
        const otherFlags = evaluation.flags.slice(evaluation.wet ? 0 : 1).map(flag => flag.label);
        const feel = evaluation.humidityFeel;
        const tips = {
          name: `${dateFormatter.format(dateAtNoon(date))}. Πάτα την κάρτα για τις λεπτομέρειες της ημέρας.`,
          weather: `Καιρός ημέρας στην περιοχή: ${description}.`,
          compass: `Άνεμος στο πεδίο: έως ${number(wind.speed)} km/h από ${windLabel}. Ο πράσινος τομέας είναι η όψη (${compassDirection(site.aspect)}, ±${shortNumber(site.exposureHalfAngle)}°)· το τόξο δείχνει από πού φυσά, και το χρώμα του την ένταση. Αν το τόξο πέφτει πάνω στον τομέα, ο άνεμος φυσά προς την όψη.`,
          rating: evaluation.wet
            ? `Βρεγμένα: ο βράχος είναι υγρός. Μόνο με βάση τον καιρό η μέρα θα έβγαινε ${evaluation.weatherRating.label}.`
            : evaluation.rating.level === 0
              ? 'Κακές: καμία συνεχόμενη περίοδος της ημέρας δεν φτάνει ούτε για Μέτριες.'
              : `Σύσταση: ${levelWord}, το καλύτερο επίπεδο για το οποίο η μέρα έχει αρκετές συνεχόμενες κατάλληλες ώρες (θερμοκρασία, βροχή, άνεμος, ήλιος, υγρασία και βράχος).`,
          window: climbWindow
            ? `Παράθυρο αναρρίχησης: οι συνεχόμενες ώρες ${climbWindow.text} που δίνουν τη σύσταση «${levelWord}».`
            : 'Δεν υπάρχουν αρκετές συνεχόμενες κατάλληλες ώρες για καμία σύσταση.',
          note: evaluation.wet
            ? `Η σύσταση που θα έδινε ο καιρός αν ο βράχος ήταν στεγνός.${otherFlags.length ? ' Επίσης: ' + otherFlags.join(', ') + '.' : ''}`
            : `${evaluation.flags[0]?.hint || ''}${otherFlags.length ? ' Επίσης: ' + otherFlags.join(', ') + '.' : ''}`,
          feels: `Μέγιστη αισθητή θερμοκρασία στις ώρες ημέρας: ${number(dayFeelsHigh)}°C.`,
          low: `Ελάχιστη θερμοκρασία ημέρας: ${number(dayLow)}°C.`,
          rock: `Βράχος στις ώρες αναρρίχησης: εκτίμηση από την πρόσφατη βροχή και το στέγνωμα (ήλιος, αέρας, υγρασία).`
            + (Number.isFinite(feel?.score) ? ` Αίσθηση υγρασίας στα πιασίματα: ${feel.label} (δείκτης ${feel.score}).` : '')
        };
        const attr = text => String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
        return Object.fromEntries(Object.entries(tips).map(([key, text]) => [key, attr(text)]));
      }
      // How damp the air feels on the holds, 0–100: relative humidity (at the
      // rock surface, see holdHumidityAt) 40% and dew point 60%; south-westerly
      // (sea) winds raise it, any wind lowers it. Labels: see humidityFeelLabel.
      function humidityScore(relativeHumidity, dewPoint, windSpeed, windDirection) {
        if (!Number.isFinite(relativeHumidity) || !Number.isFinite(dewPoint)) return NaN;
        const clamp = value => Math.max(0, Math.min(1, value));
        const dewPointScore = clamp((dewPoint + 5) / 25) * 100;
        let score = relativeHumidity * 0.4 + dewPointScore * 0.6;
        if (Number.isFinite(windSpeed)) {
          const windStrength = clamp(windSpeed / 20);
          if (Number.isFinite(windDirection)) {
            // Sea air from the Gulf: strongest from S–SW (peak SSW, 202.5°),
            // driest from N–NE; S and SW count the same.
            const moistSource = Math.cos((windDirection - 202.5) * Math.PI / 180);
            score += moistSource * 14 * windStrength;
          }
          // Moving air only dries the feel when the air mass itself is dry;
          // a humid southerly (dew point ≥12°C) does not.
          score -= 7 * clamp(windSpeed / 25) * clamp((12 - dewPoint) / 12);
        }
        return Math.max(0, Math.min(100, Math.round(score)));
      }

      const humidityFeelBands = { dry: 35, humid: 65 };

      function humidityFeelLabel(score) {
        if (!Number.isFinite(score)) return 'Ανεπαρκή δεδομένα';
        return score < humidityFeelBands.dry ? 'Ξηρή' : score < humidityFeelBands.humid ? 'Μέτρια' : 'Υγρή';
      }
      function readForecastCache(cacheKey) {
        try {
          const cached = JSON.parse(localStorage.getItem(cacheKey));
          if (cached && (Number.isFinite(cached.lastAttemptAt) || (cached.forecast && Number.isFinite(cached.fetchedAt)))) return cached;
        } catch (_) {}
        return null;
      }

      function writeForecastCache(cacheKey, value) {
        try { localStorage.setItem(cacheKey, JSON.stringify(value)); } catch (_) {}
      }

      // One floating tooltip for the [data-tip] parts of the cards inside
      // `container`, shown on hover only (devices with a mouse). It lives on
      // <body> so a scrolling strip does not clip it. Call once per container.
      let cardTip = null;
      function attachCardTips(container) {
        if (!window.matchMedia('(hover: hover)').matches) return;
        if (!cardTip) {
          cardTip = document.createElement('div');
          cardTip.className = 'card-tip';
          cardTip.setAttribute('role', 'tooltip');
          cardTip.hidden = true;
          document.body.append(cardTip);
        }
        const tip = cardTip;
        const hide = () => { tip.hidden = true; };
        container.addEventListener('mouseover', event => {
          const target = event.target.closest('[data-tip]');
          if (!target || !container.contains(target)) return hide();
          tip.textContent = target.dataset.tip;
          tip.hidden = false;
          const box = target.getBoundingClientRect();
          const width = tip.offsetWidth;
          const left = Math.min(Math.max(8, box.left + box.width / 2 - width / 2), window.innerWidth - width - 8);
          const below = box.bottom + 8 + tip.offsetHeight < window.innerHeight;
          tip.style.left = `${left + window.scrollX}px`;
          tip.style.top = `${(below ? box.bottom + 8 : box.top - 8 - tip.offsetHeight) + window.scrollY}px`;
        });
        container.addEventListener('mouseleave', hide);
        container.addEventListener('scroll', hide, { passive: true, capture: true });
        container.addEventListener('click', hide);
      }

      // What a day card shows for `site` on day `index` of `forecast`, as
      // { date, rating (key for the card colour), ariaLabel, html }. The caller
      // makes the card element and decides what a click does.
      function dayCardMarkup(forecast, model, site, index) {
        const date = forecast.daily.time[index];
        const [icon, description] = weatherInfo(forecast.daily.weather_code[index]);
        const evaluation = model.dayEvaluation(index);
        const rock = rockLine(evaluation.climbingRock, evaluation.humidityFeel);
        const climbWindow = model.windowTimes(evaluation.windowRun, index);
        const wind = model.peakWindForDay(index);
        const { low: dayLow, feelsHigh: dayFeelsHigh } = model.daylightTemperatureRange(index);
        const windLabel = compassDirection(wind.direction);
        // First flag that is not already said by the rating itself.
        const note = evaluation.wet
          ? `Καιρός: ${evaluation.weatherRating.label}`
          : evaluation.flags[0]?.label || '';
        const tips = cardTips({ site, date, description, evaluation, rock, climbWindow, wind, windLabel, dayFeelsHigh, dayLow });
        const ariaLabel = `${dateFormatter.format(dateAtNoon(date))}: ${evaluation.rating.label}${evaluation.wet ? ', σύσταση βάσει καιρού: ' + evaluation.weatherRating.label : ''}${evaluation.flags.length ? ', ' + evaluation.flags.map(flag => flag.label).join(', ') : ''}, ${climbWindow ? 'παράθυρο ' + climbWindow.text : 'χωρίς παράθυρο'}, βράχος: ${rock.text}, ${description}, άνεμος ημέρας από ${windLabel}, μέγιστη ταχύτητα ${number(wind.speed)} km/h, μέγιστη αισθητή θερμοκρασία ${number(dayFeelsHigh)} και ελάχιστη θερμοκρασία ${number(dayLow)} βαθμοί Κελσίου`;
        const html = `
            <span class="day-name" data-tip="${tips.name}"><span class="day-weekday">${date === todayDateString() ? 'Σήμερα' : dayFormatter.format(dateAtNoon(date))}</span><span class="day-date">${shortDateFormatter.format(dateAtNoon(date))}</span></span>
            <span class="day-weather"><span class="day-icon" aria-hidden="true" data-tip="${tips.weather}">${icon}</span><span data-tip="${tips.compass}">${compassMarkup(wind.direction, wind.speed, site)}</span></span>
            <span class="day-rating" data-tip="${tips.rating}">${evaluation.rating.label}</span>
            <span class="day-window" data-tip="${tips.window}">${climbWindow ? climbWindow.text : 'Χωρίς παράθυρο'}</span>
            <span class="day-summary"${note ? ` data-tip="${tips.note}"` : ''}>${note}</span>
            <span class="day-temps"><span data-tip="${tips.feels}"><small>Αισθητή</small> ${number(dayFeelsHigh)}°</span><small data-tip="${tips.low}">${number(dayLow)}°</small></span>
            <span class="day-rock" data-rock="${rock.tone}" data-tip="${tips.rock}">Βράχος: ${rock.text}</span>`;
        return { date, rating: evaluation.rating.key, climbWindow, evaluation, ariaLabel, html };
      }

      // The forecast for a site: the saved copy if it is under an hour old,
      // otherwise a fresh one (saved for the next visit and for the full page).
      // If the network fails, an older saved copy is returned with stale: true.
      // Resolves to { forecast, fetchedAt, stale }; rejects when there is none.
      const forecastRequests = new Map();
      // GitHub Pages serves the hourly snapshot. Allow time for it to deploy
      // while continuing to query Open-Meteo for changed or missing fields.
      const publishedForecastMaxAge = cacheDuration + 15 * 60 * 1000;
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

      // A field's forecast, fresh from the cache or from Open-Meteo:
      // { forecast, fetchedAt }. Throws a message for people if neither has it.
      async function fetchForecast(site) {
        const url = forecastUrl(site);
        const cached = (await forecastCacheFile())?.forecasts?.[url];
        if (cached?.forecast && Date.now() - cached.fetchedAt < publishedForecastMaxAge) {
          return { forecast: cached.forecast, fetchedAt: cached.fetchedAt };
        }
        return fetchOpenMeteoForecast(url);
      }

      function getForecast(site) {
        const cacheKey = cacheKeyForSite(site);
        if (forecastRequests.has(cacheKey)) return forecastRequests.get(cacheKey);
        const request = (async () => {
          const cached = readForecastCache(cacheKey);
          const usable = cached?.forecast?.daily && cached.forecast.hourly ? cached : null;
          if (usable && Date.now() - usable.fetchedAt < cacheDuration) {
            return { forecast: usable.forecast, fetchedAt: usable.fetchedAt, stale: false };
          }
          try {
            const { forecast: fresh, fetchedAt } = await fetchForecast(site);
            writeForecastCache(cacheKey, { forecast: fresh, fetchedAt, lastAttemptAt: fetchedAt });
            return { forecast: fresh, fetchedAt, stale: false };
          } catch (error) {
            if (usable) return { forecast: usable.forecast, fetchedAt: usable.fetchedAt, stale: true };
            throw error;
          }
        })();
        forecastRequests.set(cacheKey, request);
        return request;
      }

      const api = { attachCardTips, cacheDuration, cacheKeyForSite, cardTips, compassDirection, compassMarkup, compassPoint, compassSector, createConditionsModel, dateAtNoon, dateFormatter, dayCardMarkup, dayFlags, dayFormatter, dewMoistureCap, dewPerHour, dewSpreadC, fallbackVpdKpa, fetchForecast, fieldConditionsUrl, fieldConditionsText, forecastUrl, getForecast, hoursText, humidityFeelBands, humidityFeelLabel, humidityScore, levelLimits, loadFieldConditions, meaningfulRainDayMm, parseFieldConditions, readLocalFieldConditions, saveLocalFieldConditions, clearLocalFieldConditions, number, openMeteoAzimuth, ratings, ratingsByLevel, readForecastCache, readStoredRecommendationSettings, recommendationDefaults, recommendationProfiles, recommendationStorageKey, rockLevelLimit, rockLine, rockMoistureThresholds, rockState, rockStateText, rockStates, rockSunWarmingC, rockWettingPerMm, saturationVapourPressure, shortDateFormatter, shortNumber, singleRainDayFactor, sunLimitTemperature, sunWarmthRangeC, sunWarmthStartC, timezone, todayDateString, vapourDryingPerKpa, vapourPressureDeficit, weatherIconParts, weatherInfo, writeForecastCache };
      window.ClimbConditions = api;
})();
