#!/usr/bin/env node
// Renders the Claude marketplace tree.
//
// Default (split): one plugin folder per entry in claude-plugins.mjs under
// plugins/<name>/, each with its own .claude-plugin/plugin.json, README.md,
// LICENSE and skills/, and a root .claude-plugin/marketplace.json listing
// them all. Links to skills in another plugin become plain references such as
// `xl1-knowledge/gateway.md`, never URLs. This is what the mirror repo ships.
//
// --combined: the earlier single-plugin tree (every skill under one root
// plugin, relative links intact). For local development and the eval runner,
// which need one plugin holding the whole stack.
//
// --sunset: the last version of the original directory listing, a notice that
// names the plugins replacing it. See sunset.mjs.
import fs from 'node:fs/promises';
import path from 'node:path';

import { addReferenceNote, assignSkills, CLAUDE_PLUGINS, mergeReferences, replaceSkillLinks } from './claude-plugins.mjs';
import { copyStaticTree, listRedirectStubs, resetManaged, runRenderer, writeJson } from './lib.mjs';
import { sunsetFiles } from './sunset.mjs';

const MARKETPLACE_REPO = 'XYOracleNetwork/xyo-claude-plugin';
const CODEX_MARKETPLACE_REPO = 'XYOracleNetwork/xyo-codex-plugin';
// Everything either layout writes, so switching layouts leaves nothing stale.
const MANAGED_PATHS = ['.claude-plugin', 'plugins', 'skills', 'assets', 'LICENSE', 'README.md'];
const ICON_PATH = '.claude-plugin/icon.png';

// Plugin dependencies go in the marketplace entry, never in plugin.json: the
// plugin directory refuses a plugin.json that declares `dependencies` from an
// organization that is not Verified, and it reads only the plugin folder.
// Claude Code resolves the entry's `dependencies` when installing from this
// marketplace, so `/plugin install <name>@xyo-skills` still pulls them in.
function marketplaceEntry(metadata, { name, displayName, description, keywords, source, dependencies = [] }) {
  return {
    name,
    displayName,
    description,
    version: metadata.version,
    author: { name: metadata.author.name },
    source,
    category: metadata.category.slug,
    tags: keywords,
    keywords,
    ...(dependencies.length > 0 ? { dependencies } : {}),
  };
}

function marketplaceManifest(metadata, plugins) {
  return {
    name: metadata.name,
    owner: metadata.owner,
    metadata: {
      description: metadata.description,
      version: metadata.version,
    },
    plugins,
  };
}

function pluginManifest(metadata, { name, displayName, description, keywords, icon = false }) {
  return {
    name,
    displayName,
    version: metadata.version,
    description,
    author: metadata.author,
    homepage: metadata.homepage,
    repository: metadata.repository,
    license: metadata.license,
    keywords,
    ...(icon ? { icon: `./${ICON_PATH}` } : {}),
  };
}

async function renderCombined({ source, out, metadata }) {
  await resetManaged(out, MANAGED_PATHS);
  const skipped = await copyStaticTree(source, out, [
    { from: 'skills', to: 'skills', excludeRedirectStubs: true },
    { from: 'assets', to: 'assets' },
    { from: 'LICENSE', to: 'LICENSE' },
  ]);
  const files = {
    '.claude-plugin/marketplace.json': marketplaceManifest(metadata, [
      marketplaceEntry(metadata, { name: metadata.name, displayName: metadata.displayName, description: metadata.description, keywords: metadata.keywords, source: './' }),
    ]),
    '.claude-plugin/plugin.json': pluginManifest(metadata, {
      name: metadata.name,
      displayName: metadata.displayName,
      description: metadata.description,
      keywords: metadata.keywords,
    }),
  };
  for (const [relPath, obj] of Object.entries(files)) await writeJson(path.join(out, relPath), obj);
  return { manifests: Object.keys(files), skipped };
}

async function listSkills(skillsDir) {
  const names = [];
  for (const entry of await fs.readdir(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    try {
      await fs.access(path.join(skillsDir, entry.name, 'SKILL.md'));
      names.push(entry.name);
    } catch {
      // not a skill
    }
  }
  return names.sort();
}

// Markdown under a skill, skipping its generated scripts/ tree (as the skill
// validator does): the scaffold runtime's templates are not skill docs.
async function listSkillMarkdown(skillDir) {
  const files = [];
  async function walk(dir, isRoot) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!(isRoot && entry.name === 'scripts')) await walk(full, false);
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        files.push(full);
      }
    }
  }
  await walk(skillDir, true);
  return files.sort();
}

