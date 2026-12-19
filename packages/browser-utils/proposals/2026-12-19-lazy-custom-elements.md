# Lazy Custom Elements und Scoped Registries

| Datum | Benutzername | Kurzbeschreibung |
|---|---|---|
| 2026-12-19 | dermatthes | §§ 1–7: Proposal angelegt |

## § 1 Ziel

ThemeJS2 soll beim initialen Seitenaufruf nur tatsächlich verwendete
Nextrap-Komponenten und deren Abhängigkeiten laden. Selten verwendete
Komponenten bleiben in nachladbaren Chunks. Die öffentliche Markup-API
der Komponenten bleibt unverändert.

Der generische Loader gehört nach `@trunkjs/browser-utils`. ThemeJS2
definiert, welche Tags welche Module oder Komponenten-Bundles laden.
TrunkJS erhält keine Abhängigkeit von Nextrap oder ThemeJS2.

## § 2 Öffentliche API

API-Entwurf, noch nicht implementiert:

| Funktion | Vertrag |
|---|---|
| `defineLazy(tag, load, registry?)` | Hinterlegt einen asynchronen Loader für einen Tag. |
| `defineElements(loaders, registry?)` | Hinterlegt mehrere Tag-Loader in einer gemeinsamen Registry. |
| `defineElement(tag, ctor, registry?)` | Registriert eine geladene Klasse direkt in der Ziel-Registry. |
| `observeDocument(doc?)` | Scannt das Hauptdokument und überwacht neu eingefügte Elemente; liefert Cleanup. |
| `observeRoot(root)` | Überwacht explizit einen ShadowRoot mit dessen Registry; liefert Cleanup. |

Default für Definitionen ist `window.customElements`; das Document bzw.
der ShadowRoot bestimmt bei der Beobachtung die zutreffende Registry.
Eine explizite Scoped Registry darf nicht stillschweigend durch die
globale Registry ersetzt werden. Die Definitionen werden nach Registry
und Tag getrennt gespeichert. Die Funktionen sind unabhängig von Lit.

Ein Loader erhält die Ziel-Registry und liefert die Komponentenklasse
oder registriert das Element selbst. Nach Auflösung muss der angeforderte
Tag in genau dieser Registry definiert sein; andernfalls wird ein Fehler
gemeldet. `defineElement` ist bei bereits identischer Klasse idempotent;
eine abweichende Definition bleibt ein Fehler.

### § 2.1 ThemeJS2: Document beobachten

```ts
import { defineElements, observeDocument } from '@trunkjs/browser-utils';

defineElements({
    'nte-image': async () => { await import('@nextrap/nte-image'); },
    'nte-slider': async () => { await import('@nextrap/nte-slider'); },
});

observeDocument();
```

Die bestehenden Nextrap-Entrypoints registrieren ihre Klassen bereits
als Side Effect global. Erst wenn ein passender Tag im Document erscheint,
startet der Import. Bei mehreren Instanzen wird nur einmal geladen.

## § 3 Scoped Custom Element Registries

`defineElements` und `defineElement` akzeptieren die Registry explizit.
Für einen neuen ShadowRoot wird die Registry bei `attachShadow()` gesetzt.
Innerhalb dieses Roots gelten ausschließlich die zugehörigen Definitionen.

```ts
import { defineElements, observeRoot } from '@trunkjs/browser-utils';

const registry = new CustomElementRegistry();
const host = document.createElement('div');
document.body.append(host);

const root = host.attachShadow({
    mode: 'open',
    customElementRegistry: registry,
});

defineElements({
    'private-widget': async () => {
        const { PrivateWidget } = await import('./private-widget');
        return PrivateWidget;
    },
}, registry);

const disconnect = observeRoot(root);
root.innerHTML = '<private-widget></private-widget>';
```

Das beispielhafte Modul `private-widget.ts` exportiert die Klasse ohne
globale Registrierung. Der Loader registriert sie in der Scoped Registry.

