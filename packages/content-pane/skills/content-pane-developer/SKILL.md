---
name: content-pane-developer
description: >
  MUST be read when developing, integrating, testing or debugging
  @trunkjs/content-pane and its layout components.
  Covers SubLayoutApplyMixin, automatic slot assignment,
  nested layouts, pre-parsers and Demo Viewer integration.
  Requires content-pane-user.
---

# Content Pane – Developer

Vor Bearbeitung [content-pane-user](../content-pane-user/SKILL.md)
vollständig laden.

## 1. Layout-Komponenten

`SubLayoutApplyMixin` für automatische Slot-Zuweisung
und Nested Layouts verwenden.

```typescript
import { html, LitElement } from 'lit';
import { SubLayoutApplyMixin } from '@trunkjs/content-pane';

class CardRow extends SubLayoutApplyMixin(LitElement) {
  protected render() {
    return html`
      <slot name="header"
            data-query="@var(--header-selector) | :scope > h2">
      </slot>
      <slot data-query=":scope > section"
            data-set-attribute-layout="nte-card">
      </slot>
    `;
  }
}

customElements.define('card-row', CardRow);
```

### Shadow-DOM-Attribute

| Attribut / Syntax | Funktion |
|-------------------|----------|
| `name` | Ziel-Slot |
| `data-query` | Light-DOM-Elemente selektieren |
| `data-set-attribute-*` | Fehlende Attribute setzen |
| `data-set-attribute-layout` | Nested Layout setzen |
| `selector1 \| selector2` | Selector-Alternativen |
| `@var(--selector)` | Selektor aus CSS-Variable beziehen |

### Zuweisungsregeln

- Direkte Kinder über `:scope > ...` selektieren.
- Alle Treffer der ersten erfolgreichen Alternative verwenden.
- Benannte Slots nur automatisch befüllen, wenn leer.
- Default-Slots ebenfalls verarbeiten.
- Explizite Slot-Zuweisungen und vorhandene Attribute nicht überschreiben.
- CSS-Variablen nach statischen Zuweisungen auswerten bzw. zuweisen.
- Variable Zuweisungen dürfen automatische Slot-Zuweisungen überschreiben.
- Auflösung einmalig in `firstUpdated()`.

### CSS-Selector-Variablen

```css
card-row {
  --header-selector: :scope > h3;
}
```

- `@var(...)` muss eine vollständige Alternative sein.
- CSS-Selektorwerte nicht in Anführungszeichen setzen.
- Fehlende, leere, ungültige oder nicht passende Alternativen überspringen.
- Ungültige Selektoren als Fehler loggen.

## 2. Layout-Transformation

- Custom Elements vor der Transformation registrieren.
- `layout` wird nach Transformation durch `layoutOrig` ersetzt.
- `beforeLayoutCallback()` mit Rückgabewert `false` verhindert
  die sofortige Transformation untergeordneter Layouts.
- `SubLayoutApplyMixin` nutzt dieses Verhalten und transformiert
  Nested Layouts nach der Slot-Zuweisung.
- `applyLayout()` übernimmt Element-Kinder, keine direkten Textknoten.
  Direkte Layout-Transformationen von Standardelementen daher vermeiden,
  wenn deren Textknoten erhalten bleiben müssen.

## 3. Pre-Parser

`TextBlockPreParser` und `ContentPanePreParser` sind öffentliche Exports.

Pre-Parser werden vor der Section-Bildung ausgeführt.
`text-block` ist standardmäßig deaktiviert.
Parserfehler werden als Warnung protokolliert.

## 4. Integration

```typescript
import '@trunkjs/content-pane';
```

Gerendertes Markdown innerhalb von `<tj-content-pane>` bereitstellen.

Bei Jekyll YAML-Front-Matter beibehalten.
Das Front-Matter-Layout ist unabhängig von Content-Pane-Layouts.

## 5. Demo Viewer

```typescript
import '@trunkjs/content-pane';
import { defineDemo } from '@trunkjs/demo-viewer';
import markdown from './example.md?raw';

export default defineDemo({
  title: 'Content Pane Example',
  markdown,
  wrapper_html: '<tj-content-pane>{{content}}</tj-content-pane>',
});
```

- Markdown wird durch `@trunkjs/ast-markdown` konvertiert.
- Keinen zusätzlichen Markdown-Loader einsetzen.
- HTML oder `render(root)` nur verwenden, wenn Markdown nicht ausreicht.
- `pre-parser="text-block"` nur bei entsprechenden Demos aktivieren.
- Automatische Slot-Zuweisungen in Beispielen nicht durch explizite
  Slot-Attribute ersetzen.

## 6. Debugging

| API | Funktion |
|-----|----------|
| `skip-layout` | Nur Section Tree erzeugen |
| `afterArrange` | Event nach Tree-Bildung, vor Layout-Transformation |
| `layoutOrig` | Ursprünglicher Layout-Ausdruck |

Prüfreihenfolge:

1. Section Tree und Layout-Indizes kontrollieren.
2. Layout-Transformation und Custom-Element-Registrierung prüfen.
3. Direkte Light-DOM-Kinder, Shadow-DOM-Slots und `data-query` prüfen.
4. Nested Layouts und Browser-Konsole kontrollieren.
