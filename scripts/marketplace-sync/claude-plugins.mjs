// How the Claude render splits the skills into plugins, plus the pure helpers
// that render needs. Claude-only: the Codex render and Skills.sh still ship
// one tree.
//
// WHY SPLIT: the Claude plugin directory refuses a submitted plugin folder
// from an organization that is not Verified when its non-image files hold
// more than 500 KiB together, or when it ships scripts or other file types
// outside its allowlist. The skills hold about 900 KiB of Markdown and
// xl1-scaffold ships a JavaScript runtime, so one plugin cannot pass. Each
// plugin below with `directory: true` must pass on its own;
// check-claude-directory.mjs enforces that in CI.
//
// Every non-stub skill must be in exactly one plugin; the renderer fails
// otherwise, so a new skill cannot be left out of the Claude marketplace.

import path from 'node:path'

import { locateLinks, maskCode, parseLinkTarget } from '../markdown-links.mjs'

/**
 * `bundle: true` marks the plugin that keeps the original `xyo-skills` name:
 * it ships no skills and depends on every other plugin, so existing
 * `xyo-skills@xyo-skills` installs keep getting the whole set.
 * `dependencies` lists sibling plugins whose skills this one links to.
 */
export const CLAUDE_PLUGINS = [
  {
    name: 'xyo-skills',
    bundle: true,
    directory: false,
    skills: [],
    dependencies: ['xyo-xl1-knowledge', 'xl1-patterns', 'xl1-dapp-workflow', 'xl1-scaffold'],
  },
  {
    name: 'xyo-xl1-knowledge',
    directory: true,
    skills: ['xyo-knowledge', 'xl1-knowledge'],
    dependencies: [],
    description: 'XYO protocol and XL1 blockchain knowledge: payloads, bound witnesses, schemas, modules, accounts and protocol test vectors, plus the XL1 chain, gateway (generic, browser and Node), FinalizedBlockStream, datalakes, published indexes, identity and the browser wallet.',
    keywords: ['xyo', 'xl1', 'blockchain', 'payloads', 'bound-witness', 'gateway', 'datalakes'],
  },
  {
    name: 'xl1-patterns',
    directory: true,
    skills: ['xl1-patterns'],
    dependencies: ['xyo-xl1-knowledge'],
    description: 'Prescriptive design patterns for XL1 dApps: multi-party architecture principles, wallet connection, chain data indexing, commit-reveal, in-page datalakes, prediction markets, atomic exchange, inscriptions, fungible tokens, Statement Graph and Event Kit wakes.',
    keywords: ['xl1', 'dapp', 'design-patterns', 'commit-reveal', 'indexing', 'statement-graph'],
  },
  {
    name: 'xl1-dapp-workflow',
    directory: true,
    skills: ['xl1-build', 'xl1-dapp-kit', 'xl1-testing', 'xyo-sub-protocol'],
    dependencies: ['xyo-xl1-knowledge', 'xl1-patterns'],
    description: 'The XL1 dApp workflow: a planning wizard that turns a vague request into a spec, headless dApp contracts with @xyo-network/dapp-kit, testing against local chains and the Sequence testnet with a dApp Definition of Done, and the structure of XYO sub-protocol repositories.',
    keywords: ['xl1', 'dapp', 'dapp-kit', 'testing', 'planning', 'sub-protocol'],
  },
  {
    name: 'xl1-scaffold',
    // Ships the scaffold's JavaScript runtime, which the directory accepts
    // only from Verified organizations. Installable from this marketplace.
    directory: false,
    skills: ['xl1-scaffold'],
    dependencies: ['xl1-dapp-workflow'],
    description: 'Scaffolds a new XL1 app: a React dApp, an xl1-service backend, a plain Node service or CLI, or a full-stack pnpm monorepo, with dependencies, TypeScript, ESLint and a smoke test wired up. Ships the scaffold runtime (Node.js).',
    keywords: ['xl1', 'scaffold', 'react', 'node', 'monorepo'],
  },
]

