# TrunkJS Content Pane

`@trunkjs/content-pane` erzeugt aus flachem, gerendertem Markdown einen
verschachtelten Section Tree als Grundlage für CSS und Layout-Komponenten.

## Beispiel

```markdown
## Leistungen

---
{: layout="div.card-grid" .pb-4}

### Beratung

Beschreibung der Beratung.

### Entwicklung

Beschreibung der Entwicklung.
```

`<tj-content-pane>` gruppiert die H3-Sections unter der H2 und dem
überschriftlosen Grid-Wrapper. So bleiben Inhalt und Darstellung getrennt.
Das Markdown zuerst zu HTML rendern und in `<tj-content-pane>` einbetten.

## Skills

- [User Skill](skills/content-pane-user/SKILL.md) – Markdown, Section Tree, Layouts und Slots.
- [Developer Skill](skills/content-pane-developer/SKILL.md) – Komponenten, Integration und Debugging.
