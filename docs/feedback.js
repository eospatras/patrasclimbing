/* feedback.js: feedback from readers, collected with Tally forms.

   GuideFeedback.open(formId, fields, { onSubmit }) opens a Tally form as a
   popup over the page, with `fields` in its hidden fields, so what the
   feedback is about travels with it and cannot be edited. The Tally widget
   (https://tally.so/widgets/embed.js) is loaded only when someone asks for a
   form. If it cannot load, the form opens in a new tab, the fields in its URL.

   On the guide, every route table (marked by routes.lua with data-routes,
   its pitch rows with the class "pitch") gets a comment button on each route
   and, under the table, a link for the sector. Both open the guide's form (guideFormId); its hidden fields are
   kind ("route" or "sector"), area, sector, table, number, route, grade and
   page. The area and sector are the headings the table sits under. With
   guideFormId empty, no button or link is added. */
(function () {
  'use strict';

  const guideFormId = 'yXyZ8B';
  const widgetUrl = 'https://tally.so/widgets/embed.js';

  let widget = null;
  function loadWidget() {
    if (window.Tally) return Promise.resolve(window.Tally);
    widget ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = widgetUrl;
      script.async = true;
      script.onload = () => window.Tally ? resolve(window.Tally) : reject(new Error('Tally widget missing'));
      script.onerror = () => { widget = null; reject(new Error('Tally widget failed to load')); };
      document.head.append(script);
    });
    return widget;
  }

  async function open(formId, fields, { onSubmit } = {}) {
    try {
      const tally = await loadWidget();
      tally.openPopup(formId, { layout: 'modal', width: 560, hiddenFields: fields, autoClose: 2500, onSubmit });
    } catch (_) {
      const url = new URL(`https://tally.so/r/${formId}`);
      Object.entries(fields).forEach(([name, value]) => url.searchParams.set(name, value));
      window.open(url.toString(), '_blank', 'noopener');
    }
  }

  window.GuideFeedback = { open };

  // Guide ---------------------------------------------------------------------

  const text = element => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
  // A heading's own text, without its section number.
  function headingText(heading) {
    if (!heading) return '';
    const copy = heading.cloneNode(true);
    copy.querySelectorAll('.header-section-number').forEach(number => number.remove());
    return text(copy);
  }

  // Where each route table sits: the area (its h1) and the sector, the
  // headings between the area and the table ("Χατζούρι - Κάτω τοίχος ›
  // Δεξιά"), without the generic "Διαδρομές"; the area itself when none is
  // left. One pass over the headings and tables in page order.
  function tablePlaces() {
    const places = new Map();
    const open = [];
    for (const element of document.querySelectorAll('main h1, main h2, main h3, main h4, table[data-routes]')) {
      if (element.tagName === 'TABLE') {
        const area = open[0]?.level === 1 ? open[0].text : '';
        const below = open.filter(({ level }) => level > 1).map(({ text }) => text)
          .filter(name => name !== 'Διαδρομές');
        places.set(element, { area, sector: below.join(' › ') || area, anchor: open[open.length - 1]?.id ?? '' });
        continue;
      }
      const level = Number(element.tagName[1]);
      while (open.length && open[open.length - 1].level >= level) open.pop();
      open.push({ level, text: headingText(element), id: element.id });
    }
    return places;
  }

  const commentIcon = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">'
    + '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z" '
    + 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';

  // The guide has hundreds of routes: their buttons are copies of one
  // prepared button, and a single listener on the page handles every click.
  function addGuideFeedback() {
    if (!guideFormId) return;
    const places = tablePlaces();
    const fieldsFor = (table, place) => ({
      area: place.area,
      sector: place.sector,
      table: table.dataset.routes,
      page: `${location.origin}${location.pathname}${place.anchor ? `#${place.anchor}` : ''}`
    });

    const routeButton = document.createElement('button');
    routeButton.type = 'button';
    routeButton.className = 'route-feedback';
    routeButton.title = 'Σχόλιο ή διόρθωση για τη διαδρομή';
    routeButton.innerHTML = commentIcon;
    const sectorLink = document.createElement('p');
    sectorLink.className = 'sector-feedback';
    sectorLink.innerHTML = `<button type="button">${commentIcon}<span></span></button>`;

    places.forEach((place, table) => {
      for (const row of table.querySelectorAll('tbody tr')) {
        const nameCell = row.cells[1];
        // A pitch belongs to the route above it.
        if (row.classList.contains('pitch') || !nameCell) continue;
        const button = routeButton.cloneNode(true);
        button.setAttribute('aria-label', `Σχόλιο ή διόρθωση για τη διαδρομή «${text(nameCell)}»`);
        nameCell.append(' ', button);
      }
      const link = sectorLink.cloneNode(true);
      link.querySelector('span').textContent = `Σχόλιο ή διόρθωση: ${place.sector}`;
      table.after(link);
    });

    document.addEventListener('click', event => {
      const routeClicked = event.target.closest('.route-feedback');
      const sectorClicked = !routeClicked && event.target.closest('.sector-feedback button');
      if (!routeClicked && !sectorClicked) return;
      const table = routeClicked
        ? routeClicked.closest('table[data-routes]')
        : sectorClicked.closest('.sector-feedback').previousElementSibling;
      const place = places.get(table);
      if (!place) return;
      if (sectorClicked) {
        open(guideFormId, { ...fieldsFor(table, place), kind: 'sector' });
        return;
      }
      const [numberCell, nameCell, gradeCell] = routeClicked.closest('tr').cells;
      open(guideFormId, {
        ...fieldsFor(table, place), kind: 'route', number: text(numberCell).replace(/\.$/, ''), route: text(nameCell), grade: text(gradeCell)
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addGuideFeedback);
  else addGuideFeedback();
})();