/** Map of skill name to plugin name. Throws unless every skill is in exactly one plugin. */
export function assignSkills(plugins, skillNames) {
  const pluginOf = new Map()
  for (const plugin of plugins) {
    for (const skill of plugin.skills) {
      if (pluginOf.has(skill)) throw new Error(`skill ${skill} is in both ${pluginOf.get(skill)} and ${plugin.name}`)
      pluginOf.set(skill, plugin.name)
    }
  }
  const missing = skillNames.filter((name) => !pluginOf.has(name))
  if (missing.length > 0) throw new Error(`skills not assigned to any Claude plugin (edit claude-plugins.mjs): ${missing.join(', ')}`)
  const unknown = [...pluginOf.keys()].filter((name) => !skillNames.includes(name))
  if (unknown.length > 0) throw new Error(`Claude plugins name skills that do not exist: ${unknown.join(', ')}`)
  const names = new Set(plugins.map((plugin) => plugin.name))
  for (const plugin of plugins) {
    for (const dep of plugin.dependencies) {
      if (!names.has(dep)) throw new Error(`plugin ${plugin.name} depends on unknown plugin ${dep}`)
    }
  }
  return pluginOf
}

/**
 * Rewrites relative links that leave this file's plugin. Installed plugins
 * live in separate directories, so such a link cannot resolve; it is pointed
 * at the same file in the public source repo instead (`sourceUrl` ends in
 * `/skills`). `fileRel` is the file's POSIX path under the skills root, such
 * as `xl1-patterns/commit-reveal.md`. Links inside code are left alone.
 * Returns the new content and the plugins that the rewritten links point into.
 */
export function rewriteCrossPluginLinks({ content, fileRel, pluginOf, sourceUrl }) {
  const fromPlugin = pluginOf.get(fileRel.split('/')[0])
  const targets = new Set()
  let out = ''
  let cursor = 0
  for (const link of locateLinks(maskCode(content))) {
    const parsed = parseLinkTarget(link.target)
    if (parsed.kind !== 'relative' || parsed.path === '') continue
    const targetRel = path.posix.normalize(path.posix.join(path.posix.dirname(fileRel), parsed.path))
    if (targetRel.startsWith('..')) continue
    const toPlugin = pluginOf.get(targetRel.split('/')[0])
    if (!toPlugin || toPlugin === fromPlugin) continue
    const hashIdx = link.target.indexOf('#')
    const fragment = hashIdx === -1 ? '' : link.target.slice(hashIdx)
    out += content.slice(cursor, link.start) + `${sourceUrl}/${encodeURI(targetRel)}${fragment}`
    cursor = link.end
    targets.add(toPlugin)
  }
  return { content: out + content.slice(cursor), targets: [...targets].sort() }
}

/**
 * Inserts a note under a router's `# ` title saying where its rewritten
 * links lead, so an agent reads an installed sibling skill rather than
 * fetching the URL. `repoUrl` is the public source repo; `siblings` are the
 * plugins the links point into (dependencies, or higher layers it hands off to).
 */
export function addSiblingNote({ content, repoUrl, siblings }) {
  if (siblings.length === 0) return content
  const host = repoUrl.replace(/^https?:\/\//, '')
  const list = siblings.map((name) => `\`${name}\``).join(', ')
  const note = [
    `> **Part of the XYO plugin set.** Links to \`${host}/blob/…/skills/<skill>/…\` point at skills shipped in other plugins of this set (${list}).`,
    '> When that skill is installed, read its local copy of the file; fetch the URL only when it is not.',
  ].join('\n')
  const lines = content.split('\n')
  const title = lines.findIndex((line) => line.startsWith('# '))
  if (title === -1) throw new Error('router has no `# ` title to put the sibling-plugin note under')
  lines.splice(title + 1, 0, '', note)
  return lines.join('\n')
}
