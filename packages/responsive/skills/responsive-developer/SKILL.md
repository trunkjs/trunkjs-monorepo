---
name: responsive-developer
description: >
  MUST be loaded when integrating, developing or debugging
  @trunkjs/responsive, runtime CSS generation or cascade layers.
  Requires responsive-user.
---

# TrunkJS Responsive – Developer

Zuerst [responsive-user](../responsive-user/SKILL.md) laden.

## Integration

```typescript
import '@trunkjs/responsive';
```

```html
<body>
  <tj-responsive>
    <!-- Application Content -->
  </tj-responsive>
</body>
```

- Zentralen Wrapper verwenden, keine zusätzlichen Wrapper.
- Viewport- statt Container-Breakpoints.
- MutationObserver verarbeitet neue und geänderte Light-DOM-Elemente.
- Shadow DOM wird nicht automatisch traversiert.

## Runtime CSS und Cascade Layer

```html
<tj-responsive layer="trunkjs.utilities">
  <div class="md:width-[50%]"></div>
</tj-responsive>
```

Generiertes CSS:

```css
@layer trunkjs.utilities {
  [class~="width-[50%]"] { width: 50%; }
}
```

- Keine Precompilation oder Source Scans.
- `layer` vor `connectedCallback()` setzen.
- Punktseparierte Layer-Namen zulässig; ohne Layer: unlayered.
- Ungültige Layer-Namen verhindern die Regelgenerierung.
- Bestehende Cascade-Layer-Reihenfolge beachten.
- Deduplizierung pro Document und Layer.
- CSS-Werte gegen Browser-CSS-Unterstützung validieren.

## Debugging

`<tj-responsive debug>` aktiviert diagnostische Ausgaben.

| Problem | Prüfen |
|---------|--------|
| Klasse fehlt | Breakpoint, Direktive, DOM-Klassen |
| Inline-Style falsch | Property-Merge, style-xs |
| Arbitrary Value fehlt | Allowlist, Syntax, CSS-Wert |
| CSS-Regel wirkungslos | Cascade Layer, Specificity |
| Element nicht verarbeitet | Wrapper, Light DOM, Mutation |

Generierte Regeln im Document Head:
`style[data-trunkjs-responsive-utilities]`, optional `data-layer`.

Browser-Konsole prüfen. Breakpoint-Wechsel in beide Richtungen testen.
