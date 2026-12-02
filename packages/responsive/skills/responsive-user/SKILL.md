---
name: responsive-user
description: >
  MUST be loaded when encountering responsive directives or creating
  or editing HTML elements using @trunkjs/responsive, e.g.
  -md:d-none, md-xl:foo.bar, style-md="width:50%",
  md:width-[50%] or <tj-responsive>.
---

# TrunkJS Responsive – User

`@trunkjs/responsive` steuert DOM-Klassen und Inline-Styles
abhängig vom Viewport-Breakpoint.

## Breakpoints

| Breakpoint | xs | sm | md | lg | xl | xxl |
|------------|----|----|----|----|----|-----|
| Min. px | 0 | 576 | 768 | 992 | 1200 | 1400 |

Quelle: `@trunkjs/browser-utils`.
Untere Grenze inklusiv, obere exklusiv.

## Responsive Classes

| Syntax | Funktion |
|--------|----------|
| `foo` | Statische Klasse |
| `-md:foo` | Unterhalb md |
| `md:foo`, `md-:foo` | Ab md |
| `md-xl:foo` | md bis xl (exklusiv) |
| `md:foo.bar` | Mehrere Klassen |
| `a:md:b:xl:c` | a bis md, b bis xl, danach c |
| `:md:b:xl:c` | Chain ohne Ausgangsklasse |

HTML:

```html
<div class="d-none:md:d-block:xl:d-flex">Content</div>
```

Kramdown mit Content Pane:

```markdown
---
{: layout="div" .d-none:md:d-block:xl:d-flex}

Content
```

Gruppierte Klassen und Arbitrary Values über `class="..."` setzen,
da der TrunkJS-Kramdown-Kurzparser keine Punkte oder Klammern
innerhalb von Klassennamen unterstützt.

Direktiven bleiben im DOM erhalten. Aktive Klassen werden ergänzt,
inaktive entfernt. Responsive Klassen nicht zusätzlich statisch setzen.
Für exklusive Zustände Chain-Syntax bevorzugen.

## Responsive Styles

```html
<div style="width:100%;color:black"
     style-md="width:50%"
     style-xl="width:33%;color:red"></div>
```

`style-{bp}` gilt ab dem Breakpoint. Properties werden kumulativ
zusammengeführt; spätere Breakpoints überschreiben einzelne Properties.
Ohne `style-xs` werden ursprüngliche Werte als Fallback gespeichert,
fehlende Werte als `unset`.

## Runtime Arbitrary Values

Syntax: `utility-[value]`, CSS-Generierung zur Laufzeit.

| Beispiel | Funktion |
|----------|----------|
| `width-[100%]` | Statischer Wert |
| `md:text-size-[22px]` | Ab md |
| `width-[100%]:md:width-[50%]` | Exklusive Werte |
| `width-[calc(100%_-_2rem)]` | Leerzeichen als `_` |
| `grid-template-columns-[1fr_2fr]` | Mehrteiliger Wert |

`.` und `:` innerhalb von `[...]` sind keine Trennzeichen.
Aufeinanderfolgende Werte derselben Property als Chain definieren.

Unterstützte Utilities:

- `width`, `height`, jeweils auch `min-` und `max-`, `aspect-ratio`
- `margin`, `padding`, jeweils auch `-top`, `-right`, `-bottom`, `-left`
- `gap`, `row-gap`, `column-gap`
- `font-size`, `text-size` (Alias), `line-height`, `letter-spacing`
- `top`, `right`, `bottom`, `left`, `inset`
- `flex-basis`, `grid-template-columns`, `grid-template-rows`
- `border-radius`, `border-width`, `opacity`, `z-index`

Nicht unterstützt: andere Properties, ungültige CSS-Werte,
`url()`, `image-set()`, Semikolons, geschweifte Klammern, Steuerzeichen.

## Styling-Priorität

1. Vorhandene Semantic-/Utility-Klassen.
2. Responsive-Syntax mit vorhandenen Klassen.
3. Elementbezogene Werte über `style-{bp}`.
4. Arbitrary Values als seltene Escape Hatch, wenn die Klassensyntax
   klarer ist.

Wiederkehrende Werte als Utility oder Design Token definieren.
Keine eigenen Resize-Listener oder Media Queries, wenn das
Verhalten mit Responsive-Direktiven abbildbar ist.
