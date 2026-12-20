# AGENTS.md

This file is the canonical guidance for every coding agent working in this repository: Codex, Claude Code, Gemini CLI and any other agent that reads `AGENTS.md`. `CLAUDE.md` and `GEMINI.md` only import this file. Edit this file, not those adapters.

## Public repository: public knowledge only

**This repository is public, and so is everything it ships.** Skills.sh installs straight from it, and release automation copies `skills/` into the public `XYOracleNetwork/xyo-claude-plugin` and `XYOracleNetwork/xyo-codex-plugin` repos. Anything committed here can be read by anyone. Deleting it later does not take it back: it stays in git history, in tagged releases, in both mirrors and in every copy users have already installed.

**Add only public knowledge**: things a developer outside XY Labs could learn from public sources. That means published npm packages and their READMEs, public GitHub repositories, publicly served endpoints, public docs and specs, and public chain data. This applies to the whole repo, not only `skills/`: evals, fixtures, scaffold templates, README, CHANGELOG, commit messages and PR titles and descriptions are all public too.

Never add:

- **Secrets of any kind.** That includes API keys, tokens, PATs, passwords, private keys, seed phrases, webhook URLs and signed URLs. It also covers "test" credentials that hold value or unlock a shared environment, such as a funded testnet or Sequence account. The only exceptions are published, well-known test vectors and fixtures whose keys hold nothing.
- **Private repositories.** Do not link to them, name paths inside them, or carry over content from them (docs, file layout, README text, test structure). Check before citing a repo: `gh api repos/<owner>/<repo> --jq .visibility` must say `public`.
- **Unpublished or restricted packages.** Do not document their APIs, give install steps that need private registry access, or add them to scaffold templates. Check with an anonymous `npm view <package> version`: `E404` means it is not public. Run it outside the repo, because npm refuses to run inside it.
- **Internal infrastructure.** This covers hosts that are not publicly served, internal IPs, cloud account, project and zone IDs, bucket and cluster names, internal dashboards, deployment topology and operator runbooks for XYO's own systems. It also covers how production keys, wallets, validators or the treasury are held and secured.
- **Personal information.** This covers people's names (other than public authorship), email addresses (other than public support addresses), usernames, machine names, local filesystem paths and one person's own dev setup.
- **Unannounced business and process detail.** This covers unreleased products and specs, roadmaps and dates, pricing, token economics, partners and customers, internal codenames, team channels, ticket links and anything marked internal, private, confidential or restricted.

When a skill would depend on something that is not public yet, such as a package still restricted, an endpoint not yet served or a spec not yet published, leave it out until it is public. If the skill must acknowledge it, say only that it is not publicly available, with no internals. Cite public sources only: npm package pages, public repos and docs.xyo.network.

Internal XY Labs workflows and knowledge belong in XY Labs' separate private skills repository, not here. When you are unsure whether something is public, leave it out and ask.

## Purpose

This repo serves three roles:

