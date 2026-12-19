# Proposal: TrunkJS HTML Directives

| Datum | Benutzername | Kurzbeschreibung |
|---|---|---|
| 2026-12-19 | dermatthes | §§ 1–8: Proposal angelegt |
| 2026-12-19 | dermatthes | §§ 1–5, 7–8, § 9: Package, Direktiven, Scope-Element und Target-Regeln präzisiert |
| 2026-12-19 | dermatthes | §§ 2, 6, 9–10: Elementname, Jekyll-Abgrenzung und Migrationsprotokoll ergänzt |
| 2026-12-19 | dermatthes | § 11: Debugging, Inspect-API und Diagnose-Logging spezifiziert |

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

Neues eigenständiges Package `@trunkjs/html-directives` unter `packages/html-directives/` im TrunkJS-Monorepo. Die Runtime
wird über die Web Component `<tj-html-directives>` aktiviert; ohne `target` verarbeitet
sie ihre eigenen Kindelemente, mit `target` den per CSS-Selector bestimmten Bereich.

| Package | Verantwortung |
|---|---|
| HTML Directives | Attributverarbeitung, Auswertung und DOM-Lifecycle |
| Scope | Reaktive Datenbasis; vorhandene Runtime nach Möglichkeit wiederverwenden |
| Form | Formwerte und Update-Events |
| Content Pane | Section Tree; bestehende Section-Attribute weiterreichen |
| Responsive | Breakpoints und responsive Styles |
| Prolit | Vollständiges Template-Rendering |
| ThemeJS2 | Jekyll-Seitenstatus und Theme-Integration |

Alpine.js ist die Referenz für Syntax, Semantik und spätere Erweiterungen.
HTML Directives stellt bewusst eine begrenzte Teilmenge bereit und ergänzt sie bei Bedarf
um TrunkJS-spezifische Helper und Direktiven. Keine vollständige Alpine-Kompatibilität
versprechen. Eigene Ergänzungen dokumentieren. Alpine und HTML Directives dürfen dieselben
`x-*`-Attribute nicht gleichzeitig verarbeiten.

Keine Abhängigkeit von ThemeJS2, Nextrap, Content Pane oder Prolit. Gemeinsame
Scope-, Evaluator- und Lifecycle-Mechanismen vor einer Neuimplementierung prüfen.

## § 3 Direktiven der ersten Version

| Attribut | Wirkung |
|---|---|
| `x-show="expression"` | Bei truthy anzeigen; Element und Zustand bleiben erhalten |
| `x-if="expression"` | Template-Inhalt bei truthy erzeugen, sonst entfernen |
| `x-text="expression"` | Ausdruck als Textinhalt ausgeben |
| `x-bind="attribute"` | Attribut oder Klasse aus einem Ausdruck setzen |
| `x-transition[="name"]` | Optionale Enter-/Leave-Transition |

Show verwendet das native `hidden`-Attribut und müssen mit den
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
import { registerBindingFunction } from '@trunkjs/html-directives';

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
import '@trunkjs/html-directives';
import '@trunkjs/html-directives/transitions.css';
```

```html
<div x-show="!isClosed()" x-transition="slide">Inhalt</div>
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

Die Jekyll-spezifische Datengewinnung und Registrierung liegt außerhalb des TrunkJS-Kerns; TrunkJS stellt nur generische Metadaten- und Function-Registry-Schnittstellen bereit. Der eigentliche Markdown-Text wird nicht in einen Suchindex exportiert.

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

Erste Version: Show, If, Text, Bind und CSS-Transitions; Function Registry,
Form-Helper und reaktive Updates. Repeat/For, Model, On und Effect sind
nicht Bestandteil der ersten Version. Erweiterbarkeit vorsehen, keine
entsprechenden Features vorab implementieren.

Abnahmekriterien:

- Karriereblock erscheint ausschließlich bei veröffentlichtem Status; fehlende
  Seiten-ID blendet aus.
- Formularbedingungen reagieren auf native und kompatible Custom Controls;
  Show erhält lokale Eingaben.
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

## § 9 Web Component, Target und Instanzgrenzen

`<tj-html-directives>` ist ein Scope-Controller, kein erforderlicher Wrapper für den
verwalteten Inhalt. Ohne `target` verwaltet er seine Descendants. Mit optionalem
`target` (CSS-Selector, z. B. `body`, `#content`, `.panel`) verwaltet er den
selektierten Bereich außerhalb oder innerhalb des Elements. Ein Selector muss
zu genau einem Ziel führen; fehlende oder mehrdeutige Treffer erzeugen eine
Diagnose statt einer stillen Teilinitialisierung.

```html
<tj-html-directives target="#content"></tj-html-directives>
<main id="content">
  <div x-show="isPublished('karriere')" x-transition="fade">Karriere</div>
</main>
```

Mehrere Instanzen sind erlaubt, wenn ihre effektiven DOM-Bereiche disjunkt sind.
Identische Targets sowie Ancestor-/Descendant-Beziehungen gelten als Konflikt,
auch wenn unterschiedliche Selector-Texte verwendet werden. Die neu
hinzukommende Instanz bleibt inaktiv und meldet eine klare Konsolenwarnung.
`target="body"` kollidiert deshalb mit jeder weiteren Instanz, die einen
Bereich innerhalb von `body` verwaltet.

