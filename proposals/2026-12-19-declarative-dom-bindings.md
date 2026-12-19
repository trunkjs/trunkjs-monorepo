# Proposal: TrunkJS Bindings

| Datum | Benutzername | Kurzbeschreibung |
|---|---|---|
| 2026-12-19 | dermatthes | §§ 1–8: Proposal angelegt |

## § 1 Ziel

Bestehendes HTML und gerendertes Markdown abhängig von JavaScript-Daten anzeigen,
ausblenden und aktualisieren, ohne für einfache Bedingungen eine eigene Web Component
oder ein vollständiges Template-Rendering zu benötigen.

Anwendungsfälle:

- Stellenanzeige auf der Startseite anzeigen, wenn die Karriereseite veröffentlicht ist.
- Optionale Formularfelder abhängig von einem oder mehreren Eingabewerten anzeigen.
- Formularwerte oder berechnete Texte direkt im DOM ausgeben.
- Content im Page Builder unabhängig von der aktuellen Sichtbarkeitsbedingung bearbeiten.

## § 2 Architektur und Entwicklerregeln

Neues eigenständiges Package `@trunkjs/bindings` im TrunkJS-Monorepo.

| Package | Verantwortung |
|---|---|
| Bindings | Attributverarbeitung, Auswertung und DOM-Lifecycle |
| Scope | Reaktive Datenbasis; vorhandene Runtime nach Möglichkeit wiederverwenden |
| Form | Formwerte und Update-Events |
| Content Pane | Section Tree; bestehende Section-Attribute weiterreichen |
| Responsive | Breakpoints und responsive Styles |
| Prolit | Vollständiges Template-Rendering |
| ThemeJS2 | Jekyll-Seitenstatus und Theme-Integration |

Alpine.js ist die Referenz für Syntax, Semantik und spätere Erweiterungen.
Bindings stellt bewusst eine begrenzte Teilmenge bereit und ergänzt sie bei Bedarf
um TrunkJS-spezifische Helper und Direktiven. Keine vollständige Alpine-Kompatibilität
versprechen. Eigene Ergänzungen dokumentieren. Alpine und Bindings dürfen dieselben
`x-*`-Attribute nicht gleichzeitig verarbeiten.

Keine Abhängigkeit von ThemeJS2, Nextrap, Content Pane oder Prolit. Gemeinsame
Scope-, Evaluator- und Lifecycle-Mechanismen vor einer Neuimplementierung prüfen.

## § 3 Direktiven der ersten Version

| Attribut | Wirkung |
|---|---|
| `x-show="expression"` | Bei truthy anzeigen; Element und Zustand bleiben erhalten |
| `x-hide="expression"` | Bei truthy ausblenden; Ergänzung zu Alpine |
| `x-if="expression"` | Template-Inhalt bei truthy erzeugen, sonst entfernen |
| `x-text="expression"` | Ausdruck als Textinhalt ausgeben |
| `x-transition[="name"]` | Optionale Enter-/Leave-Transition |

Show und Hide verwenden das native `hidden`-Attribut und müssen mit den
Display-Styles vorhandener Web Components funktionieren. Pro Element nur eine
Sichtbarkeitsdirektive verwenden; Konflikte diagnostizieren. Keine Änderung
fremder Sichtbarkeitszustände ohne explizites Binding.

If wird wie bei Alpine an einem `template` definiert. Das Template bleibt als
DOM-Anker erhalten. Bei true Inhalt klonen, direkt nach dem Template einfügen
und initialisieren. Bei false Instanz einschließlich aller Bindings und Listener
entfernen. Neue Instanzen erhalten ihren initialen Zustand erneut.

```html
<template x-if="isPublished('karriere')">
    <ntl-2col>Wir suchen Verstärkung!</ntl-2col>
</template>
```

Text setzt ausschließlich `textContent`, kein HTML. Fehlende Werte werden als
leerer Text ausgegeben.