1. **Skill source of truth for XYO/XL1 domain layers** — `xyo-knowledge` and `xl1-*` under `skills/`. Installed directly by [Skills.sh](https://skills.sh) and mirrored to marketplace repos for Claude Code and Codex. Layers 1–2 (`xy-development`, `xy-toolchain`) are owned by [`ariestools/ariestools-skills`](https://github.com/ariestools/ariestools-skills); this repo keeps temporary redirect stubs only, and they ship to Skills.sh only — the Claude and Codex renderers drop them.
2. **Scaffold tool** — `packages/xl1-scaffold/` scaffolds a new XL1 app (React dApp, `xl1-service` backend, plain Node service/CLI, or a full-stack pnpm monorepo) with the correct dep graph, tsconfig, ESLint, and smoke test wired up.
3. **Evaluation test bed** — `src/` is where a rock-paper-scissors game gets built to test the skill stack's quality.

The skills themselves are the primary artifact. When implementation reveals incorrect or misleading guidance in a skill, update the skill file — not just the application code.

## Distribution Model

The Claude Code and Codex marketplaces want incompatible repository layouts, so this repo ships *just the source* and renders marketplace-shaped trees into two mirror repos on each release:

- **`XYOracleNetwork/xyo-skills`** (this repo) — source of truth for XYO/XL1 domain skills. Skills.sh installs from here directly, so it is the only channel that still carries the two redirect stubs.
- **`XYOracleNetwork/xyo-claude-plugin`** — Claude Code marketplace target. Written by release automation; do not edit by hand.
- **`XYOracleNetwork/xyo-codex-plugin`** — Codex marketplace target. Written by release automation; do not edit by hand.

The render pipeline lives at `scripts/marketplace-sync/`:

- **`metadata.json`** — single canonical, marketplace-agnostic plugin metadata. Contains version, description, keywords, author, category, brand assets, capabilities. Edit this when changing what's advertised in any marketplace.
- **`build-claude.mjs`** — reads `metadata.json` and emits the Claude marketplace tree. By default the skills are **split across several plugins**: a root `.claude-plugin/marketplace.json` + `README.md` + `LICENSE`, and `plugins/<name>/{.claude-plugin/plugin.json,README.md,LICENSE,skills/}` per plugin. The split exists because the Claude plugin directory refuses a plugin folder from an organization that is not Verified when it holds more than 500 KiB of non-image files or ships scripts. `--combined` emits the earlier single plugin (`.claude-plugin/{marketplace,plugin}.json` + `skills/` + `assets/` + `LICENSE`) for local development and the eval runner. Either way the nine real skills ship and the redirect stubs do not. `--sunset` emits the last version of the original directory listing instead.
- **`claude-plugins.mjs`** — the Claude split. It defines each plugin's display name (XYO and XL1 always in capitals; `name` is the lowercase install ID), skills and dependencies, and which plugins are submitted to the directory (`directory: true`). It also replaces each link to a skill in another plugin, or in ariestools-skills, with a plain reference such as `xl1-knowledge/gateway.md#units`, because the directory refuses skills that send Claude to a URL for instructions. The `xyo-skills` plugin is a bundle with no skills that depends on all the others, so existing `xyo-skills@xyo-skills` installs keep the whole set. Every new skill must be added to exactly one plugin; the renderer fails otherwise.
- **`sunset.mjs`** — the `--sunset` plugin: a notice, with no other skills, that names the plugins replacing the original listing. It is published from the mirror's `directory-sunset` branch; see `DEVELOPMENT.md`.
- **`check-claude-directory.mjs`** — fails when a `directory: true` plugin in a rendered Claude tree would be refused by the directory (file types, 500 KiB of non-image files, 256 KiB per file, 512 files, README of 40+ words, LICENSE, `dependencies` in `plugin.json`, text that reads a secret-named variable such as `process.env.SEED_PHRASE` or `$PWD`, skills that send Claude to the web for instructions, text that names an image or font in a plugin that ships an icon, a `/plugin install` command for another plugin, and more than 260 KiB of text, past which the directory's scan may not finish). `--folder` checks one plugin folder. Skill examples therefore take secrets as parameters the caller supplies, never from `.env` or the environment, and skill text never tells Claude to fetch or read instructions from a URL or another repository.
- **`build-codex.mjs`** — same, for Codex. Codex nests the plugin payload under `plugins/xyo-skills/`, so the tree is `.agents/plugins/marketplace.json` + `plugins/xyo-skills/.codex-plugin/plugin.json` + `plugins/xyo-skills/{skills,assets}/` + `LICENSE`.
- **`lib.mjs`** — shared CLI / output / copy plumbing, including the redirect-stub filter: any skill whose `SKILL.md` frontmatter has `metadata.status: redirect` or `metadata.internal: true` is left out of both trees (stub detection is shared with the validator via `scripts/skill-layers.mjs`).

When a marketplace changes its required schema, edit the corresponding renderer — `metadata.json` stays marketplace-neutral. Render locally before pushing:

```shell
pnpm sync:claude --out .preview/claude-split   # inspect the would-be (split) Claude tree
node scripts/marketplace-sync/check-claude-directory.mjs .preview/claude-split
pnpm sync:codex  --out .preview/codex          # inspect the would-be Codex tree
```

`.preview/` is gitignored. Release-please owns the version: `version.txt` is the source of truth (`release-type: "simple"`), and the `extra-files` in `release-please-config.json` cascade it into `metadata.json` (`$.version`) and into `metadata.version` of every `SKILL.md` (the `# x-release-please-version` marker; the stubs included). The release workflow then bakes the release tag into every rendered manifest via the renderer's `--version` flag.

Skills use progressive loading — each `SKILL.md` is a lightweight router that directs you to read sub-files on demand based on context. Layers cascade top-down:

```
Layer 11: xyo-sub-protocol/ — Normative sub-protocol repository structure (root WHITEPAPER.md and HISTORY.md). Sits beside layers 5–10
Layer 10: xl1-build/        — Planning wizard: vague build request → concrete dApp spec
Layer 9: xl1-scaffold/      — Bootstrap new XL1 apps (React dApp, xl1-service, Node service, monorepo)
Layer 8: xl1-testing/       — Local dev-chain, headless testnet verification, browser-mode tests, dApp Definition of Done (dapp-checklist.md)
Layer 7: xl1-dapp-kit/      — Headless application contracts (manifest, ports, recovery, hosting)
Layer 6: xl1-patterns/      — Architecture principles + prescriptive application patterns (commit-reveal, markets, exchange, tokens, wallet UX, …)
Layer 5: xl1-data-patterns/ — Chain data patterns (indexing, inscription substrate, Statement Graph, Event Kit wakes)
Layer 4: xl1-knowledge/    — XL1 chain, datalakes, gateway, wallet, FinalizedBlockStream
Layer 3: xyo-knowledge/    — XYO payloads, bound witnesses, modules, identity
Layer 2: xy-toolchain/     — REDIRECT → ariestools/ariestools-skills (do not edit body docs here)
Layer 1: xy-development/   — REDIRECT → ariestools/ariestools-skills (do not edit body docs here)
```

When building application features on XL1, start with Layer 6's SKILL.md (`xl1-patterns`) — it provides recipe-style patterns that compose primitives from all lower layers, plus the architecture principles for multi-party dApps. When indexing chain data or building on inscriptions, the Statement Graph or Event Kit wakes, also load Layer 5 (`xl1-data-patterns`). When adopting `@xyo-network/dapp-kit*`, also load Layer 7. Before calling a dApp done, walk Layer 8's dApp Definition of Done (`skills/xl1-testing/dapp-checklist.md`). When working on XL1 infrastructure or need reference docs, start with Layer 4. When creating or reviewing a normative XYO sub-protocol repository, read Layer 11 (`skills/xyo-sub-protocol/SKILL.md`).

**Layering is enforced, not just documented.** Each `SKILL.md` declares its layer as `metadata.layer` (the line after `version:`), and every non-stub router has a `## Skill layers` section with a `- **Builds on:**` bullet (relative links to lower-layer routers only, `../<skill>/SKILL.md`; layers 1–2 via the https://github.com/ariestools/ariestools-skills URL) and a `- **Hands off to:**` bullet (higher-layer routers only; `none` for xl1-build and for xyo-sub-protocol, which sits beside the cascade). Lower layers hand off upward; they do not depend on higher layers.

**Do not expand `skills/xy-development` or `skills/xy-toolchain` in this repo.** They are redirect stubs (`metadata.status: redirect`, `metadata.internal: true`); edit and release those skills in ariestools-skills. They ship to Skills.sh only, and no relative link may point into them — link the ariestools-skills URL instead. `scripts/validate-skills.mjs` enforces the stub allowlist and the no-stub-links rule.

**Skill validation** — `pnpm validate:skills` (`node scripts/validate-skills.mjs skills`) fails on:
- invalid frontmatter (`name`, `description`), non-ASCII or hyphenated schema literals, and stub allowlist / size-cap violations;
- **links and anchors** — every relative link in `skills/**/*.md` (except generated `skills/*/scripts/**`) must resolve inside `skills/`, and every `#anchor` must match a GitHub heading slug in the target (duplicates take `-1`, `-2`); links inside code spans and fenced blocks are ignored;
- **layer direction** — missing, non-integer, or duplicate `metadata.layer`; a router without the `## Skill layers` bullets; a "Builds on" link that is not to a strictly lower-layer router, or a "Hands off to" link that is not to a strictly higher one;
- **stub links** — any relative link from a non-stub file into a redirect-stub directory.

Upward links in body text (a lower layer linking a higher one, outside `## Skill layers`) are a **non-fatal warning**, printed as a per-edge table so drift stays visible. Unit tests for the validator helpers run with `pnpm test:scripts` (`node --test scripts/*.test.mjs`).

## Development

**Package manager:** pnpm (enforced — never use npm or yarn in this repo)

**Node version:** >=26 required. Volta pins Node 26.9.0 and pnpm 12.10.1; `packageManager` pins the same pnpm (with its integrity hash), so any pnpm 10 or later switches to 12.10.1 inside the repo. Node 25+ no longer bundles corepack. Without Volta, install pnpm directly, or run `npm i -g corepack` and then `corepack enable`. Non-auth pnpm settings (`allowBuilds`, `minimumReleaseAge`, `verifyDepsBeforeRun`) live in `pnpm-workspace.yaml`.

**Branching:** Gitflow with `develop` as the integration branch. Feature branches use `feature/<description>` off `develop`. Never rewrite git history (no amend, rebase, or force push).

**Merge method by PR type:** the strategy matters for keeping `main` and `develop` in sync. `required_linear_history` is intentionally **off** on `main` so the integration PR can be merge-committed.

| PR type | Head | Base | Merge method |
|---|---|---|---|
| Feature/fix PR | `feature/*` | `develop` | Squash |
| Integration PR | `develop` | `main` | **Merge commit** (preserves ancestry; never squash — squashing creates phantom commits in `git log main..develop` that grow over time) |
| Release-please PR | `release-please--*` | `main` | Squash (release-please's recommended flow — keeps each release as one tidy commit on `main`) |
| Sync PR | `main` | `develop` | Merge commit (already auto-applied by `sync-main-to-develop.yml`) |

**Principle:** squash is fine when the source branch is throwaway (feature branches and release-please's auto-generated branch are deleted after merge — there's nowhere for phantom commits to accumulate). Squash is harmful when both source and target are long-lived branches (`develop` and `main`), because the originals stay on the source forever without ancestry to the new squash commit on the target. So `feature → develop` and `release-please → main` squash; `develop ↔ main` always merge-commit.

**Releases:** Automated by [release-please](https://github.com/googleapis/release-please).
- Use conventional commit prefixes (`feat:`, `fix:`, `docs:`, `chore:`, `feat!:` for breaking) — release-please reads them for `CHANGELOG.md` content. Versioning is configured `always-bump-patch`, so any merge to `main` produces a release; the prefix only affects the changelog text.
- `lint-pr-title.yml` enforces conventional titles on PRs into both `main` (only `feat:` / `fix:` accepted) and `develop` (any conventional type — `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, etc.). The develop-side lint matters because feature-PR squash commits travel to `main` via the integration PR's merge commit, and release-please scans those individual subjects when building the changelog.
- To ship: PR `develop` → `main` with a `feat:` or `fix:` title and merge using the **"Create a merge commit"** option (not squash). Release-please then opens a Release PR against `main` that bumps `version.txt` (the source of truth for `release-type: "simple"`) and cascades that version into `scripts/marketplace-sync/metadata.json` and the per-skill `SKILL.md` frontmatter. Merging that PR tags the release; the `sync-marketplaces` job then renders and pushes the new version into the Claude and Codex mirror repos.
- After release, `sync-main-to-develop.yml` auto-opens **and auto-merges** a `main → develop` PR using the **merge-commit** method. Do not squash this PR if you ever merge it manually — squashing breaks the ancestry link between `main` and `develop` and makes them drift over time.
- Release-please and the post-release sync use `secrets.RELEASE_PLEASE_TOKEN`: a fine-grained PAT with resource owner `XYOracleNetwork`, selected for `xyo-skills` only, with Contents, Pull requests, and Workflows read/write. This independently scoped credential allows generated PR checks and release-triggered synchronization to run. Workflow `permissions:` cannot elevate a PAT. Track its expiration and required organization approval.
- The marketplace sync uses the separate `secrets.MARKETPLACE_SYNC_TOKEN`, with resource owner `XYOracleNetwork` and selected only for `xyo-claude-plugin` and `xyo-codex-plugin`, with Contents read/write. Do not reuse a token scoped to another organization or a broad local login. See `DEVELOPMENT.md` for setup and retry instructions; the Release Please workflow supports manual dispatch on `main` after credential repair.
- Don't bump versions by hand — release-please owns those files. Anchored at `b1bc7eb`; older `feat:`/`fix:` commits are not rolled forward.

**CI:**
- `validate-plugins.yml` (push/PR to `main`/`develop`) — runs the renderers (split, `--combined` and `--sunset` Claude, Codex) into tmp dirs and validates the generated manifests pass marketplace structural assertions, including that no `plugin.json` declares `dependencies`, that every plugin has a `displayName`, that every dependency in a marketplace entry is listed, and that the `xyo-skills` bundle exists. It runs `check-claude-directory.mjs` on the split tree and the sunset plugin, and asserts no tree contains `evals/` or a redirect stub (`skills/xy-development`, `skills/xy-toolchain`) and each contains the nine real skills (in the split tree, each in exactly one plugin). It fails if a shipped tree has an SVG with a `<style>` element (Anthropic's plugin directory refuses them, so SVGs under `assets/` set fills as attributes) or a skill that reads or stores an OS-keychain password. It then re-runs the skill validator on each rendered `skills/` tree so no link dangles into an excluded stub, with `--rendered` for split plugins, which hold only part of the stack, so the whole-stack layer rules apply to the source only. It also verifies the scaffold runtime in `skills/xl1-scaffold/` is in sync with its TS source.
- `validate-skills.yml` (PRs touching `skills/**`, `scripts/*.mjs` or `scripts/marketplace-sync/**`) — runs the script unit tests (`node --test scripts/*.test.mjs`) and `node scripts/validate-skills.mjs skills`.
- `release-please.yml` (push to `main`) — opens/merges release PRs. When release-please tags a release, the follow-up `sync-marketplaces` job renders and pushes to `xyo-claude-plugin` and `xyo-codex-plugin` (matrix; `fail-fast: false`).
- `lint-pr-title.yml`, `sync-main-to-develop.yml` — see **Releases** above.

To validate manifest generation locally:
```shell
pnpm sync:claude --out .preview/claude-split && jq empty .preview/claude-split/.claude-plugin/marketplace.json .preview/claude-split/plugins/*/.claude-plugin/plugin.json
node scripts/marketplace-sync/check-claude-directory.mjs .preview/claude-split
pnpm sync:codex  --out .preview/codex  && jq empty .preview/codex/.agents/plugins/marketplace.json .preview/codex/plugins/xyo-skills/.codex-plugin/plugin.json
```

**Workspace layout** (pnpm workspaces):
- `/` — workspace root (`package.json`, `pnpm-workspace.yaml`; pnpm 11+ reads only auth and registry settings from `.npmrc`, which is gitignored)
- `/packages/xl1-scaffold/` — the scaffold CLI (TS source under `src/`, raw template files under `templates/`, compiled output in `dist/`)
- `/evals/` — behavioral eval suite (`evals/<skill>/<case>/`), run with `claude plugin eval` via `scripts/eval/run.mjs`. A sibling of `skills/` so no renderer ever ships it; see `evals/README.md`.
- `/src/` — target for the scaffolded app. **Not** a workspace member (`pnpm-workspace.yaml` only lists `packages/*`), so `pnpm -w` commands do not recurse into it. The scaffold generates `src/` as a standalone pnpm project; run its scripts from inside `src/`.

**Scaffold usage** (run from repo root):
```shell
pnpm install                                # install workspace deps
pnpm -w run build                           # build the scaffold
pnpm -w run scaffold src                    # scaffold React dApp into ./src (default)
pnpm -w run scaffold src --template=node    # scaffold Node service instead
pnpm -w run scaffold:dev src --template=node # skip build, run straight from TS via tsx
```

Once `src/` has a `package.json`, use its scripts (e.g. `pnpm build`, `pnpm lint`, `pnpm test`, `pnpm dev`) from inside `src/` — never raw tool commands.

**Common commands** (run from repo root):
```shell
pnpm -w run build             # build all packages (scaffold → plugin sync)
pnpm -w run lint              # lint all packages
pnpm -w run typecheck         # type-check all packages
pnpm validate:skills          # validate skills/ (frontmatter, links/anchors, layers, stub links)
pnpm test:scripts             # unit tests for scripts/ (validator helpers)
pnpm eval:smoke               # smoke-tagged eval cases, one run each
pnpm eval                     # full eval suite, three runs per case
```

The evals spend real model budget and are deliberately **not** wired into CI — run `pnpm eval:smoke` (or `pnpm eval`) by hand before a `develop` → `main` integration PR. `pnpm validate:skills` is free and safe to run anywhere.

**Scaffold package** (run from `packages/xl1-scaffold/`):
```shell
pnpm test                                   # run tests (vitest)
pnpm test:watch                             # watch mode
pnpm vitest run path/to/file.test.ts        # run a single test file
pnpm vitest run -t "test name pattern"      # run tests matching a name
pnpm lint:fix                               # auto-fix lint issues
```

**Scaffold build chain:** `clean → tsc → copy-templates → sync-to-plugin` compiles TS, copies template files, and writes the runtime into `skills/xl1-scaffold/scripts/scaffold/`. CI fails if committed source drifts from the synced runtime.

**Editing skills:** This repo no longer carries marketplace manifests at its root, so there is no plugin to load from the repo root (`claude --plugin-dir ./` finds nothing). Instead, render a local preview tree and point the agent at that.

Claude Code:

```shell
pnpm sync:claude --out .preview/claude --combined
claude --plugin-dir .preview/claude
```

`--combined` loads every skill as one plugin with its relative links intact, so links resolve to your working copy; the default split layout replaces links between plugins with plain references. Re-run `pnpm sync:claude --out .preview/claude --combined` (or `/reload-plugins` if you're only editing files inside `.preview/claude/skills/` directly) after each skill change.

Codex: register the rendered tree as a local marketplace:

```shell
pnpm sync:codex --out .preview/codex
codex plugin marketplace add /absolute/path/to/xyo-skills/.preview/codex
codex plugin add xyo-skills@xyo-skills
```

After each skill or metadata change, re-run `pnpm sync:codex --out .preview/codex` and then `codex plugin add xyo-skills@xyo-skills` to reinstall, and start a new Codex thread so the updated skills are picked up.

See `DEVELOPMENT.md` for the persistent local-marketplace options.

## Key Conventions (from the skills)

- **Public knowledge only** — this repo and everything it ships are public; see [Public repository: public knowledge only](#public-repository-public-knowledge-only)
- **ESM only** — no CommonJS
- **Root barrel imports** — `@xyo-network/sdk` (XYO), `@xyo-network/xl1-sdk` (XL1 protocol), `@xyo-network/chain-sdk` (XL1 runtime). Tree shaking handles the rest. The pre-July-2026 `@xyo-network/sdk-js` and `@xylabs/sdk-js` names are deprecated compatibility shims (`@xylabs/sdk-js` → `@ariestools/sdk`) — never add them to new work.
- **Zod-first types** (XL1) — Zod schema is the source of truth, derive TS types from it
- **Never rewrite git history** — no amend, no rebase, no force push
- **Conventional commits** — `feat:`, `fix:`, `chore:`, `refactor:`, etc.

## Evaluation Prompt

The prompt used to test the skill stack:

> Build me a two-player rock paper scissors game on XL1. Use commit-reveal so neither player can see the other's move before both have committed. Record moves and outcomes on-chain. Include a UI where anyone can browse past games and results without connecting a wallet, and connected players can start and play games.
