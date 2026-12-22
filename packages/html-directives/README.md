# TrunkJS HTML Directives

Enable a limited, Alpine-inspired set of directives for existing trusted HTML.
No template renderer or Alpine runtime is required.

```ts
import '@trunkjs/html-directives';
import '@trunkjs/html-directives/transitions.css'; // optional
```

```html
<tj-html-directives>
  <select name="type">
    <option value="standard">Standard</option>
    <option value="custom">Custom</option>
  </select>
  <input name="details" x-show="field('type') === 'custom'"
         x-bind:disabled="field('type') !== 'custom'" x-transition>
  <p x-text="field('details') || ''"></p>
</tj-html-directives>
```

## Controller

```rnc
tj-html-directives = element tj-html-directives {
  attribute controller { text }?,
  attribute target { text }?,    # CSS selector; exactly one element
  attribute disabled { text }?,  # Boolean; release target and restore bindings
  attribute editing { text }?,   # Boolean; bypass visibility conditions
  attribute debug { text }?,     # Boolean; enable local diagnostics
  anyContent*
}
```

Without a target, only descendants are processed; with a target, the target
itself and descendants are processed. Targets must not overlap. The earlier
connected controller takes precedence. Disconnect or disable it to release the
area. Dynamic target changes and added elements are detected.

## Directives

| Attribute | Effect |
|---|---|
| `x-show="expression"` | Toggle native hidden; retains element and input state |
| `x-if="expression"` | On a template: insert or remove cloned content |
| `x-text="expression"` | Set plain text, null/undefined become empty |
| `x-bind:attribute="expression"` | Set/remove attribute; value updates control property |
| `x-bind="expression"` | Object map of attribute names to values |
| `x-bind:class="expression"` | Class string or object of class names to booleans |
| `x-transition[="fade\|slide\|scale"]` | Optional enter/leave animation |

Use only one visibility directive per element. Use `x-show="!condition"`,
not `x-hide`. Use `x-bind:value` instead of `x-value` and `x-bind` instead
of `x-attr`. Model, event and effect directives are not supported.
Use a single binding per attribute/class. Avoid expressions with side effects.

## Named controllers

The application bundle loads `@trunkjs/html-directives` once. The following
plain script may run before or after that bundle. Each click updates only the
counter in its own instance.

```html
<tj-html-directives controller="counter">
  <button type="button" x-ref="add">Add</button>
  <output x-text="count"></output>
</tj-html-directives>
<script>
  window.HTMLDirectives ??= { controllers: {} };
  window.HTMLDirectives.controllers.counter = directive => {
    const state = directive.reactive({ count: 0 });
    directive.on(directive.refs.add, 'click', () => state.count++);
  };
</script>
```

Modules can import `{ HTMLDirectives }` from `@trunkjs/html-directives`.
It is the same API as `window.HTMLDirectives` and `TrunkJS.htmlDirectives`.
The bootstrap line is optional after the bundle loads.

- Register a synchronous initializer. Bindings wait for the document to be
  parsed, the target to be available and the name to be registered.
- `directive.reactive(initial)` creates and attaches an instance-local scope.
- `directive.refs` reads the current target's descendants by unique `x-ref`.
  Delegate repeated rows to a stable parent instead of duplicating names.
- `directive.on(target, event, handler)` cleans up on disconnect, disable,
  target change or initializer replacement. Reconnection starts a fresh scope.
- `HTMLDirectives.list()` shows the controller name and status. An unregistered
  name stays `waiting`. Initialization failures set `error` and report the
  element, controller name and cause via `tj-directive-diagnostic`.
  Assign a corrected initializer to retry. Deleting the entry resumes waiting.

## Data without a named controller

```ts
import { defineReactiveScope } from '@trunkjs/scope';
import { registerBindingFunction, refreshHtmlDirectives } from '@trunkjs/html-directives';

const controller = document.querySelector('tj-html-directives')!;
const state = defineReactiveScope({ published: false });
controller.data = state;
state.published = true; // schedules a refresh

const unregister = registerBindingFunction('isPublished', (id: string) => id === 'careers');
refreshHtmlDirectives(); // external data changed
unregister(); // optional cleanup
```

Assign a dedicated reactive scope per controller, or a plain object and call
`controller.refresh()` after mutation. Helpers are globally registered and
available by name. `value(selector)` searches the managed target. `field(name)`
uses the closest native form or tj-form (otherwise the managed target).
`previousField()` reads the last preceding named control in that same area.
Input/change and direct tj-form update events refresh bindings in a microtask.

Hidden controls retain values. For optional fields use `x-bind:disabled` or
`x-if` to exclude controls as appropriate; tj-form validates only visible
controls, but its object value retains hidden/disabled field data. Handle
submission filtering according to the application contract.

For editor mode, toggle `editing` to force show/if visible without changing
the underlying data. If content is cloned, edits to a clone are not persisted
to the source template. For editable content prefer show.

Expressions execute JavaScript with application privileges. Only enable the
controller on trusted developer-authored markup. Dynamic evaluation requires
CSP `script-src 'unsafe-eval'`; this is not a sandbox. Initially hidden
show content can carry the native `hidden` attribute to avoid flashing.

## Transitions and diagnostics

The optional CSS defines fade, slide, scale. Leave animation finishes before
hidden/removal, even without browser display-transition support. Override
`--tj-transition-duration` and `--tj-transition-easing` or define custom
animation names for `data-tj-transition` and `data-tj-transition-phase`.
Reduced Motion is respected.

Set `debug` on a controller or use the global DevTools API:

```js
TrunkJS.htmlDirectives.debug(true);
TrunkJS.htmlDirectives.list();
TrunkJS.htmlDirectives.inspect($0);
TrunkJS.htmlDirectives.refresh();
```

Inspection returns the last result, timestamp, trigger, error type and DOM
state. Inspect only in trusted DevTools; values may include form data.
Logs exclude arbitrary expression result values.

Demos: `npx nx serve html-directives`, then open `/__tdemo`.

## Keyed arrays

```html
<template x-for="day in field('dates') || []" x-key="day">
  <label><span x-text="day"></span><input x-bind:name="'time_' + day"></label>
</template>
```

Use one root element per row. Nested templates inherit outer aliases.
`$index` starts at zero and is the default key. Prefer unique string or
number keys for editable rows. Listen for `tj-directive-diagnostic` on
the controller and call preventDefault() to replace console output.
Inspect detail.element, directive, expression, message and cause locally.