const DIRECTORY_DISCLOSURE = 'This plugin holds skills only: Markdown instructions with code examples, which Claude reads when a task needs them. It has no scripts, hooks, slash commands, agents or MCP servers of its own.';

function pluginReadme(metadata, plugin, describe) {
  const lines = [`# ${plugin.displayName}`, '', plugin.description, ''];
  if (plugin.bundle) {
    lines.push(
      'This plugin ships no skills of its own. Installing it from this marketplace installs every plugin in the XYO skill set:',
      '',
      ...plugin.dependencies.map((dep) => `- \`${dep}\` — ${describe(dep)}`),
      '',
    );
  } else {
    lines.push('## Skills', '', ...plugin.skills.map((skill) => `- \`${skill}\``), '');
    if (plugin.directory) {
      // The directory asks a README to say everything the plugin runs, sends
      // or fetches. It also holds for a person's approval a plugin that has
      // Claude or the user install another plugin, so a submitted plugin's
      // README installs only itself, in the one-line form that
      // `claude plugin validate --profile directory` advises.
      lines.push('## What it does', '', DIRECTORY_DISCLOSURE, '');
      if (plugin.disclosure) lines.push(plugin.disclosure, '');
      lines.push('## Install', '', 'In Claude Code 2.1.275 or later:', '', '```text', `/plugin install ${plugin.name} --marketplace ${MARKETPLACE_REPO}`, '```', '');
    } else if (plugin.dependencies.length > 0) {
      lines.push(
        `Its skills refer to skills in ${plugin.dependencies.map((dep) => `\`${dep}\``).join(' and ')}, so installing this plugin from this marketplace installs ${plugin.dependencies.length === 1 ? 'that plugin' : 'those plugins'} too. Installed on its own it still works, and its skills say which plugin ships a skill that is missing.`,
        '',
      );
    }
  }
  if (!plugin.directory) {
    lines.push(
      '## Install',
      '',
      'In Claude Code:',
      '',
      '```text',
      `/plugin marketplace add ${MARKETPLACE_REPO}`,
      `/plugin install ${plugin.name}@${metadata.name}`,
      '```',
      '',
      'The XYO skills build on the companion `ariestools-skills` plugin (`xy-development`, `xy-toolchain`) from `ariestools/ariestools-claude-plugin`.',
      '',
    );
  }
  lines.push(
    '## Source',
    '',
    `Rendered from ${metadata.repository} on every release; changes made here are overwritten. Report issues and propose changes there.`,
    '',
    `Licensed under ${metadata.license}; see [LICENSE](LICENSE).`,
    '',
  );
  return lines.join('\n');
}

// The mirror's root README. It carries over the sections of the README the
// mirror had before the split, when that file was maintained by hand.
function rootReadme(metadata, plugins) {
  const sourceSlug = metadata.repository.replace(/^https:\/\/github\.com\//, '');
  return [
    `# ${MARKETPLACE_REPO.split('/')[1]}`,
    '',
    `Claude Code marketplace mirror for [\`${sourceSlug}\`](${metadata.repository}) — XL1 / XYO development skills for AI coding assistants.`,
    '',
    `This repository is **auto-generated** from the source repo on each release. Do not open PRs against this repo; file issues and contribute at [${metadata.name}](${metadata.repository}) instead.`,
    '',
    '## Plugins',
    '',
    `\`${metadata.name}\` installs the whole set. Each plugin below can also be installed on its own; installing one also installs the plugins its skills refer to.`,
    '',
    '| Plugin | Skills | Covers |',
    '|---|---|---|',
    ...plugins.map((plugin) => `| [${plugin.displayName}](plugins/${plugin.name}) (\`${plugin.name}\`) | ${plugin.skills.map((skill) => `\`${skill}\``).join(', ')} | ${plugin.description} |`),
    '',
    '## Install',
    '',
    '### Claude Code CLI',
    '',
    '```shell',
    `/plugin marketplace add ${MARKETPLACE_REPO}`,
    `/plugin install ${metadata.name}`,
    '```',
    '',
    '### Claude Desktop app',
    '',
    `Open **Customize → Personal plugins → + → Create plugin → Add marketplace**, paste \`https://github.com/${MARKETPLACE_REPO}\`, and install **${metadata.name}** from the directory.`,
    '',
    '### Team setup (`.claude/settings.json`)',
    '',
    '```json',
    JSON.stringify({ extraKnownMarketplaces: { [metadata.name]: { source: { source: 'github', repo: MARKETPLACE_REPO } } } }, null, 2),
    '```',
    '',
    '## Other distributions',
    '',
    '| Tool | Repo |',
    '|---|---|',
    `| Codex | [\`${CODEX_MARKETPLACE_REPO}\`](https://github.com/${CODEX_MARKETPLACE_REPO}) |`,
    `| Skills.sh | [\`${sourceSlug}\`](${metadata.repository}) |`,
    '',
    '## License',
    '',
    `[${metadata.license}](./LICENSE) — same as the source repo.`,
    '',
  ].join('\n');
}

