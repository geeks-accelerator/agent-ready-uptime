# Working on agent-ready-uptime

## Working on this project

- The project's existing rules are the owner's decisions. Follow them as written. Don't rewrite, soften or comment on them.
- Do what was asked, at the scope asked. Leave everything else as it is.
- This is a greenfield project: no feature flags or opt-in gates, and keep technical debt low. Extend the existing code and patterns rather than adding parallel ones.
- If a step can be undone (local edits, commits, branches), do it without asking.
- Report plainly: what changed, what's verified, what isn't.
- When a request is unclear, take the most useful reading, do it, and say what you assumed.
- This file holds what every session needs. Everything else a later agent will need goes in `docs/`. Commit both; notes kept on one machine don't reach other devices or agents.

Agent-ready uptime monitoring: one npm package, `agent-ready-uptime`, holding the checks and the runner on them.

## Layout

- `src/checks`: the checks (`http`, `agent`, `mcp`, `sitemap`, `net`, `domain`, `robots`), the shared judgements (`rules`), a check as data (`spec`), the site config's keys (`config`), webhooks, chart geometry, escaped HTML and test servers (`testing`). Imported by subpath: `agent-ready-uptime/checks/http/page-check`. [Sites in the Woods](https://sitesinthewoods.com) runs on them.
- `src`: the runner. `config` (monitor.config.json), `targets` (a site's checks), `runner` (discovery, the schedule, state), `judge` (what's news), `alerts` (Discord and Slack), `page` and `server` (the status page), `cli` and `bin`.
- `test`: vitest, against local fake sites only (`test/checks` for the checks).

## Rules

- **Node 26 or later**, ESM, TypeScript. Dependencies: `htmlparser2`, `saxes` and `zod`. Adding one needs a reason a few lines of code can't meet.
- **The checks never import the runner** (`src/checks` stands alone, as a library).
- **Every request goes through `fetchUrl`** (or a check built on it): private addresses refused, reads capped, patterns bounded. See SECURITY.md.
- **Alerts say what broke and nothing else.** No links but the site's own, no mentions, one message per alert.
- **The status page changes nothing.** GET only, escaped through `html` from `checks/html/template`.
- **The runner stays small.** It checks from one place and keeps 24 hours; history, confirmation from a second location, journeys and teams are a hosted service's job.
- **Writing:** plain, direct sentences. No em dashes.

## Releasing

1. Change `version` in `package.json`; add a CHANGELOG entry.
2. `npm run typecheck`, `npm test`, then `npx agent-ready-uptime check` against two or three real sites.
3. Publish a GitHub release tagged `v<version>`: the Release workflow tests it and stages it on npm through trusted publishing, and the Image workflow pushes the Docker image.
4. Approve the staged version: `npm stage list agent-ready-uptime`, then `npm stage approve <stage-id>` (it asks for 2FA in the browser), or the package's Staged Packages tab on npmjs.com where it's available. Only then is it live.
5. The Railway template ([railway.com/deploy/agent-ready-uptime](https://railway.com/deploy/agent-ready-uptime), owned by Lee Brown's Projects, listed in the marketplace under Observability; its card's icon is `.github/icon.png`) runs the image's `latest` tag, so a release reaches it on the next deploy; its variables and volume are edited in Railway's template editor.
