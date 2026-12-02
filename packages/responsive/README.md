# TrunkJS Responsive

`@trunkjs/responsive` applies DOM classes and inline styles at viewport breakpoints,
without element-specific resize listeners.

```ts
import '@trunkjs/responsive';
```

```html
<tj-responsive>
  <div class="d-none:md:d-block:xl:d-flex">Responsive content</div>
  <div style="width:100%" style-md="width:50%"></div>
</tj-responsive>
```

## Skills

- [User Skill](skills/responsive-user/SKILL.md) — responsive syntax, styles and arbitrary values.
- [Developer Skill](skills/responsive-developer/SKILL.md) — integration, cascade layers and debugging.
