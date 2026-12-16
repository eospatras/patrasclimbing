-- The web page only (conf/html.yaml): point each photo at its smaller WebP
-- copy made by scripts/web_images.py, give it its width and height so the page
-- keeps its place while photos load, and load it only when it is near the
-- screen. The PDF keeps the original photos.
--
-- Charts (pandoc-plot SVGs) are left as they are: they are small, and
-- without known sizes loading them late would make the page jump.
--
-- Without web-images.lua (the script has not run) photos keep their
-- original files.

local ok, copies = pcall(dofile, 'web-images.lua')
if not ok then
  io.stderr:write('web-images.lua not found; run scripts/web_images.py for smaller photos.\n')
  copies = {}
end

function Image(img)
  -- Names with spaces arrive encoded (%20).
  local name = img.src:match('([^/]+)$'):gsub('%%(%x%x)', function(hex)
    return string.char(tonumber(hex, 16))
  end)
  local copy = copies[name]
  if copy then
    img.src = copy.src
    -- theme.css already makes every image the column's width; the numbers
    -- only give the browser the shape to reserve.
    img.attributes.width = tostring(copy.width)
    img.attributes.height = tostring(copy.height)
    img.attributes.loading = 'lazy'
    img.attributes.decoding = 'async'
    return img
  end
end
