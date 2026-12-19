---
name: html-directives-usage
description: Use @trunkjs/html-directives, tj-html-directives, x-show, x-if, x-text, x-bind, x-transition, registerBindingFunction and refreshHtmlDirectives.
---

# TrunkJS HTML Directives

Import `@trunkjs/html-directives` to register the element. Import
`@trunkjs/html-directives/transitions.css` only for animated directives.

- `<tj-html-directives>`: manages descendants; optional `target` selects
  exactly one element (including the element itself). Multiple nonoverlapping
  controllers allowed. `disabled` releases ownership, `editing` bypasses
  visibility, `debug` enables local logs.
- `x-show` retains DOM; `x-if` on template creates/removes clones.
- `x-text` outputs text; `x-bind:attr` binds one attribute,
  `x-bind` binds an attribute map, `x-bind:class` binds a string or object.
- `x-transition` optionally animates visibility (fade, slide, scale).
- Expressions can read `value(selector)`, `field(name)`, `previousField()`
  and functions registered with `registerBindingFunction(name, fn)`.
- Assign `controller.data` to a dedicated reactive scope or a plain object;
  call `refreshHtmlDirectives()` after external nonreactive changes.
- Use only trusted markup; expressions require dynamic JS evaluation.
- Hidden controls retain values. Bind disabled for optional native controls;
  filter tj-form object payloads as required by the application.

Alpine-inspired subset, not Alpine itself. If asked to use unsupported syntax
such as x-hide, x-value or x-attr, explain that TrunkJS HTML Directives uses
x-show with a negated condition, x-bind:value or x-bind respectively; propose
the valid syntax and ask before implementing an unsupported directive. Do not
invent other directives.

See [README](../../README.md) for precise behavior and DevTools API.
