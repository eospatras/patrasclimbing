--[[ routes.lua: builds the route tables of the guide from YAML data.

A placeholder in the markdown

    ::: {.routes src="Καλόγρια/διαδρομές.yaml" table="kalogria_galazio_oneiro"}
    :::

is replaced by the table `kalogria_galazio_oneiro` of that YAML file.
The YAML of a table:

    kalogria_galazio_oneiro:
      widths: [1, 6, 1, 1, 2, 5]   # optional
      routes:
        - {number: "1.", name: Κουφάλα, grade: 7b+, length: 28μ, opened_by: Τορέλλι}
        - number: "5."
          name: Αίολος
          pitches:
            - {name: 1η σχοινιά, grade: 7a, length: 35μ, opened_by: Τορέλλι}

Every table has the same columns, headed as in `headings` below: number,
name, grade, length, opened_by, and notes only when a route or pitch of
the table has notes. Every value is markdown text; opened_by may be a list
of names, written "A - B" in the table. A number of digits only is written
with a full stop ("12" → "12."). A pitch is a row with an empty number
under its route. `widths` are relative column widths, in that order (like
the dashes of a pipe table's separator line); leave them out to let pandoc
choose.

Values that YAML would read as something other than text (e.g. "12.",
"5", "--") must be quoted. Runs before the other filters, for HTML and PDF.

A grade chart is written from the same data:

    ::: {.grade-chart src="Καλόγρια/διαδρομές.yaml" tables="kalogria_ourliaxto_1 kalogria_ourliaxto_2" caption="..."}
    :::

counts the routes of the listed tables (all tables of the file when `tables`
is left out) per grade and becomes a matplotlib block for pandoc-plot, drawn
by scripts/gradechart.py. Each route counts once, at its grade; a route
without a grade counts at its hardest pitch. A split grade ("7a+/7b") counts
at the harder one, UIAA grades at their French equivalent, and routes
without a readable grade ("?", "project") are left out. `scale="wide"` keeps
5b and 5c+ apart from the lowest bin, for area summaries.
]]

local fields = { 'number', 'name', 'grade', 'length', 'opened_by', 'notes' }
local headings = { '#', 'Όνομα', 'Βαθμός', 'Μήκος', 'Χαράκτης', 'Παρατηρήσεις' }
local cache = {}

local function load(src)
  if not cache[src] then
    local file = io.open(src, 'r')
    if not file then error('routes.lua: cannot open ' .. src) end
    local text = file:read('a')
    file:close()
    cache[src] = pandoc.read('---\n' .. text .. '\n---\n', 'markdown').meta
  end
  return cache[src]
end

-- Inlines of a value: text, or a list of texts joined with " - ".
local function inlines(value)
  if value == nil then return nil end
  if pandoc.utils.type(value) == 'List' then
    local joined = pandoc.Inlines({})
    for i, item in ipairs(value) do
      if i > 1 then joined:extend({ pandoc.Space(), pandoc.Str('-'), pandoc.Space() }) end
      joined:extend(item)
    end
    return joined
  end
  return value
end

local function cell(value)
  local content = inlines(value)
  if content == nil or #content == 0 then return pandoc.Cell({}) end
  return pandoc.Cell({ pandoc.Plain(content) })
end

local function row(entry, columns)
  local cells = {}
  for i = 1, columns do
    local value = entry[fields[i]]
    if fields[i] == 'number' and value and pandoc.utils.stringify(value):match('^%d+$') then
      value = pandoc.Inlines({ pandoc.Str(pandoc.utils.stringify(value) .. '.') })
    end
    cells[i] = cell(value)
  end
  return pandoc.Row(cells)
end

local function has_notes(spec)
  for _, route in ipairs(spec.routes or {}) do
    if route.notes then return true end
    for _, pitch in ipairs(route.pitches or {}) do
      if pitch.notes then return true end
    end
  end
  return false
end

local function build(spec, name)
  if not spec then error('routes.lua: no table ' .. name) end
  local columns = has_notes(spec) and #fields or #fields - 1
  local header = {}
  for i = 1, columns do header[i] = pandoc.Cell({ pandoc.Plain({ pandoc.Str(headings[i]) }) }) end

  -- Relative widths, as the dashes of a pipe table's separator line:
  -- each column gets its share of the total, exactly as pandoc computes it.
  local colspecs, total = {}, 0
  for i = 1, columns do
    if spec.widths then total = total + tonumber(pandoc.utils.stringify(spec.widths[i])) end
  end
  for i = 1, columns do
    local width = spec.widths and tonumber(pandoc.utils.stringify(spec.widths[i])) / total or nil
    colspecs[i] = { pandoc.AlignDefault, width }
  end

  local rows = {}
  for _, route in ipairs(spec.routes or {}) do
    rows[#rows + 1] = row(route, columns)
    for _, pitch in ipairs(route.pitches or {}) do
      rows[#rows + 1] = row(pitch, columns)
    end
  end

  return pandoc.Table(
    { long = {}, short = nil },
    colspecs,
    pandoc.TableHead({ pandoc.Row(header) }),
    { { attr = pandoc.Attr(), body = rows, head = {}, row_head_columns = 0 } },
    pandoc.TableFoot()
  )
end

-- Grades ------------------------------------------------------------------

local uiaa_to_french = {
  ['IV'] = '4c', ['IV+'] = '5a', ['V'] = '5a+', ['V+'] = '5b', ['VI-'] = '5c',
  ['VI'] = '6a', ['VI+'] = '6a+', ['VII-'] = '6b', ['VII'] = '6b+',
  ['VII+'] = '6c', ['VIII-'] = '6c+', ['VIII'] = '7a', ['VIII+'] = '7a+',
  ['IX-'] = '7b', ['IX'] = '7b+', ['IX+'] = '7c', ['X-'] = '7c+', ['X'] = '8a',
  ['X+'] = '8a+', ['XI-'] = '8b', ['XI'] = '8b+', ['XI+'] = '8c', ['XII-'] = '8c+',
}

-- French grades in order, 4a to 9c+, and the rank of each.
local rank = {}
do
  local n = 0
  for number = 4, 9 do
    for _, letter in ipairs({ 'a', 'b', 'c' }) do
      for _, suffix in ipairs({ '', '+' }) do
        n = n + 1
        rank[number .. letter .. suffix] = n
      end
    end
  end
end

local scales = {
  french = { '~5b', '5c', '6a', '6a+', '6b', '6b+', '6c', '6c+', '7a', '7a+', '7b',
             '7b+', '7c', '7c+', '8a', '8a+', '8b', '8b+', '8c', '8c+' },
  wide = { '~5b', '5b', '5c', '5+', '6a', '6a+', '6b', '6b+', '6c', '6c+', '7a', '7a+',
           '7b', '7b+', '7c', '7c+', '8a', '8a+', '8b', '8b+', '8c', '8c+' },
}

local function standalone(text, first, last)
  return not text:sub(first - 1, first - 1):match('%w') and not text:sub(last + 1, last + 1):match('%w')
end

-- The hardest grade written in a cell, as a French grade, or nil.
-- "7a/+" means 7a/7a+ and "7a+/b" means 7a+/7b.
local function hardest(text)
  text = text:gsub('([4-9][a-c])/%+', '%1+')
  text = text:gsub('([4-9])([a-c]%+*)/([a-c])', '%1%2/%1%3')
  local best
  local function consider(grade)
    if grade and (not best or rank[grade] > rank[best]) then best = grade end
  end
  local at = 1
  while true do
    local first, last, grade, plus = text:find('([4-9][a-c])(%+*)', at)
    if not first then break end
    if standalone(text, first, last) then consider(grade .. (plus ~= '' and '+' or '')) end
    at = last + 1
  end
  at = 1
  while true do
    local first, last, numeral, sign = text:find('([IVX]+)([+-]?)', at)
    if not first then break end
    if standalone(text, first, last) then consider(uiaa_to_french[numeral .. sign]) end
    at = last + 1
  end
  return best
end

local function bin(grade, labels)
  local wanted = grade
  if grade == '5c+' then wanted = '5+' end
  for i, label in ipairs(labels) do
    if label == wanted then return i end
  end
  if rank[grade] < rank['5c'] and labels[1] == '~5b' then return 1 end
  return nil
end

local function route_grade(route)
  local grade = route.grade and hardest(pandoc.utils.stringify(route.grade))
  if grade then return grade end
  for _, pitch in ipairs(route.pitches or {}) do
    local pitch_grade = pitch.grade and hardest(pandoc.utils.stringify(pitch.grade))
    if pitch_grade and (not grade or rank[pitch_grade] > rank[grade]) then grade = pitch_grade end
  end
  return grade
end

local function grade_chart(div)
  local src = div.attributes.src
  local data = load(src)
  local names = {}
  if div.attributes.tables then
    for name in div.attributes.tables:gmatch('%S+') do names[#names + 1] = name end
  else
    for name in pairs(data) do names[#names + 1] = name end
  end
  local labels = scales[div.attributes.scale or 'french']
  if not labels then error('routes.lua: unknown scale ' .. div.attributes.scale) end
  local counts = {}
  for i = 1, #labels do counts[i] = 0 end
  for _, name in ipairs(names) do
    if not data[name] then error('routes.lua: no table ' .. name .. ' in ' .. src) end
    for _, route in ipairs(data[name].routes or {}) do
      local grade = route_grade(route)
      local i = grade and bin(grade, labels)
      if i then counts[i] = counts[i] + 1 end
    end
  end
  local quoted = {}
  for i, label in ipairs(labels) do quoted[i] = '"' .. label .. '"' end
  local code = 'grade_chart([' .. table.concat(quoted, ', ') .. '],\n            ['
    .. table.concat(counts, ', ') .. '])\n'
  return pandoc.CodeBlock(code, pandoc.Attr('', { 'matplotlib' }, {
    { 'preamble', 'scripts/gradechart.py' },
    { 'format', 'SVG' },
    { 'caption', div.attributes.caption or '' },
  }))
end

function Div(div)
  if div.classes:includes('grade-chart') then return grade_chart(div) end
  if not div.classes:includes('routes') then return nil end
  local src, name = div.attributes.src, div.attributes.table
  return build(load(src)[name], name)
end
