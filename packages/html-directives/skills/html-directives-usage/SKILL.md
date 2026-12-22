---
name: html-directives-usage
description: Use @trunkjs/html-directives to bind trusted HTML to form values,
  reactive state and registered functions using tj-html-directives, x-show,
  x-if, x-text, x-bind, x-ref, named controllers and x-transition.
---

# TrunkJS HTML Directives

Add reactive HTML bindings without Alpine.js or a template renderer.

## Setup

```ts
import '@trunkjs/html-directives';
import '@trunkjs/html-directives/transitions.css'; // Optional
```

## Controller

```rnc
tj-html-directives = element tj-html-directives {
  attribute controller { text }?,
  attribute target { text }?,
  attribute disabled { text }?,
  attribute editing { text }?,
  attribute debug { text }?,
  anyContent*
}
```

| Attribute | Effect |
|---|---|
| `controller` | Name in `HTMLDirectives.controllers` |
| `target` | CSS selector matching exactly one managed element |
| `disabled` | Deactivate controller and release its target |
| `editing` | Force visibility without changing data |
| `debug` | Enable local console diagnostics |

Without `target`, the controller manages its descendants.

```html
<tj-html-directives>
  <p x-text="'Hello World'"></p>
</tj-html-directives>
```

### target

Manage an external element and its descendants.

```html
<tj-html-directives target="#content"></tj-html-directives>

<section id="content">
  <p x-text="'Hello World'"></p>
</section>
```

Multiple controllers are allowed, but their managed areas
must not overlap. The earlier connected controller wins.

### disabled

```html
<tj-html-directives disabled>
  <p x-text="'Inactive binding'">Original text</p>
</tj-html-directives>
```

Remove the attribute to reactivate bindings.

### editing

```html
<tj-html-directives editing>
  <section x-show="false">
    Visible in editing mode.
  </section>
</tj-html-directives>
```

Both `x-show` and `x-if` are forced visible.
Text and attribute bindings remain active.

Prefer `x-show` for editable content: changes to an
`x-if` clone are not persisted to its source template.

### debug

```html
<tj-html-directives debug>
  <p x-text="'Debug example'"></p>
</tj-html-directives>
```

Controller flags are presence-based Boolean attributes.
Remove them to disable the respective behavior.

## Directives

Place the following examples inside an active controller.

| Directive | Effect |
|---|---|
| `x-show` | Show or hide existing DOM |
| `x-if` | Insert or remove template content |
| `x-text` | Bind plain text |
| `x-bind:attribute` | Bind one attribute |
| `x-bind` | Bind an attribute map |
| `x-bind:class` | Bind CSS classes |
| `x-transition` | Animate visibility changes |

### x-show

Hide elements while retaining DOM and input state.

```html
<label>
  <input type="checkbox" name="details">
  Show details
</label>

<section x-show="field('details')" hidden>
  Additional information
</section>
```

Use a negated expression for inverse visibility:

```html
<p x-show="!field('details')">
  Details are hidden.
</p>
```

### x-if

Create and remove DOM dynamically.
Requires a template element.

```html
<input type="checkbox" name="extra">

<template x-if="field('extra')">
  <label>
    Extra information
    <input name="extraInfo">
  </label>
</template>
```

New clones are created when the condition becomes true again.

### x-text

Replace content with plain text, never HTML.

```html
<input name="username">

<p x-text="'Hello ' + (field('username') || 'Guest')"></p>
```

`null` and `undefined` produce empty text.

### x-bind:attribute

Bind individual HTML attributes.

```html
<input type="checkbox" name="accepted">

<button x-bind:disabled="!field('accepted')">
  Continue
</button>
```

Boolean attributes use truthiness.
For ordinary attributes, `null` and `undefined` remove
the attribute; other values are converted to strings.

#### x-bind:value

Updates the control's value property (one-way binding).

```html
<input name="source">

<input x-bind:value="field('source')" readonly>
```

### x-bind

Bind multiple attributes using an object.

```html
<input type="checkbox" name="enabled">

<input name="details"
       x-bind="{
         disabled: !field('enabled'),
         required: field('enabled'),
         placeholder: 'Enter details'
       }">
```

