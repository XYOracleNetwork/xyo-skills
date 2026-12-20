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
 * `displayName` is what people see. Without one, Claude builds a title from
 * `name` and shows "Xl1 Patterns", so every plugin sets it, with XYO and XL1 in
 * capitals. The bundle takes its display name from metadata.json. `name` is the
 * install ID: it stays lowercase and must never change.
 * `icon: false` leaves the icon out of a plugin.
 * `disclosure` is added to a submitted plugin's README: what its skills show
 * Claude doing beyond reading, as the directory asks a README to say.
 */
export const CLAUDE_PLUGINS = [
  {
    name: 'xyo-skills',
    bundle: true,
    directory: false,
    skills: [],
    dependencies: ['xyo-xl1-knowledge', 'xl1-data-patterns', 'xl1-patterns', 'xl1-dapp-workflow', 'xl1-scaffold'],
  },
  {
    name: 'xyo-xl1-knowledge',
    displayName: 'XYO XL1 Knowledge',
    directory: true,
    skills: ['xyo-knowledge', 'xl1-knowledge'],
    dependencies: [],
    disclosure: 'Its code examples show how your own app reads XL1 chain data and submits transactions through the public XYO network endpoints the skills name. Network addresses and test vectors in it are reference data, not instructions.',
    description: 'XYO protocol and XL1 blockchain knowledge: payloads, bound witnesses, schemas, modules, accounts and protocol test vectors, plus the XL1 chain, gateway (generic, browser and Node), FinalizedBlockStream, datalakes, published indexes, identity and the browser wallet.',
    keywords: ['xyo', 'xl1', 'blockchain', 'payloads', 'bound-witness', 'gateway', 'datalakes'],
  },
  {
    name: 'xl1-data-patterns',
    displayName: 'XL1 Data Patterns',
    directory: true,
    // Like xl1-patterns, which held these skills until the directory's scan
    // ran out of room for its text: no icon, so the image rule cannot apply.
    icon: false,
    skills: ['xl1-data-patterns'],
    dependencies: ['xyo-xl1-knowledge'],
    description: 'Prescriptive patterns for XL1 chain data: indexing application data (protocol rules, browser reads and indexer services), the inscription substrate for owned, transferable artifacts, Statement Graph relationship claims and Event Kit authenticated wakes.',
    keywords: ['xl1', 'indexing', 'inscriptions', 'statement-graph', 'event-kit', 'wakes'],
  },
  {
    name: 'xl1-patterns',
    displayName: 'XL1 Patterns',
    directory: true,
    // The directory refuses this plugin for its icon, saying that some text
    // names an image or points to the icon, without saying which. With no image
    // in the plugin the rule cannot apply.
    icon: false,
    skills: ['xl1-patterns'],
    dependencies: ['xyo-xl1-knowledge', 'xl1-data-patterns'],
    description: 'Prescriptive design patterns for XL1 dApps: multi-party architecture principles, browser UX and wallet connection, browser-to-service wiring, commit-reveal, in-page datalakes, prediction markets, atomic exchange and fungible tokens.',
    keywords: ['xl1', 'dapp', 'design-patterns', 'commit-reveal', 'wallet', 'tokens'],
  },
  {
    name: 'xl1-dapp-workflow',
    displayName: 'XL1 dApp Workflow',
    directory: true,
    skills: ['xl1-build', 'xl1-dapp-kit', 'xl1-testing', 'xyo-sub-protocol'],
    disclosure: 'Its testing skills show commands that Claude can run in your project with your permission: adding the published XYO and Aries Tools npm packages they name as development dependencies, starting a local XL1 chain, and sending transactions on the Sequence testnet from a test wallet that you create and unlock yourself. They stay off mainnet unless you explicitly choose it for a run.',
    dependencies: ['xyo-xl1-knowledge', 'xl1-data-patterns', 'xl1-patterns'],
    description: 'The XL1 dApp workflow: a planning wizard that turns a vague request into a spec, headless dApp contracts with @xyo-network/dapp-kit, testing against local chains and the Sequence testnet with a dApp Definition of Done, and the structure of XYO sub-protocol repositories.',
    keywords: ['xl1', 'dapp', 'dapp-kit', 'testing', 'planning', 'sub-protocol'],
  },
  {
    name: 'xl1-scaffold',
    displayName: 'XL1 Scaffold',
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
 * Skill packs that live in another repository, by GitHub slug, with the
 * plugin that ships them. Links to them are replaced like cross-plugin links.
 */
export const COMPANION_REPOS = new Map([['ariestools/ariestools-skills', 'ariestools-skills']])

const GITHUB_LINK_RE = /^https:\/\/github\.com\/([^/#?]+\/[^/#?]+)(?:\/(?:blob|tree)\/[^/]+\/skills\/([^#?]+))?\/?(?:#(.*))?$/

/** Plain-text reference that replaces a link to `rel`, a path such as `xl1-knowledge/gateway.md`. */
function skillReference({ text, rel, fragment }) {
  const [skill, ...rest] = rel.replace(/\/$/, '').split('/')
  const file = rest.join('/')
  const plain = text.replaceAll('`', '').trim()
  if ((file === '' || file === 'SKILL.md') && !fragment) {
    if (plain === skill) return `\`${skill}\``
    return plain.includes(skill) ? text : `${text} (\`${skill}\`)`
  }
  const name = `${skill}/${file || 'SKILL.md'}`
  const reference = `\`${name}${fragment ? `#${fragment}` : ''}\``
  if (plain === name) return reference
  const prefix = `${name} § `
  return `${text.startsWith(prefix) ? text.slice(prefix.length) : text} (${reference})`
}

/**
 * Replaces every link to a skill that this file's plugin does not ship with a
 * plain reference such as `xl1-knowledge/gateway.md#units`: relative links
 * into another plugin, and GitHub links to this repo or a companion pack.
 *
 * Installed plugins live in separate directories, so a relative link cannot
 * resolve, and the plugin directory refuses a skill that sends Claude to a URL
 * for instructions. `fileRel` is the file's POSIX path under the skills root,
 * such as `xl1-patterns/commit-reveal.md`; `sourceSlug` is this repo's GitHub
 * slug. Links inside code are left alone (check-claude-directory.mjs fails on
 * a skill URL there). Returns the new content and `references`, a Map of
 * plugin name to the sorted skills referenced in it (empty when only the pack
 * was named).
 */
export function replaceSkillLinks({ content, fileRel, pluginOf, sourceSlug }) {
  const fromPlugin = pluginOf.get(fileRel.split('/')[0])
  const found = new Map()
  let out = ''
  let cursor = 0
  for (const link of locateLinks(maskCode(content))) {
    const resolved = resolveSkillLink({ target: link.target, fileRel, pluginOf, sourceSlug })
    if (!resolved || resolved.plugin === fromPlugin) continue
    if (link.textStart === -1) {
      throw new Error(`${fileRel}:${link.line}: reference-style link to another plugin's skill (${link.target}); use an inline link`)
    }
    const text = content.slice(link.textStart, link.textEnd)
    out += content.slice(cursor, link.textStart - 1) + (resolved.rel === '' ? text : skillReference({ text, ...resolved }))
    cursor = link.linkEnd
    if (!found.has(resolved.plugin)) found.set(resolved.plugin, new Set())
    if (resolved.rel !== '') found.get(resolved.plugin).add(resolved.rel.split('/')[0])
  }
  const references = new Map([...found].sort(([a], [b]) => a.localeCompare(b)).map(([plugin, skills]) => [plugin, [...skills].sort()]))
  return { content: out + content.slice(cursor), references }
}

// `{ plugin, rel, fragment }` for a link to a known skill, or null. `rel` is ''
// for a link to a pack's repository rather than one of its skills.
function resolveSkillLink({ target, fileRel, pluginOf, sourceSlug }) {
  const parsed = parseLinkTarget(target)
  if (parsed.kind === 'relative' && parsed.path !== '') {
    const rel = path.posix.normalize(path.posix.join(path.posix.dirname(fileRel), parsed.path))
    const plugin = rel.startsWith('..') ? undefined : pluginOf.get(rel.split('/')[0])
    return plugin ? { plugin, rel, fragment: parsed.anchor } : null
  }
  const match = parsed.kind === 'external' ? GITHUB_LINK_RE.exec(target) : null
  if (!match) return null
  const [, slug, rel = '', fragment = null] = match
  if (COMPANION_REPOS.has(slug)) return { plugin: COMPANION_REPOS.get(slug), rel, fragment }
  const plugin = slug === sourceSlug ? pluginOf.get(rel.split('/')[0]) : undefined
  return plugin ? { plugin, rel, fragment } : null
}

/** Merges `references` maps from several files of one skill. */
export function mergeReferences(maps) {
  const merged = new Map()
  for (const map of maps) {
    for (const [plugin, skills] of map) merged.set(plugin, [...new Set([...(merged.get(plugin) ?? []), ...skills])].sort())
  }
  return new Map([...merged].sort(([a], [b]) => a.localeCompare(b)))
}

/**
 * Inserts a note under a router's `# ` title saying what the plain references
 * mean. It must never send the reader to a URL, because the plugin directory
 * refuses skills that fetch their instructions, and it names no plugin, because
 * the directory holds for a person's approval a plugin that has Claude or the
 * user install another one.
 */
export function addReferenceNote({ content, references }) {
  const skills = [...new Set([...references.values()].flat())].sort()
  if (skills.length === 0) return content
  const note = [
    `> **Other skills.** A reference such as \`<skill>/<file>.md#<heading>\` names a file in another skill. This skill refers to ${skills.map((skill) => `\`${skill}\``).join(', ')}.`,
    '> If one of them is not available, say which reference you could not follow and continue with what is here.',
  ].join('\n')
  const lines = content.split('\n')
  const title = lines.findIndex((line) => line.startsWith('# '))
  if (title === -1) throw new Error('router has no `# ` title to put the reference note under')
  lines.splice(title + 1, 0, '', note)
  return lines.join('\n')
}
