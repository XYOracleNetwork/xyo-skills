// The last version of the original single-plugin listing in the Claude plugin
// directory, rendered by `build-claude.mjs --sunset`.
//
// That listing follows the root of the mirror repo, where the split render
// puts a marketplace instead of a plugin, so it cannot take new versions. The
// directory has no "replaced by" setting, and a listing's name and description
// come from its published version, so telling its users to switch takes one
// more version. This one ships a notice and no other skills. It belongs on a
// branch of its own that only that listing tracks (see DEVELOPMENT.md).
//
// It holds Markdown and JSON only. An update to a live listing must keep every
// image as it was or drop them all, so this drops them all, icon included. It
// also sets no `displayName`: the published version has none, and the directory
// refuses a version that changes a published plugin's name.

export const SUNSET_SKILL = 'xyo-skills-moved'

const REPLACES = 'XYO Skills'
// The title people see on the listing.
const LISTED_AS = 'XYO & XYO Layer 1 (XL1) Integration'

function listNames(names) {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

/**
 * Files of the sunset plugin as `{ path: content }`, except LICENSE. `plugins`
 * is CLAUDE_PLUGINS: the ones with `directory: true` are the replacements, and
 * the rest (the bundle aside) are named as available outside the directory.
 */
export function sunsetFiles({ metadata, plugins, marketplaceRepo }) {
  const replacements = plugins.filter((plugin) => plugin.directory)
  const others = plugins.filter((plugin) => !plugin.directory && !plugin.bundle)
  const names = listNames(replacements.map((plugin) => plugin.displayName))
  const table = [
    '| Plugin | ID | Covers |',
    '|---|---|---|',
    ...replacements.map((plugin) => `| ${plugin.displayName} | \`${plugin.name}\` | ${plugin.description} |`),
  ]
  const elsewhere = others.map((plugin) => (
    `${plugin.displayName} (\`${plugin.name}\`) is not in the directory. It is in the \`${metadata.name}\` marketplace, in the \`${marketplaceRepo}\` repository on GitHub.`
  ))

  const manifest = {
    name: metadata.name,
    version: metadata.version,
    description: `Replaced by ${names}. This version holds no XYO or XL1 skills, only a notice that names the plugin to add instead.`,
    author: metadata.author,
    homepage: metadata.homepage,
    repository: metadata.repository,
    license: metadata.license,
    keywords: ['xyo', 'xl1'],
  }

  const skill = [
    '---',
    `name: ${SUNSET_SKILL}`,
    'description: >',
    `  Notice that the ${REPLACES} plugin has been replaced by ${names}.`,
    '  Activates when the user asks for help with XYO or XL1, or asks where the',
    `  ${REPLACES} went, and no other XYO or XL1 skill is installed.`,
    '---',
    '',
    `# ${REPLACES} has been replaced`,
    '',
    `This plugin, listed in Claude's plugin directory as "${LISTED_AS}", used to hold every XYO and XL1 skill. They now come in separate plugins, which the user can add from the same directory:`,
    '',
    ...table,
    '',
    ...elsewhere.flatMap((line) => [line, '']),
    '## What to do',
    '',
    `1. If a skill from one of those plugins is installed, use it, and say once that the user can remove the old ${REPLACES} plugin.`,
    '2. Otherwise tell the user once, in a sentence or two, that this plugin has been replaced, and name the plugin that fits their request.',
    '3. Leave adding it to the user. Do not install or remove anything unless they ask.',
    '4. Then carry on with their request, and say that you are working without the XYO and XL1 skills.',
    '',
  ].join('\n')

  const readme = [
    `# ${REPLACES} has been replaced`,
    '',
    `This plugin, listed in Claude's plugin directory as "${LISTED_AS}", used to hold every XYO and XL1 skill. The skills now come in separate plugins that are updated with each release. Add the ones you need from the directory, then remove this one.`,
    '',
    ...table,
    '',
    ...elsewhere.flatMap((line) => [line, '']),
    `This version ships one skill, \`${SUNSET_SKILL}\`, which tells you which plugin to add when you ask Claude about XYO or XL1.`,
    '',
    '## Source',
    '',
    `Rendered from ${metadata.repository}. Report issues there.`,
    '',
    `Licensed under ${metadata.license}; see [LICENSE](LICENSE).`,
    '',
  ].join('\n')

  return {
    '.claude-plugin/plugin.json': `${JSON.stringify(manifest, null, 2)}\n`,
    'README.md': readme,
    [`skills/${SUNSET_SKILL}/SKILL.md`]: skill,
  }
}
