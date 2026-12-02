---
name: content-pane-user
description: >
  MUST be read when using @trunkjs/content-pane or reading,
  writing or modifying layout attributes in Markdown, Kramdown
  or HTML. Defines section trees, layout indices, HR controls,
  attribute shortcuts and slot assignment.
---

# Content Pane – User

## Zweck

`@trunkjs/content-pane` erzeugt aus flachen Markdown-Dokumenten
einen verschachtelten Section Tree als Grundlage für Styling
und Layout-Komponenten.

## 1. Section Tree

Überschriften erzeugen Sections entsprechend ihrem Layout-Index `i`.

| Element       | i   |
|---------------|-----|
| H1, H2        | 2   |
| H3            | 3   |
| H4            | 4   |
| H5            | 5   |
| H6            | 6   |
| HR mit layout | Letztes festes i + 0.5 |

- Größeres i: untergeordnete Section.
- Gleiches i: benachbarte Section.
- Kleineres i: bisherige Verschachtelung verlassen.
- Andere Elemente der aktuellen Section zuordnen.
- Fehlende Zwischenebenen werden nicht erzeugt.

HR mit `layout` erzeugt überschriftlose Zwischenebenen.
Der initiale feste Index ist 2. Implizite HRs verändern
den festen Index nicht. HR ohne `layout` bleibt unverändert.

```markdown
# Startseite

## Leistungen

---
{: layout="div.grid"}

### Beratung

Beschreibung

### Entwicklung

#### Frontend

## Kontakt
```

Resultierender Tree:

```text
tj-content-pane
├── section (i=2)
│   └── h1 Startseite
├── section (i=2)
│   ├── h2 Leistungen
│   └── div.grid (i=2.5)
│       ├── section (i=3)
│       │   ├── h3 Beratung
│       │   └── p Beschreibung
│       └── section (i=3)
│           ├── h3 Entwicklung
│           └── section (i=4)
│               └── h4 Frontend
└── section (i=2)
    └── h2 Kontakt
```

## 2. Layout-Index und Struktursteuerung

Syntax: `layout="[operator][i];[selector]"`

| Layout-Wert | Funktion |
|-------------|----------|
| `div`       | Neue Section mit implizitem i |
| `3;div`     | Neue Section auf i=3 |
| `2.5;div`   | Neue Section auf Zwischenebene |
| `1;div`     | Wrapper oberhalb von H1/H2 |
| `=3;`       | An offene Section i=3 anhängen |
| `=;`        | An implizit ermittelte Ebene anhängen |
| `!;`        | Keine neue Section erzeugen |
| `!3;`       | Section-Bildung mit explizitem i überspringen |
| `/3;`       | i=3 und alle tieferen Ebenen schließen |
| `/;`        | Zuletzt registrierten HR-Wrapper schließen |
| `+3;`       | Legacy: `=3;` |
| `-3;`       | Legacy: `!3;` |

- Implizite Indizes bevorzugen.
- Explizites i verändert die Struktur, nicht den Heading-Tag.
- Append erfordert eine offene Section auf dem exakten Index.
- Closing-Operatoren sind ausschließlich auf HR zulässig.
- Bei komplexer Verschachtelung `/i;` bevorzugen.
- Öffnende Layout-HRs werden ausgeblendet, schließende entfernt.
- Keine Legacy-Operatoren in neuem Content verwenden.

### Headings verschieben, anhängen und überspringen

```markdown
## Leistungen

## Beratung
{: layout="3;section"}

### Weitere Informationen
{: layout="=3;"}

#### Zwischenüberschrift
{: layout="!;"}
```

### HR-Wrapper öffnen und schließen

```markdown
---
{: layout="1;div.background"}

## Leistungen

---
{: layout="div.grid"}

### Beratung

### Entwicklung

---
{: layout="/;"}

Text außerhalb des Grids.

## Team

---
{: layout="/1;"}

## Kontakt
```

## 3. Layout

`layout` transformiert die generierte Section in ein HTML-Element.

Syntax: `tag#id.class1.class2[attribute=value][boolean-attribute]`

| Layout-Wert | Resultierendes Element |
|-------------|-----------------------|
| `section` | `<section>` |
| `nte-card` | `<nte-card>` |
| `.wide` | `<div class="wide">` |
| `#intro` | `<div id="intro">` |
| `section#intro.wide` | `<section id="intro" class="wide">` |
| `div[slot=main]` | `<div slot="main">` |
| `nte-card[fill]` | `<nte-card fill>` |
| `div[title='My Title']` | `<div title="My Title">` |

- Ohne Tag: `div`.
- Keine Kombinatoren, Selektorlisten oder Pseudoklassen.
- Layouts bevorzugt an zugehörigen Headings definieren.
- HR nur für überschriftlose Container verwenden.
- Custom Elements müssen registriert sein.

## 4. Kramdown-Attribute und Shortcuts

Attributzeilen unmittelbar unter dem Markdown-Block platzieren.

| Attribut | Ziel bei Heading | Ziel bei Layout-HR |
|----------|------------------|--------------------|
| `.foo` | Heading | Section |
| `#foo` | Heading | Section |
| `.section-foo` | Section als `.foo` | Section als `.section-foo` |
| `section-class="foo"` | Section | Section |
| `section-id="foo"` | Section | Section |
| `style="..."` | Heading | Section |
| `section-style="..."` | Section | Section |
| `slot="aside"` | Heading | Section |
| `section-slot="aside"` | Section | Section |
| `layout="div.foo"` | Section | Section |

`section-*`-Attribute verlieren bei Übertragung ihren Präfix.
Bei Layout-HRs sind keine Section-Präfixe erforderlich.

```markdown
## Leistungen
{: .section-pb-4 .section-bg-light .text-center}

---
{: layout="div.grid" #cards .pb-4 style="--cols: 3"}

### Beratung
```

Utility-Klassen müssen vom Stylesheet bereitgestellt werden.

### Kramdown-Syntax bei Standardelementen

Kramdown-Attribute auch bei Absätzen, Bildern, Listen und Tabellen
verwenden. Content Pane verändert diese Elemente standardmäßig nicht
und erzeugt dafür keine eigenen Sections.

## 5. Slot-Zuweisung

Slots können nur direkte Light-DOM-Kinder einer Komponente aufnehmen.
Für benannte Slots muss das Kind das entsprechende `slot`-Attribut
besitzen. Kinder ohne Slot-Namen gehören zum Default-Slot.

Slots über `slot`, `section-slot` oder den Layout-Selektor definieren.

Vor manueller Zuweisung die Slots im Shadow DOM der Komponente
auf `data-query` und `data-set-attribute-*` prüfen.
Diese ermöglichen automatische Slot- und Attribut-Zuweisungen.

Automatische Zuweisungen bevorzugen. Slots nur explizit setzen,
wenn keine automatische Zuweisung möglich ist oder diese
bewusst überschrieben werden soll.

## 6. Text-Block-Shortcuts

Optional aktivierbar über `pre-parser="text-block"`.

Syntax: `#[tag#id.class attribute="value" > innerHTML]`

```markdown
#[nte-input.field name="email" required]

#[img.hero src="/hero.jpg" alt="Titelbild"]

#[div.notice role="status" > <strong>Gespeichert</strong>]
```

- Shortcut vollständig in einer eigenen Zeile.
- Tag verpflichtend; ID, Klassen und Attribute optional.
- Void Elements dürfen keinen Inhalt haben.
- Ungültige Shortcuts bleiben unverändert.
- Raw HTML nur aus vertrauenswürdigen Quellen verwenden.
