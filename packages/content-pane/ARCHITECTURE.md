# Content Pane architecture

## Purpose

`@trunkjs/content-pane` turns flat, heading-based CMS output into a section tree
and applies declarative layout elements without coupling authored content to an
application framework. Markdown processors such as Jekyll or Demo Viewer first
produce HTML; `<tj-content-pane>` then owns section arrangement and layout
transformation.

## Package-skill architecture

| Skill | Responsibility |
| --- | --- |
| [content-pane-user](skills/content-pane-user/SKILL.md) | Section tree, layout syntax, Markdown/Kramdown, HR controls, attributes and slots. |
| [content-pane-developer](skills/content-pane-developer/SKILL.md) | Component development, integration, testing and debugging. Requires content-pane-user. |

The User Skill owns the layout grammar and must be loaded before interpreting
or modifying layout attributes. Keep runtime-specific instructions in the
Developer Skill; do not duplicate the layout grammar.

## Publication boundary

The package-local skills and their references are published with the npm
package. This `ARCHITECTURE.md` is internal maintainer guidance and must not be
copied to `dist` or published as consumer documentation.