**Bestandsgrenze:** `nte-image` verwendet aktuell Lits
`@customElement('nte-image')` und registriert sich beim Import global.
Für frei wählbare Scopes sind zusätzliche Side-Effect-freie
Klassen-Entrypoints bzw. ein expliziter Registrierungsvertrag in Nextrap
erforderlich. Die bestehende globale API bleibt kompatibel. Ein bereits
global registrierendes Modul darf nicht als scoped-only ausgegeben werden.

Scoped Registries sind seit Oktober 2026 in aktuellen Versionen aller
großen Browser verfügbar; ältere Browser benötigen eine explizite
Kompatibilitätsstrategie. Kein stiller globaler Fallback bei Namenskonflikten.

## § 4 Observer und Lifecycle

- Ein Observer pro explizit beobachtetem Root, nicht pro Tag.
- Beim Start einmal den vorhandenen Baum scannen, danach ausschließlich
  eingefügte Nodes und deren Nachkommen auswerten.
- Nur bekannte und noch nicht definierte Tags laden.
- Laufende und erfolgreiche Imports je Registry und Loader-Callback
  deduplizieren; pro angefordertem Tag die Definition verifizieren.
- Shadow Roots sind eigene Beobachtungsgrenzen. Open und Closed Shadow
  Roots werden über deren Referenz explizit beobachtet; keine globale
  Überschreibung von `attachShadow()` oder `customElements.define()`.
- Existieren keine Verbraucher eines Roots mehr, Beobachtung beenden.
- Fehler mit Tag, Registry-Kontext und Ursache melden; fehlgeschlagene
  Imports nicht als erfolgreich markieren. Keine unendlichen Retries.
- Vor direkten Methodenaufrufen auf noch undefinierten Elementen
  Definition abwarten. Der Observer kann erst auf DOM-Einfügungen reagieren,
  nicht synchron auf bloße Erzeugung eines unverbundenen Elements.
- Native Upgrades erhalten vorhandene DOM-Instanzen. Keine Proxy-Klassen.

## § 5 Komponenten-Bundles und Vite

Nicht jedes Element benötigt einen eigenständigen Chunk. Elemente,
die typischerweise gemeinsam verwendet werden, erhalten einen gemeinsamen
dynamischen Import-Entry. Beispiel: Navigation.

`src/bundles/navigation.ts` in ThemeJS2:

```ts
import '@nextrap/nte-navbar';
import '@nextrap/nte-nav';
import '@nextrap/nte-burger';
import '@nextrap/nte-offcanvas';
```

`index.ts` in ThemeJS2 – Alternative zur Einzelregistrierung:

```ts
import { defineElements, observeDocument } from '@trunkjs/browser-utils';

const loadNavigation = async () => { await import('./src/bundles/navigation'); };

defineElements({
    'nte-navbar': loadNavigation,
    'nte-nav': loadNavigation,
    'nte-burger': loadNavigation,
    'nte-offcanvas': loadNavigation,
    'nte-image': async () => { await import('@nextrap/nte-image'); },
});

observeDocument();
```

Der erste Navigationstag lädt das gesamte Navigations-Bundle. Alle vier
Tags verwenden denselben Callback und dieselbe laufende Promise.
Die Browser-Modul-Registry verhindert zusätzlich doppelte Modulevaluation.

Vite 7 erzeugt anhand der dynamischen Import-Entries Code-Splitting.
Gemeinsam verwendete Abhängigkeiten können in zusätzlichen Shared Chunks
liegen; ein Bundle bedeutet daher nicht zwingend exakt eine HTTP-Anfrage.

Die bestehende `vite.config.ts` ordnet alle `node_modules`-Module pauschal
dem Chunk `vendor` zu. Diese Regel entfernen, damit sie lazy Komponenten
nicht in einen initial benötigten Chunk zieht. Zunächst den dynamischen
Import-Graph von Vite/Rollup automatisch aufteilen lassen. Falls die
gemessene Aufteilung nicht ausreicht, gezielte `manualChunks`-Gruppen in
`build.rollupOptions.output` definieren; gemeinsam benötigte Abhängigkeiten
nicht duplizieren oder unbeabsichtigt eagerly laden.

