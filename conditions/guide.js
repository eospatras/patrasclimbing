// Climbing conditions inside the guide (docs/index.html).
//
// The markdown places two kinds of empty element, which this script fills:
//   <div class="forecast-overview"></div>       the table at the top: one row
//                                                per pinned field, one cell per day;
//   <div class="forecast" data-site="<id>"></div> the day cards of one field, in
//                                                its section of the guide.
// Every field starts pinned. A field is unpinned from its row at the top and
// pinned again from its own section; the unpinned ids are kept in
// localStorage, so a field added later to field-conditions.json shows up
// pinned. Cards and cells link to the full page (conditions/index.html) for
// that field and day, where the details and the settings are. The settings
// saved there (tolerances, orientation, drying speed) apply here too.
(function () {
  const C = window.ClimbConditions;
  if (!C) return;
  const base = new URL('.', document.currentScript.src);
  const unpinnedKey = 'patras-climbing-unpinned-fields-v1';
  const shortRating = { excellent: 'Εξαιρετικές', good: 'Καλές', mixed: 'Μέτριες', poor: 'Κακές', wet: 'Βρεγμένα' };

  let sites = [];
  let settings;
  const sections = new Map(); // site id → its .forecast elements in the guide

  function readUnpinned() {
    try {
      const stored = JSON.parse(localStorage.getItem(unpinnedKey));
      return new Set(Array.isArray(stored) ? stored : []);
    } catch (_) {
      return new Set();
    }
  }
  let unpinned = readUnpinned();

  function setPinned(id, pinned) {
    if (pinned) unpinned.delete(id); else unpinned.add(id);
    try { localStorage.setItem(unpinnedKey, JSON.stringify([...unpinned])); } catch (_) {}
    renderOverview();
    sections.get(id)?.forEach(renderPinButton);
  }

  function fullPageUrl(site, date) {
    const url = new URL('index.html', base);
    url.searchParams.set('site', site.id);
    if (date) url.searchParams.set('date', date);
    return url.href;
  }

  // The site as the full page sees it: the user's orientation for it, if any.
  // The field as the user set it on the full page: orientation and location.
  function withOverrides(site) {
    const orientation = settings.orientationBySite[site.id];
    const location = settings.locationBySite[site.id];
    return { ...site, ...(orientation || {}), ...(location || {}) };
  }

  // Forecast and model for a site, with the days from today on.
  async function siteForecast(site) {
    const result = await C.getForecast(site);
    const model = C.createConditionsModel(result.forecast, site, structuredClone(settings));
    const today = C.todayDateString();
    const indexes = result.forecast.daily.time.map((date, index) => ({ date, index })).filter(day => day.date >= today);
    return { ...result, model, indexes };
  }

  function message(text) {
    const note = document.createElement('p');
    note.className = 'forecast-message';
    note.textContent = text;
    return note;
  }

  // ---------- table at the top ----------

  async function renderOverview() {
    const container = document.querySelector('.forecast-overview');
    if (!container) return;
    // In the guide's order: `sections` was filled in document order, so areas
    // come as in the guide and fields as their sections do. A field with no
    // section in the guide goes last.
    const guideOrder = [...sections.keys()];
    const place = site => (guideOrder.includes(site.id) ? guideOrder.indexOf(site.id) : Infinity);
    const pinned = sites
      .filter(site => !unpinned.has(site.id) && (site.located !== false || settings.locationBySite[site.id]))
      .sort((a, b) => place(a) - place(b));
    const title = document.createElement('div');
    title.className = 'forecast-overview-head';
    // The section's title is a heading in the guide itself (conf/html-preamble.md),
    // so that it shows in the table of contents.
    title.innerHTML = '<a href="' + new URL('index.html', base).href + '">Ρυθμίσεις και όλα τα πεδία →</a>';
    // A maintainer testing a local field file (set on the full page) sees it here too.
    const localNote = C.readLocalFieldConditions()
      ? [message('Χρησιμοποιείται τοπικό αρχείο πεδίων από αυτόν τον browser, όχι το δημοσιευμένο.')] : [];
    if (!pinned.length) {
      container.replaceChildren(title, ...localNote, message('Δεν υπάρχουν καρφιτσωμένα πεδία. Καρφίτσωσε ένα πεδίο από την ενότητά του στον οδηγό.'));
      return;
    }
    const table = document.createElement('div');
    table.className = 'forecast-overview-table';
    table.setAttribute('role', 'table');
    container.replaceChildren(title, ...localNote, table, legend());

    let area = null;
    const rows = pinned.map(site => {
      // A heading row before each area's fields, linked to the area's chapter.
      if (site.area !== area) {
        area = site.area;
        const heading = document.createElement('div');
        heading.className = 'forecast-area';
        heading.setAttribute('role', 'row');
        const chapter = areaHeading(sections.get(site.id)?.[0]);
        heading.innerHTML = `<span role="rowheader">${chapter ? `<a href="#${chapter.id}">${area}</a>` : area}</span>`;
        table.append(heading);
      }
      const row = document.createElement('div');
      row.className = 'forecast-row';
      row.setAttribute('role', 'row');
      const name = document.createElement('div');
      name.className = 'forecast-row-name';
      name.setAttribute('role', 'rowheader');
      const target = sections.get(site.id)?.[0];
      name.innerHTML = `${target ? `<a href="#${target.id}">` : '<span>'}${site.name}${target ? '</a>' : '</span>'}`;
      const unpin = document.createElement('button');
      unpin.type = 'button';
      unpin.className = 'forecast-unpin';
      unpin.title = 'Ξεκαρφίτσωμα από την κορυφή (καρφιτσώνεται ξανά από την ενότητα του πεδίου)';
      unpin.setAttribute('aria-label', `Ξεκαρφίτσωμα: ${site.name}`);
      unpin.textContent = '✕';
      unpin.addEventListener('click', () => setPinned(site.id, false));
      name.append(unpin);
      const days = document.createElement('div');
      days.className = 'forecast-row-days';
      days.append(message('Φόρτωση…'));
      row.append(name, days);
      table.append(row);
      return { site, days };
    });

    rows.forEach(async ({ site, days }) => {
      try {
        const { forecast, model, indexes, stale } = await siteForecast(withOverrides(site));
        days.replaceChildren(...indexes.map(({ date, index }) => {
          const card = C.dayCardMarkup(forecast, model, withOverrides(site), index);
          const cell = document.createElement('a');
          cell.className = 'forecast-cell';
          cell.href = fullPageUrl(site, date);
          cell.dataset.rating = card.rating;
          cell.setAttribute('role', 'cell');
          const day = date === C.todayDateString() ? 'Σήμ.' : C.dayFormatter.format(C.dateAtNoon(date));
          const hours = card.climbWindow ? card.climbWindow.text.replace(/:00/g, '') : '—';
          cell.innerHTML = `<span class="forecast-cell-day">${day}</span><span class="forecast-cell-window">${hours}</span>`;
          cell.title = `${C.dateFormatter.format(C.dateAtNoon(date))}: ${card.evaluation.rating.label}${card.climbWindow ? ' ' + card.climbWindow.text : ''}${card.evaluation.flags.length ? ' · ' + card.evaluation.flags.map(flag => flag.label).join(', ') : ''}`;
          cell.setAttribute('aria-label', cell.title);
          return cell;
        }));
        if (stale) days.title = 'Αποθηκευμένη πρόγνωση: δεν ήταν δυνατή η ανανέωση.';
      } catch (_) {
        days.replaceChildren(message('Η πρόγνωση δεν είναι διαθέσιμη.'));
      }
    });
  }

  // The area's chapter heading (h1) above a field's forecast in the guide.
  function areaHeading(container) {
    let element = container;
    while (element && element.tagName !== 'H1') element = element.previousElementSibling;
    return element?.id ? element : null;
  }

  function legend() {
    const items = Object.entries(shortRating).map(([key, label]) => `<span class="forecast-cell" data-rating="${key}" aria-hidden="true"></span>${label}`);
    const note = document.createElement('p');
    note.className = 'forecast-legend';
    note.innerHTML = `${items.join(' ')} · Οι ώρες είναι το παράθυρο αναρρίχησης.`;
    return note;
  }

  // ---------- cards in each field's section ----------

  function renderPinButton(container) {
    const button = container.querySelector('.forecast-pin');
    if (!button) return;
    const pinned = !unpinned.has(container.dataset.site);
    button.setAttribute('aria-pressed', String(pinned));
    // A line pushpin, filled when pinned (see .forecast-pin in conditions.css).
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 14v7"/></svg>'
      + (pinned ? 'Στην κορυφή' : 'Καρφίτσωμα στην κορυφή');
    button.title = pinned ? 'Ξεκαρφίτσωμα από την κορυφή' : 'Να εμφανίζεται και στον πίνακα στην αρχή του οδηγού';
  }

  async function renderSection(container, site) {
    const head = document.createElement('div');
    head.className = 'forecast-head';
    head.innerHTML = `<strong>Συνθήκες · ${site.name}</strong>`;
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'forecast-pin';
    pin.addEventListener('click', () => setPinned(site.id, unpinned.has(site.id)));
    const more = document.createElement('a');
    more.href = fullPageUrl(site);
    more.textContent = 'Λεπτομέρειες και ρυθμίσεις →';
    head.append(pin, more);
    const strip = document.createElement('div');
    strip.className = 'cc-strip';
    strip.append(message('Φόρτωση πρόγνωσης…'));
    container.replaceChildren(head, strip);
    renderPinButton(container);
    C.attachCardTips(strip);
    try {
      const shown = withOverrides(site);
      const { forecast, model, indexes, stale } = await siteForecast(shown);
      strip.replaceChildren(...indexes.map(({ date, index }) => {
        const card = C.dayCardMarkup(forecast, model, shown, index);
        const link = document.createElement('a');
        link.className = 'day-card';
        link.href = fullPageUrl(site, date);
        link.dataset.rating = card.rating;
        link.setAttribute('aria-label', card.ariaLabel);
        link.innerHTML = card.html;
        return link;
      }));
      if (stale) container.append(message('Αποθηκευμένη πρόγνωση: δεν ήταν δυνατή η ανανέωση.'));
    } catch (_) {
      strip.replaceChildren(message('Η πρόγνωση δεν είναι διαθέσιμη. Δοκίμασε ξανά με σύνδεση στο διαδίκτυο.'));
    }
  }

  // The conditions page links to a field's place in the guide as
  // #forecast-<id>. Those ids are only set by start(), after the browser has
  // looked for the anchor, so jump there now: to the field's heading, just
  // above its forecast. Jump again once the images above it have loaded and
  // moved it down.
  function showLinkedSection() {
    const id = decodeURIComponent(location.hash.slice(1));
    const container = id.startsWith('forecast-') && document.getElementById(id);
    if (!container) return;
    let heading = container.previousElementSibling;
    while (heading && !/^H[1-6]$/.test(heading.tagName)) heading = heading.previousElementSibling;
    const go = () => (heading || container).scrollIntoView();
    go();
    if (document.readyState !== 'complete') window.addEventListener('load', go, { once: true });
  }

  async function start() {
    const containers = [...document.querySelectorAll('.forecast[data-site]')];
    const overview = document.querySelector('.forecast-overview');
    if (!containers.length && !overview) return;
    settings = C.readStoredRecommendationSettings().settings;
    try {
      sites = await C.loadFieldConditions(new URL('field-conditions.json', base).href);
    } catch (_) {
      overview?.replaceChildren(message('Η πρόγνωση συνθηκών δεν είναι διαθέσιμη.'));
      return;
    }
    containers.forEach(container => {
      const site = sites.find(item => item.id === container.dataset.site);
      if (!site) return;
      container.classList.add('cc');
      if (!container.id) container.id = `forecast-${site.id}`;
      if (!sections.has(site.id)) sections.set(site.id, []);
      sections.get(site.id).push(container);
    });
    overview?.classList.add('cc');
    renderOverview();
    showLinkedSection();
    // A section downloads its forecast when it comes near the screen (the
    // pinned ones are already downloaded for the table at the top).
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      renderSection(entry.target, sites.find(site => site.id === entry.target.dataset.site));
    }), { rootMargin: '400px 0px' });
    sections.forEach(list => list.forEach(container => observer.observe(container)));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
