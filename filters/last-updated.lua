--[[ last-updated.lua: writes the date the guide was built.

The empty span

    []{.last-updated}

becomes "Τελευταία ενημέρωση: 15 Δεκεμβρίου 2026", the date of the build.
The guide is rebuilt only when something in it has changed (see the
workflow's "Check whether the guide needs rebuilding" step), so that is
the date of its last change. Dates are in Greece's time zone.
]]

local months = { 'Ιανουαρίου', 'Φεβρουαρίου', 'Μαρτίου', 'Απριλίου', 'Μαΐου', 'Ιουνίου',
                 'Ιουλίου', 'Αυγούστου', 'Σεπτεμβρίου', 'Οκτωβρίου', 'Νοεμβρίου', 'Δεκεμβρίου' }

-- Today's date in Athens: UTC plus 2 hours, or 3 from the last Sunday of
-- March to the last Sunday of October (both at 01:00 UTC).
local function athens_today()
  local now = os.time()
  local utc = os.date('!*t', now)
  local function last_sunday(month)
    local day = 31
    while os.date('!*t', os.time({ year = utc.year, month = month, day = day, hour = 12 })).wday ~= 1 do
      day = day - 1
    end
    return day
  end
  local summer_from = { month = 3, day = last_sunday(3) }
  local summer_to = { month = 10, day = last_sunday(10) }
  local function after(mark) return utc.month > mark.month or (utc.month == mark.month and (utc.day > mark.day or (utc.day == mark.day and utc.hour >= 1))) end
  local offset = (after(summer_from) and not after(summer_to)) and 3 or 2
  return os.date('!*t', now + offset * 3600)
end

function Span(span)
  if not span.classes:includes('last-updated') then return nil end
  local today = athens_today()
  return pandoc.Span(pandoc.Inlines(string.format('Τελευταία ενημέρωση: %d %s %d', today.day, months[today.month], today.year)),
    pandoc.Attr('', { 'last-updated' }))
end
