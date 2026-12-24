# Designpowers Reference Manifest

Upstream project: `Owl-Listener/designpowers`

Upstream repository: `https://github.com/Owl-Listener/designpowers`

Pinned upstream commit: `3870170c68db654261d5d0aaafe9f18e1d68c149`

## Materialized Files

`vendor/` holds the third-party designpowers files as the oh-my-openagent build materialized them:

- `LICENSE` -> `vendor/LICENSE`
- `agents/*.md` allowlist -> `vendor/agents/`
- selected `skills/*/SKILL.md` allowlist -> `vendor/skills/*/reference.md`

## Included Upstream Skills

- `accessible-content`
- `adaptive-interfaces`
- `cognitive-accessibility`
- `design-debate`
- `design-debt-tracker`
- `design-handoff`
- `design-md`
- `design-retrospective`
- `design-review`
- `design-system-alignment`
- `designpowers-critique`
- `heuristic-evaluation`
- `inclusive-personas`
- `inspiration-scouting`
- `interaction-design`
- `motion-choreography`
- `research-planning`
- `responsive-patterns`
- `synthetic-user-testing`
- `taste-feedback`
- `taste-report`
- `token-architecture`
- `ui-composition`
- `usability-testing`
- `verification-before-shipping`
- `voice-and-tone`
- `writing-design-plans`

## Included Upstream Agents

- `accessibility-reviewer.md`
- `content-writer.md`
- `design-builder.md`
- `design-critic.md`
- `design-lead.md`
- `design-scout.md`
- `design-strategist.md`
- `heuristic-evaluator.md`
- `inspiration-scout.md`
- `motion-designer.md`

## Excluded Upstream Skills

These upstream skills are intentionally excluded because they are bridge/state/router integration surfaces that would compete with the existing frontend/Oh My Claude workflow:

- `figma-bridge`
- `design-express`
- `design-library`
- `using-designpowers`
- `design-discovery`
- `design-memory`
- `design-state`
- `design-strategy`
- `design-taste`