Optionaler Vite-7-Ausschnitt für eine ausdrücklich erzwungene Chunk-Gruppe
(ersetzt die bisherige pauschale Vendor-Regel):

```ts
build: {
    rollupOptions: {
        output: {
            manualChunks: {
                navigation: [
                    '@nextrap/nte-navbar',
                    '@nextrap/nte-nav',
                    '@nextrap/nte-burger',
                    '@nextrap/nte-offcanvas',
                ],
            },
        },
    },
}
```

Diese Konfiguration gruppiert Module beim Build; erst der dynamische
Import steuert den Ladezeitpunkt. Mit Rollup können manuelle Gruppen
transitive Abhängigkeiten einschließen. Deshalb zunächst den Bundle-Entry
verwenden und manuelle Gruppen nur nach Analyse einsetzen.

Die Einteilung erfolgt nach gemeinsamem Nutzungsprofil, z. B. Navigation,
Formulare und Bilder/Galerien. Häufige kritische Komponenten dürfen eager
bleiben. Die tatsächliche Chunk-Größe und Anzahl der Requests werden am
Production-Build gemessen, nicht am Vite-Devserver. Der Library-Build
externalisiert Dependencies; der konsumierende Site-Build entscheidet
über die endgültigen Chunks. Theme-SCSS bleibt zunächst unverändert.

## § 6 Koordination mit tj-loader

Initiale benötigte Komponenten müssen vor der visuellen Freigabe definiert
und gemäß bestehendem LoaderMixin initialisiert sein. Der bestehende
`tj-loader` wartet auf die asynchronen Imports und Content-Pane-generierte
initiale Layouts, ohne auf nie verwendete Komponenten zu warten.
Die Integration muss vor dem ersten Ready-Check aktiv sein und
Race Conditions zwischen Import, DOM-Upgrade und LoaderMixin vermeiden.

Spätere dynamische Einfügungen lösen keine erneute globale Ladephase aus.
Fehler und Timeout dürfen den initialen Seitenaufbau nicht dauerhaft
blockieren. Debug-Logging soll Tag, Chunk und Status nachvollziehbar machen.

## § 7 Umsetzung und Akzeptanz

- TrunkJS: Browser-Utils-API, Export und package-lokale Usage-Dokumentation;
  Koordination mit `packages/loader`.
- ThemeJS2: zentrale Loader-Zuordnungen und ausgewählte Bundle-Entries,
  Vite-Konfiguration, keine doppelten statischen Imports.
- Nextrap: Scoped-fähige Registrierung gesondert bewerten und nur für
  betroffene Komponenten ergänzen; keine pauschale Migration.
- Seite ohne Galerie oder Formular lädt deren Komponenten-Chunks nicht.
- Mehrere Tags desselben Bundle-Entries starten genau einen Import.
- Später durch Content Pane eingefügte Tags werden erkannt.
- Zwei Scoped Registries können denselben Tag unterschiedlich definieren.
- Bereits definierte Tags, Fehler, Cleanup und initiale Loader-Phase
  verhalten sich deterministisch.
- Production-Build vor/nach Änderung vergleichen: initiale JS-Bytes
  (übertragen und unkomprimiert), Requests und nachgeladene Chunks.

Referenzen:
- [Lazy Custom Element Definitions, WICG #782](https://github.com/WICG/webcomponents/issues/782)
- [CustomElementRegistry, HTML Standard](https://html.spec.whatwg.org/multipage/custom-elements.html#custom-elements-api)
- [Vite 7: Chunking Strategy](https://v7.vite.dev/guide/build#chunking-strategy)
- [Rollup: manualChunks](https://rollupjs.org/configuration-options/#output-manualchunks)

Status: Entwurf zur Review; keine Implementierung oder Build-Messung.
