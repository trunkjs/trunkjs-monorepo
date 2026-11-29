# @trunkjs/form

`<tj-form>` ist ein kleines Value-Element. Es sammelt die Werte benannter nativer oder kompatibler Custom Elements und
liefert sie über `value` immer als Objekt zurück. Validierung, Requests und weitere Abläufe gehören nicht zum Kern.

## Value und verschachtelte Forms

```html
<tj-form id="profile">
  <input name="displayName" />
  <tj-form name="address">
    <input name="street" />
    <input name="city" />
  </tj-form>
</tj-form>
```

```ts
const form = document.querySelector<TjForm>('#profile')!;

form.value = {
  displayName: 'Erika',
  address: { street: 'Musterweg 1', city: 'Berlin' },
};

console.log(form.value);
// { displayName: 'Erika', address: { street: 'Musterweg 1', city: 'Berlin' } }
```

### Rückschreiben in dasselbe Objekt

Der Setter `form.value = data` behält die übergebene Objektreferenz. Bubbelnde
`input`- und `change`-Events schreiben die aktuellen Control-Werte direkt in dieses
Objekt zurück. Der Getter `form.value` synchronisiert zusätzlich programmatische
Änderungen ohne Event und liefert dieselbe Referenz. Nicht dargestellte Properties
wie `metadata` bleiben erhalten. Benannte verschachtelte Forms aktualisieren ihre
Teilobjekte ebenfalls unter Beibehaltung der Referenz. Custom Controls müssen dafür
`input` oder `change` bis zum Formular propagieren (bei Shadow DOM mit `composed: true`).

Nach jedem verarbeiteten `input`- oder `change`-Event löst `tj-form` ein **`update`**-
Event mit `detail: { value }` aus. Zu diesem Zeitpunkt sind alle Control-Werte bereits
in das gebundene Objekt übernommen. Verbraucher hören direkt am Formular auf dieses
Event, statt sich auf die Reihenfolge eigener `input`-/`change`-Listener zu verlassen.
`update` bubbelt nicht: Bei verschachtelten Forms aktualisiert jede Form ihre Daten
über das ursprüngliche Eingabe-Event und sendet genau ihr eigenes Update. Ein nativer
Bedienvorgang kann sowohl `input` als auch `change` und damit zwei Updates auslösen.
Getter und Setter lösen kein Update-Event aus.

Das Bearbeiten mutiert somit das übergebene Objekt. Für abbrechbare Dialoge vor dem
Binden einen eigenen Entwurf anlegen; bei veränderbaren verschachtelten Daten eine
entsprechend tiefe Kopie verwenden. Auch Preset-Werte werden über dieselbe API gebunden;
ein gemeinsam verwendetes Preset-Objekt ist deshalb kein isolierter Formularentwurf.
Verschachtelte Mutationen lösen nicht automatisch ein Prolit-/Lit-Rendering aus.

Ein Element wird berücksichtigt, wenn es einen nicht leeren `name` und eine les-/schreibbare `value`-Property besitzt.
Damit funktionieren native Controls sowie kompatible Custom Elements wie `<nte-input>`. Ein benanntes Value-Element
besitzt seinen gesamten Wert; seine Unterelemente werden vom übergeordneten `FormDataAccessor` nicht erneut gelesen.

`entries` liefert dynamische Element-/Wert-Paare. `getElements()` gibt die aktuell sichtbaren Controls direkt zurück.

## Globale Presets und Submit

Presets werden ausschließlich programmatisch registriert und im Markup über das Attribut `preset` ausgewählt. Die
Registry liegt auf `globalThis.__trunkjsFormRegistry`, sodass unabhängig gebaute Bundles dieselben Presets verwenden.

`registerFormPreset(preset)` registriert das Standard-Preset. Es gilt automatisch, wenn ein `<tj-form>` kein
`preset`-Attribut besitzt:

```ts
import { enterNextPlugin, registerFormPreset } from '@trunkjs/form';

registerFormPreset({
  value: { displayName: 'Erika' },
  async onSubmit({ value, submitter, getElements }) {
    getElements().forEach((element) => element.toggleAttribute('disabled', true));
    await saveProfile(value, submitter);
  },
});
```

```html
<tj-form>
  <input name="displayName" required />
  <button type="submit">Speichern</button>
</tj-form>
```

Alternativ wird genau ein benanntes Preset ausgewählt:

```ts
registerFormPreset('profile', {
  value: { displayName: 'Erika' },
  plugins: [enterNextPlugin()],
  onSubmit({ value }) {
    return saveProfile(value);
  },
});
```

```html
<tj-form preset="profile">
  <!-- controls -->
</tj-form>
```

Ein fehlendes oder leeres `preset`-Attribut wählt das Standard-Preset. Es werden nie mehrere Presets für dasselbe
`<tj-form>` kombiniert.

`<tj-form>` erzeugt bewusst kein natives `<form>`. Ein Klick auf einen zugehörigen Submit-Button oder
Bei gültigen Eingaben löst `requestSubmit()` das abbrechbare Event `tj-form-submit` aus und ruft anschließend `onSubmit` auf. Der Kontext enthält `valid: true` und `invalidElements: []`. Bei ungültigen Eingaben wird stattdessen einmal der optionale Preset-Callback `onInvalidSubmit(context)` mit `valid: false` und den ungültigen Elementen in `invalidElements` aufgerufen. Buttons und
Events verschachtelter Forms bleiben bei ihrer nächstgelegenen Form.

`enterNextPlugin()` verhindert Submit per Enter, validiert das aktuelle Element und fokussiert bei Erfolg das nächste.
Für Custom Controls kann `validate` oder `focus` konfiguriert werden.

## Demo lokal starten

```bash
cd packages/form
npx vite
```

Der Demo-Viewer ist anschließend unter `/__tdemo` verfügbar.