## § 4 Ausdrücke, Daten und Helper

Normale JavaScript-Ausdrücke für vertrauenswürdiges Anwendungs-Markup ermöglichen:
Vergleiche, logische Operatoren, Property-Zugriff, Berechnungen und registrierte
Funktionen. Keine eigene Ausdruckssprache. Untrusted Content nicht als ausführbare
Expression interpretieren; CSP-Grenzen einer dynamischen Auswertung dokumentieren.

| Vorgeschlagene API | Funktion |
|---|---|
| `value(selector)` | Aktuellen Wert eines Elements über CSS-Selector abfragen |
| `field(name)` | Wert eines benannten Feldes im nächsten Formular abfragen |
| `previousField()` | Wert des vorhergehenden benannten Feldes im selben Formular |
| `registerBindingFunction(name, fn)` | Funktion zentral registrieren und aus Expressions aufrufen |
| Reaktive Scope-Daten | Zustände verfügbar machen und Änderungen melden |
| Refresh-API | Extern geänderte Daten explizit neu auswerten |

Form-Helper müssen native und kompatible Custom Controls (z. B. `nte-input`)
unterstützen. `previousField()` folgt der Reihenfolge der Controls, nicht der
unmittelbaren DOM-Sibling-Struktur. Benannte Referenzen bleiben bei Layout-Umbauten
stabiler. Nicht vorhandene Felder liefern `undefined`.

```html
<tj-form>
    <select name="insurance">
        <option value="public">Gesetzlich</option>
        <option value="private">Privat</option>
    </select>
    <nte-input name="tarif"
               x-show="field('insurance') === 'private'">
    </nte-input>
    <span x-text="field('tarif')"></span>
</tj-form>
```

```typescript
import { registerBindingFunction } from '@trunkjs/bindings';

registerBindingFunction('isPublished', (id: string) => {
    return pages[id]?.published === true;
});
```

Funktionen für Bindings sollen Daten lesen, keine unkontrollierten Seiteneffekte
auslösen. Die Runtime aktualisiert beim Initialisieren, bei relevanten
`input`-/`change`-Events, Scope-Updates und explizitem Refresh. Das vorhandene
`tj-form`-Update-Event direkt am Formular nutzen, wenn synchronisierte Formdaten
benötigt werden. Mehrere Events innerhalb eines Microtask bündeln.

Neue und entfernte DOM-Knoten berücksichtigen; Listener und Scope-Abonnements beim
Entfernen aufräumen. Fehlende Daten und Auswertungsfehler diagnostizieren. Die
Sichtbarkeit bei ungültigen Bedingungen bleibt konservativ.

Ausgeblendete optionale Controls dürfen die Validierung und Übermittlung nicht
unbeabsichtigt beeinflussen. Bei der Implementierung bestehende Form-API prüfen
und dokumentieren, wie unsichtbare Pflichtfelder ausgeschlossen werden; reine
DOM-Sichtbarkeit ersetzt keine serverseitige Validierung.

## § 5 Transitions und CSS

Animation ist optional. Ohne `x-transition` wechselt der Zustand unmittelbar.
`x-transition` ohne Wert verwendet Fade. Weitere Standard-Effekte: Slide, Scale.

```typescript
import '@trunkjs/bindings';
import '@trunkjs/bindings/transitions.css';
```

```html
<div x-hide="isClosed()" x-transition="slide">Inhalt</div>
```

Das Package exportiert eine separat importierbare CSS-Datei mit Standard-Styles.
JavaScript steuert Enter-/Leave-Lifecycle, CSS definiert Dauer, Easing und Effekt.
Eigene Styles und ThemeJS2-Overrides müssen ohne Änderung der Runtime möglich sein.

