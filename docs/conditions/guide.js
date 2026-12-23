// Climbing conditions inside the guide (docs/index.html).
//
// The markdown places two kinds of empty element, which this script fills:
//   <div class="forecast-overview"></div>       the table at the top: one row
//                                                per pinned field, one cell per day;
//   <div class="forecast" data-site="<id>"></div> the day cards of one field, in
//                                                its section of the guide.
// The fields marked "pinned" in field-conditions.json (the main crags) start
// pinned, the others not. A reader unpins a field from its row at the top and
// pins any field from its own section; those choices are kept in localStorage
// and win over the file, which still decides for every field not chosen. Cards and cells link to the full page (conditions/index.html) for
// that field and day, where the details and the settings are. The settings
// saved there (each field's tolerances, profile, orientation, and drying speed) apply here too.
(function () {
  const C = window.ClimbConditions;
  const Cards = window.ClimbCards;
  if (!C) return;
  const base = new URL('.', document.currentScript.src);
  const pinChoicesKey = 'patras-climbing-pinned-fields-v2';
  const shortRating = { excellent: 'Εξαιρετικές', good: 'Καλές', mixed: 'Μέτριες', poor: 'Κακές', wet: 'Βρεγμένα' };

  let sites = [];
  let settings;
  let savedProfile = 'balanced';
  const sections = new Map(); // site id → its .forecast elements in the guide

  // The reader's choices: field id → pinned (true) or not (false).
  function readPinChoices() {
    try {
      const stored = JSON.parse(localStorage.getItem(pinChoicesKey));
      return new Map(Object.entries(stored && typeof stored === 'object' ? stored : {})
        .filter(([, pinned]) => typeof pinned === 'boolean'));
    } catch (_) {
      return new Map();
    }
  }
  const pinChoices = readPinChoices();

  function isPinned(id) {
    if (pinChoices.has(id)) return pinChoices.get(id);
    return Boolean(sites.find(site => site.id === id)?.pinned);
  }

  // A line pushpin, filled when pinned (see .forecast-pin in conditions.css).
  const pinIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 14v7"/></svg>';
  let addListOpen = false;     // the "+ Προσθήκη πεδίου" list, kept open across redraws
  let undo = null;             // { site, timer }: the field just unpinned at the top

  // `undoable`: a field taken off the top, shown with "Αναίρεση" for 10 seconds.
  function setPinned(id, pinned, undoable = false) {
    if (undo) { clearTimeout(undo.timer); undo = null; }
    if (undoable) {
      undo = { site: sites.find(site => site.id === id), timer: setTimeout(() => { undo = null; document.querySelector('.forecast-undo')?.remove(); }, 10000) };
    }
    pinChoices.set(id, pinned);
    try { localStorage.setItem(pinChoicesKey, JSON.stringify(Object.fromEntries(pinChoices))); } catch (_) {}
    renderOverview();
    sections.get(id)?.forEach(renderPinButton);
  }

  function fullPageUrl(site, date, section) {
    const url = new URL('index.html', base);
    url.searchParams.set('site', site.id);
    if (date) url.searchParams.set('date', date);
    if (section && section.id !== `forecast-${site.id}`) url.searchParams.set('section', section.id);
    return url.href;
  }

  // The site as the full page sees it: the user's orientation for it, if any.
  // Forecast and model for a site, with the days from today on.
  async function siteForecast(site) {
    const result = await C.getForecast(site);
    const model = C.createConditionsModel(result.forecast, site, structuredClone(settings));
    const today = Cards.todayDateString();
    const indexes = result.forecast.daily.time.map((date, index) => ({ date, index })).filter(day => day.date >= today);
    return { ...result, model, indexes };
  }

  // Let the browser handle input and paint before the next piece of work.
  function yieldToPage() {
    if (window.scheduler?.yield) return window.scheduler.yield();
    return new Promise(resolve => setTimeout(resolve, 0));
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
      .filter(site => isPinned(site.id) && C.isLocated(site, settings))
      .sort((a, b) => place(a) - place(b));
    const title = document.createElement('div');
    title.className = 'forecast-overview-head';
    // The section's title is a heading in the guide itself (conf/html-preamble.md),
    // so that it shows in the table of contents.
    title.innerHTML = '<a href="' + new URL('index.html', base).href + '">Ρυθμίσεις και όλα τα πεδία →</a>';
    // A maintainer testing a local field file (set on the full page) sees it here too.
    const localNote = C.readLocalFieldConditions()
      ? [message('Χρησιμοποιείται τοπικό αρχείο πεδίων από αυτόν τον browser, όχι το δημοσιευμένο.')] : [];
    const others = sites
      .filter(site => !isPinned(site.id) && C.isLocated(site, settings))
      .sort((a, b) => place(a) - place(b));
    const foot = [undoNotice(), addList(others, !pinned.length)].filter(Boolean);
    if (!pinned.length) {
      container.replaceChildren(title, ...localNote, message('Δεν υπάρχουν πεδία στην κορυφή. Προσθέστε όσα θέλετε από τη λίστα.'), ...foot);
      return;
    }
    const table = document.createElement('div');
    table.className = 'forecast-overview-table';
    table.setAttribute('role', 'table');
    container.replaceChildren(title, ...localNote, table, legend(), ...foot);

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
      const targets = sections.get(site.id) || [];
      if (targets.length > 1) {
        const destinations = document.createElement('div');
        destinations.className = 'forecast-row-destinations';
        const title = document.createElement('span');
        title.textContent = targets[0].dataset.overviewName || site.name;
        const links = document.createElement('div');
        links.className = 'forecast-sector-links';
        targets.forEach(target => {
          const link = document.createElement('a');
          const heading = sectionHeading(target);
          link.href = `#${target.id}`;
          link.textContent = target.dataset.sectorLabel || heading?.textContent.trim() || site.name;
          links.append(link);
        });
        destinations.append(title, links);
        name.append(destinations);
      } else {
        const target = targets[0];
        const title = document.createElement(target ? 'a' : 'span');
        if (target) title.href = `#${target.id}`;
        title.textContent = site.name;
        name.append(title);
      }
      const unpin = document.createElement('button');
      unpin.type = 'button';
      unpin.className = 'forecast-unpin';
      unpin.title = 'Αφαίρεση από την κορυφή';
      unpin.setAttribute('aria-label', `Αφαίρεση από την κορυφή: ${site.name}`);
      unpin.innerHTML = pinIcon;
      unpin.addEventListener('click', () => setPinned(site.id, false, true));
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
        const shown = C.fieldAsSet(site, settings);
        const { model, indexes, stale } = await siteForecast(shown);
        // The forecasts usually all arrive at once (one published file); a
        // pause before each row lets the page respond in between.
        await yieldToPage();
        const today = Cards.todayDateString();
        days.replaceChildren(...indexes.map(({ date, index }) => {
          const card = Cards.daySummary(model, index);
          const cell = document.createElement('a');
          cell.className = 'forecast-cell';
          cell.href = fullPageUrl(site, date);
          cell.dataset.rating = card.rating;
          cell.setAttribute('role', 'cell');
          const day = date === today ? 'Σήμ.' : Cards.dayFormatter.format(Cards.dateAtNoon(date));
          const hours = card.climbWindow ? card.climbWindow.text.replace(/:00/g, '') : '—';
          cell.innerHTML = `<span class="forecast-cell-day">${day}</span><span class="forecast-cell-window">${hours}</span>`;
          cell.title = `${Cards.dateFormatter.format(Cards.dateAtNoon(date))}: ${card.evaluation.rating.label}${card.climbWindow ? ' ' + card.climbWindow.text : ''}${card.evaluation.flags.length ? ' · ' + card.evaluation.flags.map(flag => [flag.label, flag.amountLabel].filter(Boolean).join(' ')).join(', ') : ''}`;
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
    const items = Object.entries(shortRating).map(([key, label]) => `<span class="forecast-legend-item"><span class="forecast-cell" data-rating="${key}" aria-hidden="true"></span>${label}</span>`);
    const note = document.createElement('p');
    note.className = 'forecast-legend';
    note.innerHTML = `${items.join(' ')}<span class="forecast-legend-note">Οι ώρες είναι το παράθυρο αναρρίχησης. Το «—» σημαίνει χωρίς παράθυρο. Πατήστε μια μέρα για λεπτομέρειες. <a href="${new URL('index.html#card-help', base).href}">Τι δείχνουν οι κάρτες;</a></span>`;
    return note;
  }

  // After a field is taken off the top: a notice with a way back, for a few seconds.
  function undoNotice() {
    if (!undo) return null;
    const { site } = undo;
    const note = document.createElement('p');
    note.className = 'forecast-undo';
    note.setAttribute('role', 'status');
    note.textContent = `Το «${site.name}» αφαιρέθηκε από την κορυφή. `;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Αναίρεση';
    button.addEventListener('click', () => setPinned(site.id, true));
    note.append(button);
    return note;
  }

  // The fields not at the top, by area, each with a button that adds it.
  function addList(others, open) {
    if (!others.length) return null;
    const details = document.createElement('details');
    details.className = 'forecast-add';
    details.open = open || addListOpen;
    details.addEventListener('toggle', () => { addListOpen = details.open; });
    const summary = document.createElement('summary');
    summary.textContent = `+ Προσθήκη πεδίου στην κορυφή (${others.length} ακόμη)`;
    details.append(summary);
    let area = null;
    let list = null;
    others.forEach(site => {
      if (site.area !== area) {
        area = site.area;
        const heading = document.createElement('p');
        heading.className = 'forecast-add-area';
        heading.textContent = area;
        list = document.createElement('div');
        list.className = 'forecast-add-fields';
        details.append(heading, list);
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'forecast-pin';
      button.setAttribute('aria-pressed', 'false');
      button.innerHTML = pinIcon;
      button.append(site.name);
      button.title = 'Να εμφανίζεται στον πίνακα στην κορυφή';
      button.addEventListener('click', () => setPinned(site.id, true));
      list.append(button);
    });
    return details;
  }

  // ---------- cards in each field's section ----------

  function renderPinButton(container) {
    const button = container.querySelector('.forecast-pin');
    if (!button) return;
    const pinned = isPinned(container.dataset.site);
    button.setAttribute('aria-pressed', String(pinned));
    button.innerHTML = pinIcon + (pinned ? 'Στην κορυφή' : 'Καρφίτσωμα στην κορυφή');
    button.title = pinned ? 'Ξεκαρφίτσωμα από την κορυφή' : 'Να εμφανίζεται και στον πίνακα στην αρχή του οδηγού';
  }

  async function renderSection(container, site) {
    const head = document.createElement('div');
    head.className = 'forecast-head';
    const title = document.createElement('strong');
    const { overviewName, sectorLabel } = container.dataset;
    title.textContent = `Συνθήκες · ${overviewName || site.name}${sectorLabel ? ` · ${sectorLabel}` : ''}`;
    head.append(title);
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'forecast-pin';
    pin.addEventListener('click', () => setPinned(site.id, !isPinned(site.id)));
    const more = document.createElement('a');
    more.href = fullPageUrl(site, null, container);
    more.textContent = 'Λεπτομέρειες και ρυθμίσεις →';
    head.append(pin, more);
    const strip = document.createElement('div');
    strip.className = 'cc-strip';
    strip.append(message('Φόρτωση πρόγνωσης…'));
    const help = document.createElement('p');
    help.className = 'forecast-help-link';
    help.innerHTML = `<a href="${fullPageUrl(site, null, container)}#card-help">Τι δείχνουν οι κάρτες;</a>`;
    container.replaceChildren(head, strip, help);
    renderPinButton(container);
    Cards.attachCardTips(strip);
    try {
      const shown = C.fieldAsSet(site, settings);
      const { forecast, model, indexes, stale } = await siteForecast(shown);
      strip.replaceChildren(...indexes.map(({ date, index }) => {
        const card = Cards.dayCardMarkup(forecast, model, shown, index);
        const link = document.createElement('a');
        link.className = 'day-card';
        link.href = fullPageUrl(site, date, container);
        link.dataset.rating = card.rating;
        link.setAttribute('aria-label', card.ariaLabel);
        link.innerHTML = card.html;
        return link;
      }));
      if (stale) container.append(message('Αποθηκευμένη πρόγνωση: δεν ήταν δυνατή η ανανέωση.'));
    } catch (_) {
      strip.replaceChildren(message('Η πρόγνωση δεν είναι διαθέσιμη. Δοκιμάστε ξανά με σύνδεση στο διαδίκτυο.'));
    }
  }

  function sectionHeading(container) {
    let heading = container.previousElementSibling;
    while (heading && !/^H[1-6]$/.test(heading.tagName)) heading = heading.previousElementSibling;
    return heading;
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
    const heading = sectionHeading(container);
    const go = () => (heading || container).scrollIntoView();
    go();
    if (document.readyState !== 'complete') window.addEventListener('load', go, { once: true });
  }

  // Where the contents are not a column on the left (narrower than 1364px,
  // the breakpoint in theme.css), they come right after the title and push
  // the week's table far down. There the table and its heading move above
  // the contents; on wider screens they go back to their place in the text.
  function placeOverviewBeforeContents(overview) {
    const contents = document.querySelector('nav#TOC');
    const heading = document.getElementById('conditions-overview');
    if (!overview || !contents || !heading) return;
    const attribution = document.querySelector('.forecast-attribution');
    const home = document.createComment('conditions overview');
    heading.before(home);
    // Outside <main>; theme.css gives .overview-first main's side margins.
    const moved = document.createElement('section');
    moved.className = 'overview-first';
    const narrow = window.matchMedia('(max-width: 1363px)');
    const place = () => {
      if (narrow.matches) {
        moved.append(heading);
        if (attribution) moved.append(attribution);
        moved.append(overview);
        contents.before(moved);
      } else {
        home.after(heading, ...(attribution ? [attribution] : []), overview);
        moved.remove();
      }
    };
    place();
    narrow.addEventListener('change', place);
  }

  async function start() {
    const containers = [...document.querySelectorAll('.forecast[data-site]')];
    const overview = document.querySelector('.forecast-overview');
    if (!containers.length && !overview) return;
    placeOverviewBeforeContents(overview);
    const storedSettings = C.readStoredRecommendationSettings();
    settings = storedSettings.settings;
    savedProfile = storedSettings.profile;
    try {
      sites = await C.loadFieldConditions(new URL('field-conditions.json', base).href);
    } catch (_) {
      overview?.replaceChildren(message('Η πρόγνωση συνθηκών δεν είναι διαθέσιμη.'));
      return;
    }
    C.initializeFieldPreferences(settings, sites, savedProfile);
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
