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

  // Where a table sits: the area (its h1) and the sector, the headings
  // between the area and the table ("Χατζούρι - Κάτω τοίχος › Δεξιά"),
  // without the generic "Διαδρομές"; the area itself when none is left.
  function headingsAbove(table) {
    const open = [];
    for (const heading of document.querySelectorAll('main h1, main h2, main h3, main h4')) {
      if (!(heading.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
      const level = Number(heading.tagName[1]);
      while (open.length && open[open.length - 1].level >= level) open.pop();
      open.push({ level, heading });
    }
    const area = open[0]?.level === 1 ? headingText(open[0].heading) : '';
    const below = open.filter(({ level }) => level > 1).map(({ heading }) => headingText(heading))
      .filter(name => name !== 'Διαδρομές');
    return { area, sector: below.join(' › ') || area, anchor: open[open.length - 1]?.heading.id ?? '' };
  }

  const commentIcon = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">'
    + '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z" '
    + 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';

  function addGuideFeedback() {
    if (!guideFormId) return;
    document.querySelectorAll('table[data-routes]').forEach(table => {
      const place = headingsAbove(table);
      const base = {
        area: place.area,
        sector: place.sector,
        table: table.dataset.routes,
        page: `${location.origin}${location.pathname}${place.anchor ? `#${place.anchor}` : ''}`
      };

      table.querySelectorAll('tbody tr').forEach(row => {
        const [numberCell, nameCell, gradeCell] = row.cells;
        // A pitch belongs to the route above it.
        if (row.classList.contains('pitch') || !nameCell) return;
        const route = text(nameCell);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'route-feedback';
        button.title = 'Σχόλιο ή διόρθωση για τη διαδρομή';
        button.setAttribute('aria-label', `Σχόλιο ή διόρθωση για τη διαδρομή «${route}»`);
        button.innerHTML = commentIcon;
        button.addEventListener('click', () => open(guideFormId, {
          ...base, kind: 'route', number: text(numberCell).replace(/\.$/, ''), route, grade: text(gradeCell)
        }));
        nameCell.append(' ', button);
      });

      const link = document.createElement('p');
      link.className = 'sector-feedback';
      const button = document.createElement('button');
      button.type = 'button';
      button.innerHTML = `${commentIcon}<span></span>`;
      button.querySelector('span').textContent = `Σχόλιο ή διόρθωση: ${place.sector}`;
      button.addEventListener('click', () => open(guideFormId, { ...base, kind: 'sector' }));
      link.append(button);
      table.after(link);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addGuideFeedback);
  else addGuideFeedback();
})();
