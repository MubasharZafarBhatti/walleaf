# Rebuild the static picker art after changing swatches.json on Windows.
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$themes = Get-Content (Join-Path $root "src/theme/swatches.json") -Raw | ConvertFrom-Json
$target = Join-Path $root "assets/themes"
$null = New-Item -ItemType Directory -Force -Path $target

function Paint-ThemeShape($brush, [scriptblock]$draw) {
  $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
  try {
    & $draw $path
    $path.CloseFigure()
    $canvas.FillPath($brush,$path)
  } finally { $path.Dispose() }
}

foreach ($item in $themes.PSObject.Properties) {
  $art = [System.Drawing.Bitmap]::new(480,240)
  $canvas = [System.Drawing.Graphics]::FromImage($art)
  $brushes = foreach ($hex in $item.Value) {
    [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($hex))
  }
  $sky,$primary,$soft,$secondary,$sun = $brushes[0,2,6,7,8]
  $stem = [System.Drawing.Pen]::new($sky,1.7)
  try {
    $canvas.SmoothingMode = 'AntiAlias'
    $canvas.ScaleTransform(3,3)
    $canvas.Clear($sky.Color)
    $canvas.FillEllipse($sun,21,18,22,22)
    if ($sky.Color.GetBrightness() -lt 0.5) {
      $canvas.FillEllipse($sky,27,15,20,20)
      $canvas.FillEllipse($sun,53.6,22.6,2.8,2.8)
      $canvas.FillEllipse($sun,47,38,2,2)
    }
    Paint-ThemeShape $soft { param($p)
      $p.AddBezier(0,65,18.67,48.33,43.33,45.33,74,56)
      $p.AddBezier(74,56,104.67,66.67,133.33,62.67,160,44)
      $p.AddLine(160,80,0,80)
    }
    Paint-ThemeShape $secondary { param($p)
      $p.AddBezier(0,75,48,78,92,26,160,40)
      $p.AddLine(160,80,0,80)
    }
    Paint-ThemeShape $primary { param($p)
      $p.AddBezier(0,56,70,55,75,90,160,60)
      $p.AddLine(160,80,0,80)
    }
    Paint-ThemeShape $primary { param($p)
      $p.AddBezier(97,63,99,39,113,24,139,18)
      $p.AddBezier(139,18,134.33,42.67,120.33,57.67,97,63)
    }
    Paint-ThemeShape $soft { param($p)
      $p.AddBezier(97,62,79,59.33,69.33,48.67,68,30)
      $p.AddBezier(68,30,86.67,32,96.33,42.67,97,62)
    }
    $stem.StartCap = $stem.EndCap = 'Round'
    $canvas.DrawBezier($stem,94,73,96.67,59,107,45,125,31)
    $canvas.DrawLine($stem,98,60,80,42)
    $art.Save((Join-Path $target ($item.Name.ToLowerInvariant()+".png")), [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $stem.Dispose()
    foreach ($brush in $brushes) { $brush.Dispose() }
    $canvas.Dispose()
    $art.Dispose()
  }
}