Die Runtime verwaltet eine Registry aktiver Scopes, prüft Konflikte beim
Verbinden, bei Target-Wechseln und bei relevanten dynamischen DOM-Änderungen.
Beim Disconnect werden Listener, Observer und Registry-Eintrag entfernt.
Ein deaktivierter Scope darf keine Direktiven auswerten; erneutes Aktivieren
prüft die Belegung neu. Die konkrete Aktivierungs-API ist vor Implementierung
festzulegen.

Abnahme: Zwei disjunkte Targets funktionieren unabhängig; identische oder
verschachtelte Targets werden nicht doppelt initialisiert; nach Entfernen einer
Instanz kann ihr Target wieder verwendet werden; dynamisches Verschieben
führt zu erneuter Konfliktprüfung. Keine Implementierung in diesem PR.

## § 10 Versioniertes Migrationsprotokoll

TrunkJS soll eine zentrale `MIGRATIONS.md` erhalten, die bei jeder relevanten Änderung
von den Repository-Agenten verbindlich fortgeschrieben wird. Jeder Eintrag nennt
Einführungsdatum, Ausgangs- und Zielversion, betroffene Packages und Dateien,
Breaking Changes, notwendige Anpassungen und konkrete Migrationsschritte mit
Vorher-/Nachher-Beispielen, soweit anwendbar. Ein `CHANGELOG.md` kann Änderungen
zusammenfassen; `MIGRATIONS.md` dokumentiert die für Konsumenten erforderlichen
Handlungen.

Agenten in abhängigen Repositories ermitteln beim TrunkJS-Update die bisherige und
die gewünschte Version, lesen alle dazwischenliegenden Migrationseinträge in
Versionsreihenfolge und wenden die dort beschriebenen Änderungen an. Fehlende
Angaben oder nicht automatisierbare Schritte müssen ausdrücklich gemeldet werden;
es dürfen keine Anpassungen geraten werden. Bei TrunkJS-PRs mit relevanten API-,
Package-, Konfigurations- oder Verhaltensänderungen ist zu prüfen, ob ein
Migrationseintrag erforderlich ist. Die Pflicht wird in den Agentenregeln des
TrunkJS-Repositories verankert. Dieses Proposal beschreibt die Anforderung;
es erstellt weder die Datei noch die Agentenregel bereits.

Abnahme: Ein Agent kann aus alter und neuer TrunkJS-Version die zutreffenden
Migrationseinträge identifizieren, betroffene Dateien und erforderliche Schritte
auflisten und Breaking Changes ohne Kenntnis der Implementierungshistorie
nachvollziehen.

## § 11 Debugging und Diagnose [neu]

Die HTML-Directives-Runtime soll ohne zusätzliches Debug-Panel über Browser-DevTools
untersucht werden können. Alpine.js dient als Referenz für Scope-Inspektion,
reaktive Beobachtung und Lifecycle-Hooks; die folgenden TrunkJS-APIs sind eigene
Vorschläge und keine behaupteten Alpine-APIs. [neu]

| Vorgeschlagene API | Verhalten |
|---|---|
| `TrunkJS.htmlDirectives.inspect(element)` | Direktiven, Expressions, Ergebnisse, Sichtbarkeit, Fehler und letzten Auswertungszeitpunkt für das DOM-Element liefern |
| `TrunkJS.htmlDirectives.list()` | Aktive und konfliktbedingt inaktive Scopes mit Target und Status auflisten |
| `TrunkJS.htmlDirectives.debug(true / false)` | Diagnostisches Logging zur Laufzeit aktivieren bzw. deaktivieren |

Die `inspect()`-Ausgabe enthält pro Direktive mindestens Typ, unveränderte
Expression, letztes Ergebnis, effektiven DOM-Zustand, Zeitstempel und einen
gegebenenfalls aufgetretenen Fehler. Erkannte Abhängigkeiten und Trigger werden
nur angezeigt, soweit die Runtime sie tatsächlich erfasst; keine scheinbar
präzisen Dependency-Informationen erfinden. Der Zugriff auf das in DevTools
selektierte Element soll beispielsweise über `inspect($0)` möglich sein. [neu]

Bei aktiviertem Debug-Modus werden Scope-Initialisierung und -Disconnect,
Directive-Discovery, Evaluation und Refresh-Trigger, Zustandswechsel,
Target-Konflikte sowie Fehler protokolliert. Meldungen referenzieren das
betroffene DOM-Element und den Scope; sie sollen die auslösende Expression
und einen verständlichen Fehlergrund zeigen. Standardmäßig bleibt Debug-Logging
aus, damit Produktion nicht mit Logs belastet wird. Keine sensitiven Werte
ungefiltert in Logs ausgeben. [neu]

Abnahme: Ein Entwickler kann für ein nicht sichtbares Element nachvollziehen,
welche Direktive es steuert, welchen Wert die Bedingung zuletzt ergab, wann
und wodurch neu ausgewertet wurde und ob ein Fehler oder Scope-Konflikt
vorliegt. Debugging darf das reaktive Verhalten nicht verändern. [neu]