async function renderSplit({ source, out, metadata }) {
  await resetManaged(out, MANAGED_PATHS);
  const skillsDir = path.join(source, 'skills');
  const stubs = await listRedirectStubs(skillsDir);
  const skills = (await listSkills(skillsDir)).filter((name) => !stubs.includes(name));
  const pluginOf = assignSkills(CLAUDE_PLUGINS, skills);
  const sourceSlug = metadata.repository.replace(/^https:\/\/github\.com\//, '');
  const icon = metadata.squareIcon ? path.join(source, metadata.squareIcon) : null;

  const plugins = CLAUDE_PLUGINS.map((plugin) => (plugin.bundle
    ? { ...plugin, displayName: metadata.displayName, description: metadata.description, keywords: metadata.keywords }
    : plugin));
  const describe = (name) => plugins.find((plugin) => plugin.name === name).description;

  await copyStaticTree(source, out, [{ from: 'LICENSE', to: 'LICENSE' }]);
  const manifests = ['.claude-plugin/marketplace.json'];
  for (const plugin of plugins) {
    const dir = path.join('plugins', plugin.name);
    await copyStaticTree(source, out, [
      { from: 'LICENSE', to: path.join(dir, 'LICENSE') },
      ...plugin.skills.map((skill) => ({ from: path.join('skills', skill), to: path.join(dir, 'skills', skill) })),
    ]);
    const shipsIcon = Boolean(icon) && plugin.icon !== false;
    if (shipsIcon) await copyStaticTree(source, out, [{ from: metadata.squareIcon, to: path.join(dir, ICON_PATH) }]);

    for (const skill of plugin.skills) {
      const references = [];
      const skillOut = path.join(out, dir, 'skills', skill);
      for (const file of await listSkillMarkdown(skillOut)) {
        const fileRel = path.relative(path.join(out, dir, 'skills'), file).split(path.sep).join('/');
        const original = await fs.readFile(file, 'utf8');
        const replaced = replaceSkillLinks({ content: original, fileRel, pluginOf, sourceSlug });
        references.push(replaced.references);
        if (replaced.content !== original) await fs.writeFile(file, replaced.content);
      }
      const router = path.join(skillOut, 'SKILL.md');
      const routerContent = await fs.readFile(router, 'utf8');
      await fs.writeFile(router, addReferenceNote({ content: routerContent, references: mergeReferences(references) }));
    }

    await writeJson(path.join(out, dir, '.claude-plugin/plugin.json'), pluginManifest(metadata, { ...plugin, icon: shipsIcon }));
    await fs.writeFile(path.join(out, dir, 'README.md'), pluginReadme(metadata, plugin, describe));
    manifests.push(`${dir}/.claude-plugin/plugin.json`);
  }

  await writeJson(path.join(out, '.claude-plugin/marketplace.json'), marketplaceManifest(metadata, plugins.map((plugin) => (
    marketplaceEntry(metadata, { ...plugin, source: `./plugins/${plugin.name}` })
  ))));
  await fs.writeFile(path.join(out, 'README.md'), rootReadme(metadata, plugins.filter((plugin) => !plugin.bundle)));
  return { manifests, skipped: stubs.map((name) => `skills/${name}`) };
}

async function renderSunset({ source, out, metadata }) {
  await resetManaged(out, MANAGED_PATHS);
  await copyStaticTree(source, out, [{ from: 'LICENSE', to: 'LICENSE' }]);
  for (const [relPath, content] of Object.entries(sunsetFiles({ metadata, plugins: CLAUDE_PLUGINS, marketplaceRepo: MARKETPLACE_REPO }))) {
    await fs.mkdir(path.dirname(path.join(out, relPath)), { recursive: true });
    await fs.writeFile(path.join(out, relPath), content);
  }
  return { manifests: ['.claude-plugin/plugin.json'], skipped: [] };
}

await runRenderer({
  name: 'Claude',
  flags: [
    { flag: '--combined', help: 'Render one plugin holding every skill (local development, evals).' },
    { flag: '--sunset', help: 'Render the last version of the original directory listing.' },
  ],
  render: (ctx) => {
    const { combined, sunset } = ctx.args.flags;
    if (combined && sunset) throw new Error('--combined and --sunset cannot be used together');
    if (sunset) return renderSunset(ctx);
    return combined ? renderCombined(ctx) : renderSplit(ctx);
  },
});
