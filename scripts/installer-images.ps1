# Draws the installer bitmaps from the same shapes as app-icon.svg.
# Twice the size NSIS asks for (164x314 and 150x57), so they stay sharp on scaled displays.
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\src-tauri\installer'

function Color($hex) { [System.Drawing.ColorTranslator]::FromHtml($hex) }

function New-Canvas($width, $height) {
  $bitmap = New-Object System.Drawing.Bitmap $width, $height, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = 'AntiAlias'
  $graphics.TextRenderingHint = 'AntiAliasGridFit'
  $bitmap, $graphics
}

function Draw-Dot($g, $hex, $x, $y, $radius) {
  $brush = New-Object System.Drawing.SolidBrush (Color $hex)
  $g.FillEllipse($brush, [single]($x - $radius), [single]($y - $radius), [single](2 * $radius), [single](2 * $radius))
}

function Draw-Ring($g, $cx, $cy, $r, $track, $hub) {
  $box = New-Object System.Drawing.RectangleF ($cx - $r), ($cy - $r), (2 * $r), (2 * $r)
  $g.DrawEllipse((New-Object System.Drawing.Pen (Color $track), ($r * 0.245)), $box)
  $arc = New-Object System.Drawing.Pen (Color '#C87A2B'), ($r * 0.206)
  $arc.StartCap = 'Round'
  $arc.EndCap = 'Round'
  $g.DrawArc($arc, $box, -90, 270)
  Draw-Dot $g '#E89A47' ($cx - $r) $cy ($r * 0.168)
  Draw-Dot $g $hub $cx $cy ($r * 0.103)
  Draw-Dot $g '#9E5D1F' $cx $cy ($r * 0.052)
}

function Draw-Text($g, $text, $size, $style, $hex, $cx, $y) {
  $font = New-Object System.Drawing.Font 'Segoe UI', $size, $style, 'Pixel'
  $format = New-Object System.Drawing.StringFormat
  $format.Alignment = 'Center'
  $g.DrawString($text, $font, (New-Object System.Drawing.SolidBrush (Color $hex)), [single]$cx, [single]$y, $format)
}

$bitmap, $g = New-Canvas 328 628
$area = New-Object System.Drawing.Rectangle 0, 0, 328, 628
$g.FillRectangle((New-Object System.Drawing.Drawing2D.LinearGradientBrush $area, (Color '#0A0908'), (Color '#2A1C10'), 90), $area)
foreach ($r in 150, 215, 280) {
  $g.DrawEllipse((New-Object System.Drawing.Pen (Color '#241C15'), 2), 164 - $r, 236 - $r, 2 * $r, 2 * $r)
}
Draw-Ring $g 164 236 80 '#1D1A17' '#2A241F'
Draw-Text $g 'TimeTray' 46 'Bold' '#F5F0EA' 164 372
Draw-Text $g 'One click per task' 23 'Regular' '#B5A797' 164 434
$bitmap.Save("$out\sidebar.bmp", 'Bmp')

$bitmap, $g = New-Canvas 300 114
$g.Clear((Color '#FFFFFF'))
Draw-Ring $g 238 57 32 '#ECE6DF' '#D8CEC3'
$bitmap.Save("$out\header.bmp", 'Bmp')
