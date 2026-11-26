# Fonts

## Anak Gedong

- **Designer:** Khurasan (khurasanstudio.com)
- **Style:** Regular 400 (single weight — no bold/italic in the family)
- **License:** Free for personal **and** commercial use, per the "More Info" file
  shipped with the download. Contact: hi@khurasanstudio.com
  License page: https://khurasanstudio.com/license/
- **Source:** https://www.1001fonts.com/anak-gedong-font.html
  (also on Creative Fabrica, Fontspace, Deeezy)

Files:

| File | Size | Purpose |
| --- | --- | --- |
| `AnakGedong-Regular.woff2` | ~21 KB | Primary web font (`@font-face`). |
| `AnakGedong-Regular.ttf` | ~46 KB | Fallback for anything without WOFF2 support. |
| `preview-light.png`, `preview-dark.png` | — | How the headings look in the app, both themes. |

The `.woff2` is the original TTF re-wrapped (lossless, no subsetting, no glyph
changes) with `fonttools`, so all 116 glyphs are preserved.

### How it is used

`index.html` declares the family once, near the top of `<style>`:

```css
@font-face{
  font-family:"Anak Gedong";
  src:url("fonts/AnakGedong-Regular.woff2") format("woff2"),
      url("fonts/AnakGedong-Regular.ttf") format("truetype");
  font-weight:400;
  font-display:swap;
}
```

Then three CSS variables decide where each face is used:

```css
--font-display: "Anak Gedong", Georgia, …serif;   /* headings, titles, brand */
--font-body:    ui-sans-serif, system-ui, …;      /* everything else        */
--font-num:     Georgia, …serif;                  /* clocks, timers, stats  */
```

Anak Gedong is a display face, so it is applied to headings only: `h1`,
`.card-title`, `.cal-title`, `.day-title`, `.modal h2`, `.focus-name`.
Clocks and countdowns keep the serif `--font-num` because Anak Gedong's digits
are proportional (its `1` is 414 units wide vs `8` at 707), which would make a
counting timer jitter between frames.

Because the family ships only one weight, those rules use `font-weight:400` —
asking for 600/700 would make the browser fake-bold the glyphs and muddy the
already-chunky strokes.

### Coverage

Basic Latin (`U+0020–007E`) plus a few symbols: `U+00A0`, `¢ £ ¤ ¥`,
`U+00AD`, `±`, `×`, `÷`, `‘ ’ “ ”`, `…`, `€`, `™`, `−`.
No accented Latin-1 letters (é, ñ, ü…), no em dash, no arrows.

Anything outside that range (accented event names, emoji in titles, `—`)
automatically falls back to Georgia through the `--font-display` stack, so
nothing renders as tofu.

### Changing the scope

- Use it **everywhere**: change `--font-body` to `var(--font-display)`.
- Use it on the **timers** too: swap `--font-num` to `var(--font-display)`,
  then expect proportional digits (add `font-variant-numeric:tabular-nums` will
  *not* help — the font has no `tnum` feature).
