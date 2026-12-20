# Development

This guide is for contributors to the `xyo-skills` repository — editing skill files locally, building the scaffold package, and shipping releases. If you just want to install and use the skills, see the [README](./README.md).

## Distribution Model (Quick Recap)

This repo is the **source of truth** for the skills (`skills/`) and the marketplace metadata (`scripts/marketplace-sync/metadata.json`). It is *not* itself a Claude Code or Codex marketplace. On release, automation renders marketplace-shaped trees into two dedicated mirror repos:

| Audience | Install target |
| --- | --- |
| [Skills.sh](https://skills.sh) | `XYOracleNetwork/xyo-skills` (this repo) |
| Claude Code marketplace | `XYOracleNetwork/xyo-claude-plugin` |
| Codex marketplace | `XYOracleNetwork/xyo-codex-plugin` |

The render scripts live under `scripts/marketplace-sync/`. See [AGENTS.md](./AGENTS.md#distribution-model) for the full picture.

## Developing Skills Locally

Because the marketplace manifests are *rendered*, not committed at the root, contributors load the plugin out of a local render directory:

```shell
pnpm sync:claude --out .preview/claude --combined   # render one Claude plugin holding every skill
pnpm sync:codex  --out .preview/codex               # render the Codex tree
```

`.preview/` is gitignored. Both commands are idempotent — re-running overwrites the rendered tree without touching anything else.

Without `--combined`, the Claude renderer produces the release layout instead: the skills split across several plugins (see [Claude plugin split](#claude-plugin-split)), with links between plugins replaced by plain references. Use `--combined` for local development so every link resolves to your working copy.

### Claude Code

#### Option 1: CLI Flag

```shell
pnpm sync:claude --out .preview/claude --combined
claude --plugin-dir .preview/claude
```

#### Option 2: Local Marketplace (interactive)

```shell
pnpm sync:claude --out .preview/claude --combined
# Inside a Claude Code session:
/plugin marketplace add ./.preview/claude
/plugin install xyo-skills
```

#### Option 3: Local Marketplace (settings.json)

```json
{
  "extraKnownMarketplaces": {
    "xyo-skills": {
      "source": {
        "source": "directory",
        "path": "/absolute/path/to/xyo-skills/.preview/claude"
      }
    }
  }
}
```

Then run `/plugin install xyo-skills` in your next session.

### Codex

```shell
pnpm sync:codex --out .preview/codex
codex plugin marketplace add /absolute/path/to/xyo-skills/.preview/codex
codex plugin add xyo-skills@xyo-skills
```

After editing skills or metadata, re-run `pnpm sync:codex --out .preview/codex` and then `codex plugin add xyo-skills@xyo-skills` to reinstall. Start a new Codex thread so the updated skills are picked up.

### Building the Scaffold Package (required for the `xl1-scaffold` skill)

The compiled scaffold ships inside the `skills/` tree and is consumed by every distribution channel, so this step is required for any local-install path above.

The `xl1-scaffold` skill invokes a compiled CLI bundled under `skills/xl1-scaffold/scripts/scaffold/`. That directory is **generated** from the TypeScript source at `packages/xl1-scaffold/`; it is not hand-authored. Before testing the scaffold skill locally, build it at least once:

```shell
pnpm install      # any pnpm 10+ switches to the pnpm 12.10.1 pinned in package.json
pnpm -w run build
```

The repo needs Node 26 or later (Volta pins 26.9.0). Node 25+ no longer bundles corepack, so if `pnpm` isn't on your PATH, install it directly or run `npm i -g corepack && corepack enable` first.

The build chain (`clean → tsc → copy-templates → sync-to-plugin`) compiles the TS source, mirrors the raw template files, and writes the resulting runtime into the skill directory.

Rebuild after any change to `packages/xl1-scaffold/src/` or `packages/xl1-scaffold/templates/`. CI fails the PR if committed source drifts from the synced runtime (`git diff --exit-code skills/xl1-scaffold/scripts`).

### Edit-Reload Cycle

Both Claude Code and Codex load skill content at startup. Because skills are loaded from the rendered `.preview/<flavor>/` tree, you also need to re-render after edits.

#### Claude Code

1. Edit a `SKILL.md` or sub-file in `skills/`
2. Re-render: `pnpm sync:claude --out .preview/claude --combined`
3. Run `/reload-plugins` in your Claude Code session
4. Changes are active for the rest of the session

#### Codex

1. Edit a `SKILL.md` or sub-file in `skills/`
2. Re-render: `pnpm sync:codex --out .preview/codex`
3. Reinstall: `codex plugin add xyo-skills@xyo-skills`
4. Start a new Codex thread so the updated skills are picked up

### Skill File Structure

Each skill is a directory under `skills/` containing a `SKILL.md` router and topic sub-files:

```
skills/
├── xy-development/       ← REDIRECT STUB only (canonical: ariestools/ariestools-skills; Skills.sh only, not rendered into the plugins)
│   ├── SKILL.md
│   └── workflow.md       ← deep-link shim
├── xy-toolchain/         ← REDIRECT STUB only (canonical: ariestools/ariestools-skills; Skills.sh only, not rendered into the plugins)
│   ├── SKILL.md
│   └── testing.md        ← deep-link shim
├── xyo-knowledge/
│   ├── SKILL.md
│   └── ...
├── xl1-*/
│   └── ...
└── ...
```

**Never restore full body docs under `xy-development` or `xy-toolchain` here.** Edit those skills in [`ariestools/ariestools-skills`](https://github.com/ariestools/ariestools-skills). `node scripts/validate-skills.mjs skills` enforces the stub allowlist and size caps, and rejects any relative link into a stub (link the ariestools-skills URL instead).

`SKILL.md` files require YAML frontmatter with `name`, a `description` field, and the skill's stack layer in `metadata.layer` (`metadata.version` is owned by release-please). Claude uses the description to decide when to activate the skill:

```yaml
---
name: xl1-example
description: When and why Claude should activate this skill.
metadata:
  version: 1.2.3 # x-release-please-version
  layer: 5
---
```

The body is a table of contents linking to sub-files with guidance on when to read each one. Claude loads sub-files on demand, not all at once. Every non-stub router also carries a `## Skill layers` section: a `- **Builds on:**` bullet linking only lower-layer routers (`../<skill>/SKILL.md`) and a `- **Hands off to:**` bullet linking only higher-layer routers. See [AGENTS.md](./AGENTS.md#distribution-model) for the layer map and the full rule set.

After editing, run `pnpm validate:skills`. It fails on broken relative links or `#anchors`, layer-direction violations, and links into the stubs, and prints upward cross-layer links in body text as a non-fatal warning table. `pnpm test:scripts` runs the validator's unit tests.

### Verifying Skills Load

#### Claude Code

After starting Claude Code or running `/reload-plugins`:

- Run `/help` — skills appear as `/xyo-skills:<name>` (e.g., `/xyo-skills:xl1-patterns`). `xy-development` and `xy-toolchain` do not appear: the renderer drops the redirect stubs, and their canonical copies come from the `ariestools-skills` plugin.
- Check the reload output for the skill count: `Reloaded: 1 plugins · 7 skills · ...`
- Invoke a skill directly: `/xyo-skills:xl1-patterns`

#### Codex

After installing the plugin and starting a new Codex thread:

- Open the plugin browser with `/plugins` — `xyo-skills` should appear as installed and enabled
- Invoke a skill directly: `/xyo-skills:xl1-patterns`

### Editing Marketplace Metadata

Marketplace-visible fields (name, description, keywords, brand color, category, author, default prompts, etc.) live in `scripts/marketplace-sync/metadata.json`. The file is intentionally **marketplace-agnostic** — no Claude- or Codex-specific strings. When a marketplace changes its required schema, edit the corresponding renderer (`build-claude.mjs` or `build-codex.mjs`) — never bake marketplace-specific copy into `metadata.json`.

After editing, re-render and diff to confirm the change shows up where you expect:

```shell
pnpm sync:claude --out .preview/claude-split
pnpm sync:codex  --out .preview/codex
jq . .preview/claude-split/.claude-plugin/marketplace.json
jq . .preview/codex/plugins/xyo-skills/.codex-plugin/plugin.json
```

### Claude plugin split

The Claude plugin directory refuses a plugin folder from an organization that is not Verified when it holds more than 500 KiB of non-image files, or ships scripts or other file types outside its allowlist. The skills hold far more text than that, and `xl1-scaffold` ships a JavaScript runtime, so the Claude render splits them across plugins under `plugins/<name>/` in the mirror. The split is defined in `scripts/marketplace-sync/claude-plugins.mjs`:

| Plugin | Skills | Submitted to the directory |
| --- | --- | --- |
| `xyo-skills` | none: depends on every plugin below | no |
| `xyo-xl1-knowledge` | `xyo-knowledge`, `xl1-knowledge` | yes |
| `xl1-data-patterns` | `xl1-data-patterns` | yes |
| `xl1-patterns` | `xl1-patterns` | yes |
| `xl1-dapp-workflow` | `xl1-build`, `xl1-dapp-kit`, `xl1-testing`, `xyo-sub-protocol` | yes |
| `xl1-scaffold` | `xl1-scaffold` (with its runtime) | no: needs a Verified organization |

- **Bundle.** `xyo-skills` keeps the original plugin name and ships no skills, only `dependencies` on every other plugin, so existing `xyo-skills@xyo-skills` installs keep the whole set.
- **Dependencies.** Each plugin's `dependencies` go in its entry in the mirror's `.claude-plugin/marketplace.json`, never in its `plugin.json`. The directory refuses a `plugin.json` that declares them from an organization that is not Verified, and it reads only the plugin folder. Claude Code resolves the marketplace entry's `dependencies` when installing from the mirror's marketplace, so installing a plugin there still installs the plugins it links to.
- **Links between plugins.** Installed plugins live in separate directories, so a relative link cannot cross into another plugin, and the directory refuses a skill that sends Claude to a URL for instructions. The renderer therefore replaces each link to a skill in another plugin, or in ariestools-skills, with a plain reference such as `xl1-knowledge/gateway.md#units`. Each affected `SKILL.md` gets a note saying what those references mean. It names no plugin, because the directory holds for a person's approval a plugin that has Claude or the user install another one; for the same reason, the README of a plugin submitted to the directory names no other plugin and installs only the plugin itself. Keep writing normal links in `skills/`: the other channels ship them unchanged. Use inline links, because the renderer rejects reference-style links to another plugin, and don't put skill URLs inside code blocks, where it cannot replace them.
- **Names.** Every plugin sets a `displayName` with XYO and XL1 in capitals, because Claude otherwise builds a title from the ID and shows "Xl1 Patterns". The bundle uses `displayName` from `metadata.json`. `name` is the install ID: keep it lowercase, and never change it after release.
- **New skills.** Add every new skill to exactly one plugin in `claude-plugins.mjs`; the renderer fails until you do.
- **Icon.** Set `squareIcon` in `metadata.json` to a square PNG in this repo (512–2048 px on each side, under 2 MB). Each plugin then ships it as `.claude-plugin/icon.png`, with `icon` set in its `plugin.json`. The directory takes a listing's icon only when the plugin is first saved or submitted, so set it before the first submission. The directory refuses the icon when the plugin's text names an image file or points to the icon, and it does not say which text it means. Keep image and font names out of skill text. If a plugin is still refused, set `icon: false` on it in `claude-plugins.mjs`, as `xl1-patterns` and `xl1-data-patterns` do.
- **Limits.** `check-claude-directory.mjs` fails CI when a plugin marked `directory: true` would be refused. Check a change locally:

```shell
pnpm sync:claude --out .preview/claude-split
node scripts/marketplace-sync/check-claude-directory.mjs .preview/claude-split
```

Submit each `directory: true` folder (`plugins/<name>` in the mirror) to the directory on its own.

### Retiring the original directory listing

The original listing follows the root of the mirror's `main`, which the split turned into a marketplace, so it cannot take new versions. A listing's repository and folder are fixed, but its tracked branch is not. `--sunset` renders one last version for it: the `xyo-skills` plugin with no skills except a notice that names the plugins replacing it.

Publish it only after every `directory: true` plugin is live, because it removes the old skills from the people who update. It goes on the mirror's `directory-sunset` branch, which release automation never touches:

```shell
git clone https://github.com/XYOracleNetwork/xyo-claude-plugin .preview/sunset
git -C .preview/sunset switch --orphan directory-sunset
pnpm sync:claude --sunset --out .preview/sunset
node scripts/marketplace-sync/check-claude-directory.mjs --folder .preview/sunset
```

Commit and push that branch, then set the listing's **Tracked branch or tag** to `directory-sunset` in the directory's developer portal.

### Validating Manifest Generation

`validate-plugins.yml` runs the renderers in CI and validates the output. Run the same checks locally:

```shell
pnpm sync:claude --out .preview/claude-split && jq empty .preview/claude-split/.claude-plugin/marketplace.json .preview/claude-split/plugins/*/.claude-plugin/plugin.json
node scripts/marketplace-sync/check-claude-directory.mjs .preview/claude-split
for skills in .preview/claude-split/plugins/*/skills; do node scripts/validate-skills.mjs --rendered "$skills" > /dev/null; done
pnpm sync:codex  --out .preview/codex  && jq empty .preview/codex/.agents/plugins/marketplace.json .preview/codex/plugins/xyo-skills/.codex-plugin/plugin.json
```

## Releases

Versioning is automated by [release-please](https://github.com/googleapis/release-please) on top of Gitflow:

1. Use [conventional commit](https://www.conventionalcommits.org/) prefixes (`feat:`, `fix:`, `feat!:` for breaking, etc.) — release-please reads them to generate the `CHANGELOG.md`. Versioning is configured `always-bump-patch`, so any merge to `main` produces a release; the prefix only affects changelog content.
2. PR `develop` → `main` with a `feat:` or `fix:` title (enforced by `lint-pr-title.yml`) and merge when ready to release.
3. Release-please opens a Release PR against `main` with version bumps (in `version.txt`, `metadata.json`, and each `SKILL.md` frontmatter) and a regenerated `CHANGELOG.md`. Review and merge it — the git tag and GitHub Release are created automatically.
4. The `sync-marketplaces` job in `release-please.yml` then runs the renderers and pushes the new version into `xyo-claude-plugin` and `xyo-codex-plugin` (matrix, `fail-fast: false`). Each mirror gets one commit per release plus a matching tag.
5. A `main → develop` sync PR is opened, waits for required checks, and is **automatically merged** with the merge-commit method, keeping `develop` aligned for the next cycle. No human action required. The sync job fails after a bounded wait if checks or conflicts prevent merging; resolve the reported failure and rerun it.

Release versions are owned end-to-end by release-please plus the renderers — don't edit them by hand. The marketplace-mirror repos are write-only; never commit directly to them.

### Automation credentials

Configure the following repository secrets on **XYOracleNetwork/xyo-skills**. Keep the source-release and mirror-publishing credentials separate. A fine-grained PAT is restricted to its resource owner: an `ariestools` token cannot write to `XYOracleNetwork`.

| Repository secret | Resource owner | Selected repositories | Repository permissions |
| --- | --- | --- | --- |
| `RELEASE_PLEASE_TOKEN` | `XYOracleNetwork` | `xyo-skills` only | Contents: read and write; Pull requests: read and write; Workflows: read and write |
| `MARKETPLACE_SYNC_TOKEN` | `XYOracleNetwork` | `xyo-claude-plugin` and `xyo-codex-plugin` only | Contents: read and write |

Metadata read access is implicit. Neither credential needs organization permissions. Set an expiration and rotate the repository secrets before it is reached. Complete any organization approval required for the selected repositories. Do not copy a broadly scoped local `gh` login into CI.

The source credential creates release branches, version commits, pull requests, tags, and GitHub releases; it also opens and merges the post-release sync PR. Workflows write permits references and releases targeting commits that update `.github/workflows/`, including release-automation fixes. The mirror credential only pushes rendered files and tags; it does not need Pull requests or Workflows write.

The `permissions:` blocks in the workflows govern `GITHUB_TOKEN`, not either stored PAT. Keep an independently scoped PAT (or equivalent GitHub App installation token) for release and sync operations so generated pull requests run their required checks and the published release triggers the sync workflow automatically.

For `403 Resource not accessible by personal access token`, check the actual token's resource owner, selected repositories, repository permissions, and organization approval, then confirm the workflow references the intended repository secret. A non-expired token with available quota can still lack write access. A Git tree creation failure requires Contents write; precreating the release branch does not repair that permission.

After replacing a credential, use **Actions → Release Please → Run workflow**, selecting `main`, to retry the normal action. Release Please reconciles existing release PRs and releases; do not create version commits or release tags manually. Once a release PR has merged, confirm that the action published its GitHub release, both marketplace jobs passed, and the release-triggered sync PR merged with a merge commit. Check the separate sync workflow if the release succeeded but `develop` remains behind.
