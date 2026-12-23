// The conditions model: everything the guide and the full page say about a
// field's conditions, computed from an Open-Meteo forecast, the field (as the
// user has set it) and the slider settings. No page, no storage: the same
// inputs always give the same result. Exported on window.ClimbModel; pages
// get the model through core.js, which turns the personal settings into the
// values the model reads.
(function () {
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
        { key: 'rainAfterWindow', label: 'Βροχή μετά το παράθυρο', hint: 'Η βροχή αναμένεται μετά τις ώρες αναρρίχησης· η σύσταση αφορά το εμφανιζόμενο παράθυρο.' },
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
      // Reuse the same thresholds for a daytime rain flag and rain arriving after a window.
      const rainFlagHours = 2, rainFlagChance = 50, rainFlagTotal = 0.5;

      // What an hour must meet for each level, at the default settings.
      // This is the only place the limits are written: the rating, the slider
      // markers, the "Τώρα" sentences and the table in "Πώς υπολογίζονται"
      // all read them through the model's effectiveLimits().
      // - minFeels/maxFeels: apparent temperature, °C (level 1 = the cold/heat sliders' default);
      // - maxRainChance: % reaching the face (inclusive only for level 3); maxRain: mm per hour;
      // - maxWind/maxGust: km/h at the field; maxSunLoad: see sunLoadAt;
      // - extraHours: hours beyond the "Συνεχόμενες ώρες" setting.
      const levelLimits = {
        3: { minFeels: 12, maxFeels: 24, maxRainChance: 2, maxRainChanceInclusive: true, maxRain: 0, maxWind: 20, maxGust: 30, maxSunLoad: 0.35, maxHoldHumidity: 65, extraHours: 1 },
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
      //   site:     the field, as the user has set it (core.js: fieldAsSet);
      //   settings: the slider values (core.js: recommendationDefaults' keys)
      //             and fieldDryingSpeed, this field's drying speed in %
      //             (read only; pass a copy).
      // Model functions take indexes into forecast.hourly / forecast.daily.
      function createConditionsModel(forecast, site, settings) {
        let rockSeries = null;
        const hourly = forecast?.hourly;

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

        // Keep the rating tied to its climbing window, but disclose meaningful
        // rain later the same day. Hourly timestamps mark the end of each period.
        function rainAfterWindow(dayIndex, windowRun) {
          if (!windowRun.length) return null;
          const date = forecast.daily.time[dayIndex];
          const hourOf = index => Number(hourly.time[index].slice(11, 13)) + Number(hourly.time[index].slice(14, 16)) / 60;
          const windowEnd = hourOf(windowRun[windowRun.length - 1]) + 1;
          const windowRainHours = windowRun.filter(index => exposedRainProbability(hourly.precipitation_probability[index]) >= rainFlagChance).length;
          const windowRainAmount = windowRun.reduce((sum, index) => sum + exposedRainAmount(hourly.precipitation[index] || 0), 0);
          if (windowRainHours >= rainFlagHours || windowRainAmount >= rainFlagTotal) return null;
          const afterWindow = hourly.time.map((time, index) => ({ time, index }))
            .filter(({ time, index }) => time.startsWith(date) && hourOf(index) >= windowEnd);
          const rainHours = afterWindow.filter(({ index }) => exposedRainProbability(hourly.precipitation_probability[index]) >= rainFlagChance);
          const amount = afterWindow.reduce((sum, { index }) => sum + exposedRainAmount(hourly.precipitation[index] || 0), 0);
          if (rainHours.length < rainFlagHours && amount < rainFlagTotal) return null;
          const firstRain = rainHours[0] || afterWindow.find(({ index }) => exposedRainAmount(hourly.precipitation[index] || 0) > 0);
          if (!firstRain) return null;
          const dailyAmount = Number.isFinite(forecast.daily.precipitation_sum?.[dayIndex])
            ? exposedRainAmount(forecast.daily.precipitation_sum[dayIndex]) : amount;
          return { time: firstRain.time.slice(11, 16), amount, dailyAmount };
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
          const rainWindowRun = result.windowRun.length ? result.windowRun : weather.windowRun;
          const rainAfter = rainAfterWindow(dayIndex, rainWindowRun);
          const flagKeys = new Set([...weatherFlagKeys(dayIndex), ...result.adjustments, rockLimited && 'wetRock', rainAfter && 'rainAfterWindow']);
          const flags = dayFlags.filter(flag => flagKeys.has(flag.key)
            && !(rainAfter && ['rainAtFace', 'rainInArea'].includes(flag.key)))
            .map(flag => flag.key === 'rainAfterWindow' ? {
              ...flag,
              label: `Βροχή από ${rainAfter.time}`,
              amountLabel: `~${rainAfter.dailyAmount.toFixed(1).replace('.', ',')} mm`,
              hint: `Το παράθυρο αναρρίχησης είναι ${windowTimes(rainWindowRun, dayIndex).text}. Η βροχή αναμένεται μετά από αυτό, από περίπου ${rainAfter.time}. Υπολογίζονται περίπου ${rainAfter.amount.toFixed(1).replace('.', ',')} mm μετά το παράθυρο και ${rainAfter.dailyAmount.toFixed(1).replace('.', ',')} mm συνολικά μέσα στην ημέρα.`
            } : flag);
          const referenceIndex = result.windowRun[0] ?? weather.windowRun[0] ?? daylightIndexes[0];
          return {
            rating: wet ? ratings.wet : ratingsByLevel[result.ratingLevel],
            weatherRating: ratingsByLevel[weather.ratingLevel],
            weatherWindowRun: weather.windowRun,
            weatherWindowRock: wet ? [weather.windowRun[0], weather.windowRun.at(-1)].map(index => ({
              time: hourly.time[index].slice(11, 16), state: rockState(rockMoisture[index]).label
            })) : null,
            wet,
            rockLimited,
            flags,
            humidityFeel,
            humidityIndexes,
            rainAfter,
            levelResults: result.levelResults,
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
          const failedCriteria = (index, limits) => {
            const failed = [];
            const check = (key, group, value, operator, limit) => {
              const passes = operator === '≥' ? value >= limit : operator === '<' ? value < limit : value <= limit;
              if (!passes) failed.push({ key, group, value, operator, limit });
            };
            const feels = hourly.apparent_temperature[index];
            const wind = fieldWindAt(index);
            const gust = Number.isFinite(wind.gust) ? wind.gust : 0;
            const chance = exposedRainProbability(hourly.precipitation_probability[index]);
            if (rockMoisture) check('rock', 'rock', rockLevelLimit(rockMoisture[index]), '≥', limits.level);
            check('temperature', 'temperature', feels, '≥', limits.minFeels);
            if (!Number.isNaN(Number(feels))) check('temperature', 'temperature', feels, '≤', limits.maxFeels);
            check('rainChance', 'rain', chance, limits.maxRainChanceInclusive ? '≤' : '<', limits.maxRainChance);
            check('rainAmount', 'rain', exposedRainAmount(hourly.precipitation[index] || 0), '≤', limits.maxRain);
            check('windSpeed', 'wind', wind.speed, '≤', limits.maxWind);
            check('gust', 'wind', gust, '≤', limits.maxGust);
            check('sun', 'sun', sunLoadAt(index), '<', limits.maxSunLoad);
            const humidity = holdHumidityAt(index);
            if (Number.isFinite(humidity)) check('humidity', 'humidity', humidity, '<', limits.maxHoldHumidity);
            return failed;
          };
          const levels = [3, 2, 1];
          // Use the same hourly checks for rating, adjustments and the explanation.
          const failures = Object.fromEntries(levels.map(level => [
            level, new Map(indexes.map(index => [index, failedCriteria(index, limitsByLevel[level])]))
          ]));
          const runsFor = ignored => Object.fromEntries(levels.map(level => [
            level, longestRunIndexes(index => failures[level].get(index).every(criterion => criterion.group === ignored))
          ]));
          const month = Number(date.slice(5, 7));
          const coolSeason = month <= 3 || month >= 10;
          const levelFromRuns = runs => levels.find(level => runs[level].length >= limitsByLevel[level].minHours) ?? 0;
          const runs = runsFor();
          let ratingLevel = levelFromRuns(runs);
          const sunLimited = levelFromRuns(runsFor('sun')) > ratingLevel;
          const humidityLimited = levelFromRuns(runsFor('humidity')) > ratingLevel;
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
          const levelResults = levels.map(level => {
            const run = runs[level];
            const hourlyFailures = failures[level];
            const rejectedHour = index => {
              const criteria = hourlyFailures.get(index);
              return criteria?.length ? { time: hourly.time[index].slice(11, 16), criteria } : null;
            };
            const lastPosition = indexes.indexOf(run[run.length - 1]);
            const afterRun = run.length ? rejectedHour(indexes[lastPosition + 1]) : null;
            const beforeRun = run.length ? rejectedHour(indexes[indexes.indexOf(run[0]) - 1]) : null;
            // With no qualifying hour, illustrate the rejection inside the selected window if possible.
            const example = run.length ? (afterRun ?? beforeRun) : rejectedHour(windowRun[0] ?? indexes[0]);
            const excludedHours = {};
            for (const criteria of hourlyFailures.values()) {
              for (const group of new Set(criteria.map(criterion => criterion.group))) {
                excludedHours[group] = (excludedHours[group] ?? 0) + 1;
              }
            }
            return {
              rating: ratingsByLevel[level],
              run,
              minHours: limitsByLevel[level].minHours,
              failedWinterSunRule: level === 3 && directSunRequirementFailed,
              endsWithDaylight: run.length > 0 && lastPosition === indexes.length - 1,
              beforeRun,
              afterRun,
              example,
              excludedHours
            };
          });
          return { ratingLevel, adjustments, windowMin, windowMax, windowRun, levelResults };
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
          const scale = site.dryingScale * (settings.fieldDryingSpeed ?? 100) / 100;
          const sun = irradiance > 20 ? 0.035 + Math.min(irradiance, 800) / 800 * 0.065 : 0;
          const wind = Number.isFinite(fieldWind) ? Math.min(Math.max(0, fieldWind), 40) : 0;
          const vpd = Number.isFinite(vpdKpa) ? vpdKpa : fallbackVpdKpa;
          const air = vapourDryingPerKpa * vpd * (1 + wind / 20);
          return (sun + air) * scale;
        }

        // How the rock behaves on this field, for the explanations of the
        // settings. For each rock limit [nearly dry, drying, wet] (the limits of
        // Εξαιρετικές, Καλές, Μέτριες):
        //   rainMm: the rain of a single day in the area that wets the rock to it;
        //   dryingHours: how long the rock takes to dry back to it after a
        //     reference event: 10 mm over two days, then alternating 12 h of
        //     partial sun (300 W/m², 15°C, 65% humidity) and 12 h of night
        //     (10°C, 85%), with 10 km/h of wind; 0 if it never gets that wet.
        function rockReference() {
          const thresholds = [rockMoistureThresholds.nearlyDry, rockMoistureThresholds.drying, rockMoistureThresholds.wet];
          const moisturePerRegionalMm = rockWettingScale() * site.rainExposure;
          const referenceRainPerDay = 5;
          const secondDaySoak = referenceRainPerDay * site.rainExposure >= meaningfulRainDayMm ? 1 : singleRainDayFactor;
          const startMoisture = referenceRainPerDay * moisturePerRegionalMm * (singleRainDayFactor + secondDaySoak);
          const referenceRate = (hourlyRockDryingRate(300, saturationVapourPressure(15) * 0.35, 10) + hourlyRockDryingRate(0, saturationVapourPressure(10) * 0.15, 10)) / 2;
          return {
            rainMm: thresholds.map(threshold => threshold / (moisturePerRegionalMm * singleRainDayFactor)),
            dryingHours: thresholds.map(threshold => startMoisture > threshold ? Math.log(startMoisture / threshold) / referenceRate : 0)
          };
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
          let lastRain = null;
          for (let i = referenceIndex - 1; i >= Math.max(0, referenceIndex - 72); i--) {
            if (exposedRainAmount(hourly.precipitation[i]) > 0) {
              lastRain = hourly.time[i];
              break;
            }
          }
          return { rain24: rainForHours(24), rain48: rainForHours(48), rain72: rainForHours(72), lastRain };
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

        return { dayEvaluation, effectiveLimits, minWindowHoursFor, maxWindowHoursForDate, rockReference, sunLoadWindFactor, windowTimes, meanOf, daylightTemperatureRange, selectedHourlyIndexes, daylightHourlyIndexes, peakWindForDay, fieldWindAt, surfaceIrradiance, exposedRainAmount, exposedRainProbability, windExposureAtSpeed, sunLoadAt };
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

      window.ClimbModel = { createConditionsModel, dayFlags, rockLine, rockStates, rockStateText, sunLimitTemperature };
})();