Native Display-Transitions mit `transition-behavior: allow-discrete` und
`@starting-style` nutzen, wo verfügbar. Firefox unterstützt Display-Transitions
nicht durchgehend; ein Browser-Fallback muss das Setzen von `hidden` bzw. das
Entfernen einer If-Instanz bis zum Ende der Leave-Animation verzögern. Schnelle
Zustandswechsel, abgebrochene Animationen und fehlende Transition-Events
berücksichtigen; Reduced Motion respektieren. Bei Initialisierung unerwünschtes
Aufblitzen ausgeblendeter Inhalte vermeiden.

## § 6 ThemeJS2: Jekyll-Seitenstatus

Jekyll serialisiert den öffentlichen Seitenindex beim Build direkt im gemeinsamen
Layout. Keine zusätzlichen HTTP-Requests. Stabile Seiten-IDs; fehlende IDs gelten
als unveröffentlicht. Keine Inhalte, privaten Front-Matter-Felder oder
unveröffentlichten URLs exportieren. JSON bei Einbettung in Script-Elementen
sicher serialisieren.

```html
<script type="application/json" id="tj-page-data">
{"pages":{"karriere":{"published":true}}}
</script>
```

ThemeJS2 liest diese Daten und registriert `isPublished(pageId)` als Binding-Helper.
Die Karriereseite definiert weiterhin ihren Veröffentlichungsstatus im Front Matter.
Die Startseite behält den Stellenanzeigenblock auch im unveröffentlichten Zustand
als bearbeitbares Markup.

```markdown
## Werden Sie Teil unseres Teams
{: layout="ntl-2col" section-x-show="isPublished('karriere')" section-x-transition="fade"}

Wir suchen Verstärkung!
```

Content Pane soll die bereits vorhandene Übertragung von `section-*`-Attributen
nutzen. Page Builder erhält eine Möglichkeit, Sichtbarkeitsbedingungen im
Edit-Modus zu übergehen, ohne öffentliche Preview-/Produktionswerte zu ändern.
If-Templates müssen im Edit-Modus erreichbar bleiben.

## § 7 Abgrenzung und Abnahme

Erste Version: Show, Hide, If, Text und CSS-Transitions; Function Registry,
Form-Helper und reaktive Updates. Repeat/For, Model, Bind, On und Effect sind
nicht Bestandteil der ersten Version. Erweiterbarkeit vorsehen, keine
entsprechenden Features vorab implementieren.

Abnahmekriterien:

- Karriereblock erscheint ausschließlich bei veröffentlichtem Status; fehlende
  Seiten-ID blendet aus.
- Formularbedingungen reagieren auf native und kompatible Custom Controls;
  Show/Hide erhalten lokale Eingaben.
- If erstellt und entfernt Instanzen sauber; keine zurückbleibenden Listener.
- Texte werden nach Eingabe aktualisiert, ohne HTML auszuführen.
- Enter und Leave laufen optional weich; Fallback und Reduced Motion funktionieren.
- Editor kann bedingte Abschnitte bearbeiten.
- Content Pane und Responsive erhalten keine eigene Expression-Runtime.

Bei Umsetzung den finalen Package-Skill mit den Alpine-Referenzregeln und
Benutzungsbeispielen veröffentlichen. Keine Implementierung als Teil dieses
Proposal-PR.

## § 8 Referenzen

- [Alpine: x-show](https://alpinejs.dev/directives/show)
- [Alpine: x-if](https://alpinejs.dev/directives/if)
- [Alpine: x-text](https://alpinejs.dev/directives/text)
- [Alpine: x-transition](https://alpinejs.dev/directives/transition)
- [TrunkJS Scope](../packages/scope/README.md)
- [TrunkJS Form](../packages/form/README.md)
- [TrunkJS Content Pane](../packages/content-pane/README.md)
- [Jekyll: Site Variables](https://jekyllrb.com/docs/variables/)
- [Jekyll: Liquid Filters](https://jekyllrb.com/docs/liquid/filters/)
- [Chrome: Entry/Exit Animations](https://developer.chrome.com/blog/entry-exit-animations)
