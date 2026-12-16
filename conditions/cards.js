// How a forecast is shown: dates and numbers in Greek, the weather icons, the
// wind compass, and the day cards with their hover explanations. Used by the
// guide and the full page. Exported on window.ClimbCards.
(function () {
      const { timezone } = window.ClimbForecastData;
      const { rockLine } = window.ClimbModel;
      const dayFormatter = new Intl.DateTimeFormat('el-GR', { weekday: 'short', timeZone: timezone });
      const dateFormatter = new Intl.DateTimeFormat('el-GR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: timezone });
      const shortDateFormatter = new Intl.DateTimeFormat('el-GR', { day: 'numeric', month: 'short', timeZone: timezone });
      const number = (value, digits = 0) => Number.isFinite(value) ? Number(value).toFixed(digits).replace('.', ',') : '—';
      // Like number(), but drops trailing zeros: 3 → "3", 1.50 → "1,5".
      const shortNumber = (value, digits = 1) => Number.isFinite(value) ? String(Number(Number(value).toFixed(digits))).replace('.', ',') : '—';
      const hoursText = value => `${shortNumber(value)} ${Number(value.toFixed(1)) === 1 ? 'ώρα' : 'ώρες'}`;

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

      // Made once: creating an Intl formatter costs far more than using one,
      // and this runs for every card.
      const isoDateFormatter = new Intl.DateTimeFormat('en', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: timezone });
      function todayDateString() {
        const parts = isoDateFormatter.formatToParts(new Date());
        const part = type => parts.find(item => item.type === type).value;
        return `${part('year')}-${part('month')}-${part('day')}`;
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
      // Hover explanations for each part of a day card, as attribute-safe text.
      function cardTips({ site, date, description, evaluation, rock, climbWindow, wind, windLabel, dayFeelsHigh, dayLow }) {
        const levelWord = evaluation.rating.label;
        const otherFlags = evaluation.flags.slice(evaluation.wet ? 0 : 1).map(flag => flag.label);
        const feel = evaluation.humidityFeel;
        const tips = {
          name: `${dateFormatter.format(dateAtNoon(date))}. Πατήστε την κάρτα για τις λεπτομέρειες της ημέρας.`,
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
      // What the guide's overview table shows for a day, without building the
      // whole card: { rating, climbWindow, evaluation }.
      function daySummary(model, index) {
        const evaluation = model.dayEvaluation(index);
        return { rating: evaluation.rating.key, climbWindow: model.windowTimes(evaluation.windowRun, index), evaluation };
      }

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
            <span class="day-temps"><span data-tip="${tips.feels}"><small>Αισθητή</small> ${number(dayFeelsHigh)}°</span><small data-tip="${tips.low}">ελάχ. ${number(dayLow)}°</small></span>
            <span class="day-rock" data-rock="${rock.tone}" data-tip="${tips.rock}">Βράχος: ${rock.text}</span>`;
        return { date, rating: evaluation.rating.key, climbWindow, evaluation, ariaLabel, html };
      }

      window.ClimbCards = { attachCardTips, compassDirection, compassPoint, dateAtNoon, dateFormatter, dayCardMarkup, dayFormatter, daySummary, hoursText, number, shortNumber, todayDateString, weatherInfo };
})();