Omitted map keys restore their original attribute state.

### x-bind:class

Bind classes using an object or a string.

```html
<input type="checkbox" name="active">

<div class="card"
     x-bind:class="{ 'is-active': field('active') }">
  Status
</div>
```

```html
<div class="card"
     x-bind:class="field('active') ? 'active' : 'inactive'">
  Status
</div>
```

Preserve unrelated static classes.
Do not control the same class through multiple bindings.

### x-transition

Requires transition CSS or custom animation styles.
Use with either `x-show` or `x-if`.

```html
<input type="checkbox" name="visible">

<div x-show="field('visible')" x-transition>
  Default fade
</div>

<div x-show="field('visible')" x-transition="slide">
  Slide
</div>

<div x-show="field('visible')" x-transition="scale">
  Scale
</div>

<template x-if="field('visible')" x-transition="fade">
  <div>Animated template content</div>
</template>
```

Customize timing:

```css
tj-html-directives {
  --tj-transition-duration: 300ms;
  --tj-transition-easing: ease-in-out;
}
```

Custom animations can target `data-tj-transition`
and `data-tj-transition-phase` (`enter` or `leave`).

Leave animations finish before hiding or removal.
Reduced Motion is respected.

## Expression helpers

| Helper | Returns |
|---|---|
| `field(name)` | Named field value |
| `value(selector)` | Value of the matching control |
| `previousField()` | Value of the preceding named control |
| `$data` | Controller data object |

`field()` and `previousField()` use the closest native
form or tj-form, otherwise the managed target.
`value()` searches the managed target.

### field()

```html
<select name="insurance">
  <option value="public">Public</option>
  <option value="private">Private</option>
</select>

<div x-show="field('insurance') === 'private'">
  Private insurance details
</div>
```

### value()

```html
<input id="search">

<p x-text="value('#search') || 'No search term'"></p>
```

### previousField()

```html
<label>
  <input type="checkbox" name="confirmed">
  Confirm
</label>

<p x-show="previousField()">Confirmed.</p>
```

Input/change events, tj-form update events and DOM
mutations trigger automatic refreshes.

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

For plain objects, refresh after mutations.

```ts
const controller = document.querySelector('tj-html-directives')!;
controller.data = { title: 'News', published: false };
controller.data.published = true;
controller.refresh();
```

## Registered functions

Register synchronous, read-only application helpers.

```ts
import {
  registerBindingFunction,
  refreshHtmlDirectives
} from '@trunkjs/html-directives';

const unregister = registerBindingFunction(
  'isPage',
  (name: string) => name === 'careers'
);
```

```html
<section x-show="isPage('careers')">
  Careers
</section>
```

Call `refreshHtmlDirectives()` after external data changes.
Call `unregister()` when the helper is no longer needed.

## Conditional form fields

```html
<input type="checkbox" name="custom">

<label x-show="field('custom')">
  Details
  <input name="details"
         x-bind:required="field('custom')"
         x-bind:disabled="!field('custom')">
</label>
```

Hidden controls retain values. Use disabled bindings or
`x-if` to exclude native controls as appropriate.

tj-form validates visible controls but retains hidden
and disabled field data in its object payload.
Filter submitted data according to application requirements.

## DevTools

```js
TrunkJS.htmlDirectives.debug(true);
TrunkJS.htmlDirectives.list();
TrunkJS.htmlDirectives.inspect($0);
TrunkJS.htmlDirectives.refresh();
```

Inspection returns the expression, last result, timestamp,
trigger, error and visibility/mount state.

Inspection results may contain sensitive form values.

## Constraints

- Use trusted developer-authored markup only.
- Expression evaluation requires CSP `unsafe-eval`.
- Expressions execute JavaScript with application privileges.
- Avoid side effects in expressions.
- Use only one visibility directive per element.
- Do not combine x-show with x-bind:hidden.
- Do not bind event handlers or directive attributes.
- No Alpine runtime, x-model, x-on or x-effect.
- Use negated x-show instead of x-hide.
- Use x-bind:value instead of x-value.
- Use x-bind instead of x-attr.

Do not invent unsupported directives. Propose the supported
alternative and ask before implementing new syntax.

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
