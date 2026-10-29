# Builds public/assets/sccg-logo-holo.png: cropped SCCG logo recoloured as an iridescent hologram on transparent background.
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class Holo {
  static void Hsv(double h, double s, double v, out int r, out int g, out int b) {
    h = ((h % 360) + 360) % 360; double c = v * s, x = c * (1 - Math.Abs((h / 60) % 2 - 1)), m = v - c;
    double rr = 0, gg = 0, bb = 0;
    if (h < 60) { rr = c; gg = x; } else if (h < 120) { rr = x; gg = c; } else if (h < 180) { gg = c; bb = x; }
    else if (h < 240) { gg = x; bb = c; } else if (h < 300) { rr = x; bb = c; } else { rr = c; bb = x; }
    r = (int)((rr + m) * 255); g = (int)((gg + m) * 255); b = (int)((bb + m) * 255);
  }
  public static void Build(string src, string dst, int targetW) {
    using (var orig = new Bitmap(src)) {
      int minX = orig.Width, minY = orig.Height, maxX = 0, maxY = 0;
      var d0 = orig.LockBits(new Rectangle(0, 0, orig.Width, orig.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
      var px = new byte[d0.Stride * orig.Height]; Marshal.Copy(d0.Scan0, px, 0, px.Length); orig.UnlockBits(d0);
      for (int y = 0; y < orig.Height; y++) for (int x = 0; x < orig.Width; x++) {
        int i = y * d0.Stride + x * 4; int mn = Math.Min(px[i], Math.Min(px[i + 1], px[i + 2]));
        if (px[i + 3] > 20 && mn < 200) { if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y; }
      }
      int pad = 12; minX = Math.Max(0, minX - pad); minY = Math.Max(0, minY - pad);
      maxX = Math.Min(orig.Width - 1, maxX + pad); maxY = Math.Min(orig.Height - 1, maxY + pad);
      var crop = new Rectangle(minX, minY, maxX - minX + 1, maxY - minY + 1);
      int tw = targetW, th = (int)Math.Round(crop.Height * (double)targetW / crop.Width);
      using (var scaled = new Bitmap(tw, th, PixelFormat.Format32bppArgb)) {
        using (var gr = Graphics.FromImage(scaled)) {
          gr.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
          gr.DrawImage(orig, new Rectangle(0, 0, tw, th), crop, GraphicsUnit.Pixel);
        }
        var d = scaled.LockBits(new Rectangle(0, 0, tw, th), ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        var p = new byte[d.Stride * th]; Marshal.Copy(d.Scan0, p, 0, p.Length);
        for (int y = 0; y < th; y++) for (int x = 0; x < tw; x++) {
          int i = y * d.Stride + x * 4;
          double b0 = p[i], g0 = p[i + 1], r0 = p[i + 2];
          double ink = 1 - Math.Min(r0, Math.Min(g0, b0)) / 255.0;
          ink = Math.Min(1, Math.Max(0, (ink - 0.06) / 0.94));
          if (ink <= 0 || p[i + 3] == 0) { p[i] = p[i + 1] = p[i + 2] = p[i + 3] = 0; continue; }
          double t = (x + y * 0.6) / (tw + th * 0.6);
          double hue = 190 + 300 * t + 25 * Math.Sin((x - y) * 0.05);
          double shine = 0.5 + 0.5 * Math.Sin((x + y) * 0.035);
          int hr, hg, hb; Hsv(hue, 0.42 - 0.18 * shine, 0.86 + 0.14 * shine, out hr, out hg, out hb);
          // keep a hint of the brand colour so the mark stays recognisable
          p[i + 2] = (byte)(hr * 0.8 + r0 * 0.2); p[i + 1] = (byte)(hg * 0.8 + g0 * 0.2); p[i] = (byte)(hb * 0.8 + b0 * 0.2);
          p[i + 3] = (byte)(ink * 235);
        }
        Marshal.Copy(p, 0, d.Scan0, p.Length); scaled.UnlockBits(d);
        scaled.Save(dst, ImageFormat.Png);
      }
    }
  }
}
"@
$root = Split-Path -Parent $PSScriptRoot
[Holo]::Build((Join-Path $root "public\assets\sccg-logo.png"), (Join-Path $root "public\assets\sccg-logo-holo.png"), 640)
Get-Item (Join-Path $root "public\assets\sccg-logo-holo.png") | Select-Object Name, Length
