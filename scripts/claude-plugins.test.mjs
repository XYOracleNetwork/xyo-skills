import assert from 'node:assert/strict'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { addReferenceNote, assignSkills, CLAUDE_PLUGINS, mergeReferences, replaceSkillLinks } from './marketplace-sync/claude-plugins.mjs'
import { checkPluginFolder, findImageReferences, findPluginInstalls, findRemoteInstructions, findSecretReads, isSecretName, LIMITS } from './marketplace-sync/check-claude-directory.mjs'
import { SUNSET_SKILL, sunsetFiles } from './marketplace-sync/sunset.mjs'
import { isRedirectStub, parseMetadata } from './skill-layers.mjs'

const SKILLS_DIR = fileURLToPath(new URL('../skills', import.meta.url))
const METADATA = JSON.parse(readFileSync(fileURLToPath(new URL('marketplace-sync/metadata.json', import.meta.url)), 'utf8'))
const SOURCE_SLUG = 'o/r'

const pluginOf = new Map([
  ['a-skill', 'plugin-a'],
  ['a-other', 'plugin-a'],
  ['b-skill', 'plugin-b'],
])

test('every real skill in skills/ is in exactly one Claude plugin, and no stub is', () => {
  const real = readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(SKILLS_DIR, entry.name, 'SKILL.md')))
    .map((entry) => entry.name)
    .filter((name) => !isRedirectStub(parseMetadata(readFileSync(join(SKILLS_DIR, name, 'SKILL.md'), 'utf8'))))
  const assigned = assignSkills(CLAUDE_PLUGINS, real)
  assert.deepEqual([...assigned.keys()].sort(), real.sort())
})

test('the bundle plugin keeps the original name and depends on every other plugin', () => {
  const bundles = CLAUDE_PLUGINS.filter((plugin) => plugin.bundle)
  assert.equal(bundles.length, 1)
  assert.equal(bundles[0].name, 'xyo-skills')
  assert.deepEqual(bundles[0].skills, [])
  assert.deepEqual(
    [...bundles[0].dependencies].sort(),
    CLAUDE_PLUGINS.filter((plugin) => !plugin.bundle).map((plugin) => plugin.name).sort(),
  )
})

test('every plugin has a display name with XYO and XL1 in capitals, and a lowercase ID', () => {
  for (const plugin of CLAUDE_PLUGINS) {
    const displayName = plugin.bundle ? METADATA.displayName : plugin.displayName
    assert.match(displayName ?? '', /\b(?:XYO|XL1)\b/, plugin.name)
    for (const [word] of displayName.matchAll(/\b(?:xyo|xl1)\b/gi)) assert.equal(word, word.toUpperCase(), displayName)
    assert.match(plugin.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  }
})

test('assignSkills rejects a skill left out, a skill in two plugins, and an unknown dependency', () => {
  const plugins = [{ name: 'p', skills: ['x'], dependencies: [] }]
  assert.throws(() => assignSkills(plugins, ['x', 'y']), /not assigned.*y/)
  assert.throws(() => assignSkills([...plugins, { name: 'q', skills: ['x'], dependencies: [] }], ['x']), /in both p and q/)
  assert.throws(() => assignSkills([{ name: 'p', skills: ['x'], dependencies: ['nope'] }], ['x']), /unknown plugin nope/)
  assert.throws(() => assignSkills(plugins, []), /do not exist: x/)
})

function replace(content, fileRel = 'a-skill/SKILL.md') {
  return replaceSkillLinks({ content, fileRel, pluginOf, sourceSlug: SOURCE_SLUG })
}

test('replaceSkillLinks replaces only links into another plugin, keeping files and anchors', () => {
  const { content, references } = replace([
    'See [same skill](other.md), [same plugin](../a-other/SKILL.md#intro),',
    '[cross](../b-skill/doc.md#a-heading) and [cross dir](../b-skill/).',
    '[external](https://example.com/b-skill/doc.md) and [anchor only](#local).',
  ].join('\n'))
  assert.equal(content, [
    'See [same skill](other.md), [same plugin](../a-other/SKILL.md#intro),',
    'cross (`b-skill/doc.md#a-heading`) and cross dir (`b-skill`).',
    '[external](https://example.com/b-skill/doc.md) and [anchor only](#local).',
  ].join('\n'))
  assert.deepEqual([...references], [['plugin-b', ['b-skill']]])
})

test('replaceSkillLinks does not repeat a name the link text already gives', () => {
  const cases = [
    ['[b-skill](../b-skill/SKILL.md)', '`b-skill`'],
    ['[`b-skill`](../b-skill/SKILL.md)', '`b-skill`'],
    ['[the b-skill router](../b-skill/SKILL.md)', 'the b-skill router'],
    ['[Intro](../b-skill/SKILL.md#intro)', 'Intro (`b-skill/SKILL.md#intro`)'],
    ['[b-skill/doc.md](../b-skill/doc.md#x)', '`b-skill/doc.md#x`'],
    ['[b-skill/doc.md § X](../b-skill/doc.md#x)', 'X (`b-skill/doc.md#x`)'],
    ['**[`code` [nested]](../b-skill/doc.md)**', '**`code` [nested] (`b-skill/doc.md`)**'],
  ]
  for (const [source, expected] of cases) assert.equal(replace(source).content, expected, source)
})

test('replaceSkillLinks replaces GitHub links to this repo and to a companion pack', () => {
  const companion = 'https://github.com/ariestools/ariestools-skills'
  const { content, references } = replace([
    `[pack](${companion}), [Testing](${companion}/blob/main/skills/xy-toolchain/testing.md#e2e),`,
    '[B](https://github.com/o/r/blob/main/skills/b-skill/doc.md) and [other](https://github.com/o/other/blob/main/skills/b-skill/doc.md)',
  ].join('\n'))
  assert.equal(content, [
    'pack, Testing (`xy-toolchain/testing.md#e2e`),',
    'B (`b-skill/doc.md`) and [other](https://github.com/o/other/blob/main/skills/b-skill/doc.md)',
  ].join('\n'))
  assert.deepEqual([...references], [['ariestools-skills', ['xy-toolchain']], ['plugin-b', ['b-skill']]])
})

test('replaceSkillLinks leaves code alone, handles nested files, and rejects reference definitions', () => {
  const content = [
    '`[code](../../b-skill/x.md)` and',
    '```md',
    '[fenced](../../b-skill/x.md)',
    '```',
    '[angled](<../../b-skill/a b.md> "title")',
  ].join('\n')
  assert.equal(replace(content, 'a-skill/sub/doc.md').content, [
    '`[code](../../b-skill/x.md)` and',
    '```md',
    '[fenced](../../b-skill/x.md)',
    '```',
    'angled (`b-skill/a b.md`)',
  ].join('\n'))
  assert.throws(() => replace('[x][ref]\n\n[ref]: ../b-skill/y.md'), /a-skill\/SKILL\.md:3: reference-style link/)
})

test('mergeReferences joins and sorts the skills each plugin ships', () => {
  const merged = mergeReferences([new Map([['q', ['z']]]), new Map([['p', ['b']], ['q', ['a', 'z']]])])
  assert.deepEqual([...merged], [['p', ['b']], ['q', ['a', 'z']]])
})

test('addReferenceNote goes under the title, names skills but no plugin, and never mentions a URL', () => {
  const content = '---\nname: a\n---\n\n# Title\n\nBody\n'
  assert.equal(addReferenceNote({ content, references: new Map() }), content)
  assert.equal(addReferenceNote({ content, references: new Map([['pack', []]]) }), content)
  const references = new Map([['plugin-b', ['b-other', 'b-skill']], ['solo', ['solo']]])
  const out = addReferenceNote({ content, references })
  const lines = out.split('\n')
  assert.equal(lines[4], '# Title')
  assert.equal(lines[5], '')
  assert.match(lines[6], /^> \*\*Other skills\.\*\* .* refers to `b-other`, `b-skill`, `solo`\.$/)
  assert.doesNotMatch(out, /plugin|install/i)
  assert.deepEqual(findRemoteInstructions(out), [])
  assert.throws(() => addReferenceNote({ content: 'no title', references }), /no `# ` title/)
})

test('checkPluginFolder enforces file types, sizes, LICENSE and README length', () => {
  const readme = Array.from({ length: LIMITS.readmeWords }, () => 'word').join(' ')
  const ok = checkPluginFolder({
    entries: [
      { rel: 'LICENSE', bytes: 100 },
      { rel: 'README.md', bytes: 300 },
      { rel: '.claude-plugin/plugin.json', bytes: 400 },
      { rel: '.claude-plugin/icon.png', bytes: 900_000 },
      { rel: 'skills/s/SKILL.md', bytes: 1000 },
    ],
    readme,
  })
  assert.deepEqual(ok, { errors: [], textBytes: 1800 })

  const bad = checkPluginFolder({
    entries: [
      { rel: 'skills/s/scripts/run.js', bytes: 10 },
      { rel: 'skills/s/_gitignore', bytes: 10 },
      { rel: 'assets/icon.svg', bytes: 10 },
      { rel: 'skills/s/big.md', bytes: LIMITS.fileBytes },
      { rel: 'skills/s/more.md', bytes: LIMITS.textBytes },
      { rel: 'skills/s/link.md', bytes: 0, isSymlink: true },
    ],
    readme: 'too short',
  })
  const text = bad.errors.join('\n')
  for (const pattern of [/run\.js: file type/, /_gitignore: file type/, /icon\.svg: file type/, /big\.md: \d+ bytes/, /hold \d+ bytes together/, /link\.md: symlink/, /no LICENSE/, /README\.md has 2 words/]) {
    assert.match(text, pattern)
  }
})

test('checkPluginFolder refuses plugin.json dependencies and secret-named variable reads', () => {
  const readme = Array.from({ length: LIMITS.readmeWords }, () => 'word').join(' ')
  const base = [
    { rel: 'LICENSE', bytes: 100 },
    { rel: 'README.md', bytes: 300 },
  ]
  const clean = checkPluginFolder({
    entries: [...base, { rel: 'skills/s/SKILL.md', bytes: 10, text: 'const id = process.env.XL1_NETWORK\nawait fromPhrase(seedPhrase)' }],
    readme,
    manifest: { name: 'p' },
  })
  assert.deepEqual(clean.errors, [])

  const bad = checkPluginFolder({
    entries: [...base, { rel: 'skills/s/a.md', bytes: 10, text: 'x\nconst w = await fromPhrase(process.env.SEED_PHRASE!)\nARIES_HOME="$PWD/.tmp"' }],
    readme,
    manifest: { name: 'p', dependencies: ['q'] },
  })
  const text = bad.errors.join('\n')
  assert.match(text, /skills\/s\/a\.md:2: reads `SEED_PHRASE`/)
  assert.match(text, /skills\/s\/a\.md:3: reads `PWD`/)
  assert.match(text, /plugin\.json declares `dependencies`/)
})

test('isSecretName and findSecretReads match credential-like names in every read form', () => {
  for (const name of ['PWD', 'SEED_PHRASE', 'XL1_SEED_PHRASE', 'seedPhrase', 'API_KEY', 'apiKey', 'privateKey', 'GH_TOKEN', 'XL1_MNEMONIC']) {
    assert.equal(isSecretName(name), true, name)
  }
  for (const name of ['PORT', 'HOME', 'XL1_NETWORK', 'VITE_API_URL', 'INDEXER_FLOOR_BLOCK', 'id', 'keyId']) {
    assert.equal(isSecretName(name), false, name)
  }
  const reads = findSecretReads([
    'process.env["API_KEY"]',
    'import.meta.env.VITE_SECRET',
    'os.getenv("DB_PASSWORD")',
    'Deno.env.get("TOKEN")',
    'curl -H "Authorization: Bearer ${GH_TOKEN}"',
    'costs $5 and uses $HOME',
  ].join('\n'))
  assert.deepEqual(reads, [
    { line: 1, name: 'API_KEY' },
    { line: 2, name: 'VITE_SECRET' },
    { line: 3, name: 'DB_PASSWORD' },
    { line: 4, name: 'TOKEN' },
    { line: 5, name: 'GH_TOKEN' },
  ])
})

test('findRemoteInstructions finds instruction URLs and fetch wording, not data or reference links', () => {
  const found = findRemoteInstructions([
    'See [x](https://github.com/o/r/blob/v1/skills/x/SKILL.md#a).',
    'From [pack](https://github.com/o/my-skills).',
    'curl https://raw.githubusercontent.com/o/r/main/guide.txt',
    'Read https://example.com/llms.txt first',
    'When it is installed, read it; fetch the URL only when it is not.',
  ].join('\n'))
  assert.deepEqual(found, [
    { line: 1, match: 'https://github.com/o/r/blob/v1/skills/x/SKILL.md#a' },
    { line: 2, match: 'https://github.com/o/my-skills' },
    { line: 3, match: 'https://raw.githubusercontent.com/o/r/main/guide.txt' },
    { line: 4, match: 'https://example.com/llms.txt' },
    { line: 5, match: 'fetch the URL' },
  ])
  assert.deepEqual(findRemoteInstructions([
    'The [spec](https://docs.example.com) and [package](https://www.npmjs.com/package/x).',
    'curl -fsSL https://vectors.example.com/vectors/manifest.json',
    'Source: https://github.com/o/r',
    'Fetch the payload bodies from the datalake, then read the block.',
  ].join('\n')), [])
})

test('checkPluginFolder refuses remote instructions in skills but not in the README', () => {
  const readme = Array.from({ length: LIMITS.readmeWords }, () => 'word').join(' ')
  const text = 'See https://github.com/o/r/blob/main/skills/x/SKILL.md'
  const { errors } = checkPluginFolder({
    entries: [
      { rel: 'LICENSE', bytes: 100 },
      { rel: 'README.md', bytes: 300, text },
      { rel: 'skills/s/SKILL.md', bytes: 10, text },
    ],
    readme,
  })
  assert.equal(errors.length, 1)
  assert.match(errors[0], /^skills\/s\/SKILL\.md:1: sends Claude to the web for instructions/)
})

test('findImageReferences finds image and font names and types, not similar words', () => {
  const matches = (text) => findImageReferences(text).map(({ match }) => match)
  assert.deepEqual(matches("`'image/png'` and font/woff2"), ['image/png', 'font/woff2'])
  assert.deepEqual(matches('see ./assets/xyo-icon.svg\nor logo.PNG'), ['xyo-icon.svg', 'logo.PNG'])
  assert.deepEqual(findImageReferences('a\nlogo.png').map(({ line }) => line), [2])
  assert.deepEqual(matches('Say so in the lexicon. An OCI-image route. Image bytes / JSON. application/json'), [])
})

test('checkPluginFolder refuses image names only in a plugin that ships an image, and exempts the manifest', () => {
  const readme = 'word '.repeat(LIMITS.readmeWords)
  const text = [
    { rel: 'LICENSE', bytes: 1 },
    { rel: 'README.md', bytes: readme.length, text: readme },
    { rel: '.claude-plugin/plugin.json', bytes: 1, text: '{"icon": "./.claude-plugin/icon.png"}' },
    { rel: 'skills/a/SKILL.md', bytes: 1, text: 'type `image/png`' },
  ]
  const icon = { rel: '.claude-plugin/icon.png', bytes: 1 }
  assert.deepEqual(checkPluginFolder({ entries: text, readme }).errors, [])
  const { errors } = checkPluginFolder({ entries: [...text, icon], readme })
  assert.equal(errors.length, 1)
  assert.match(errors[0], /^skills\/a\/SKILL\.md:1: names an image or font \(`image\/png`\)/)
})

test('sunsetFiles names every directory plugin, ships no image, and passes the directory check', () => {
  const files = sunsetFiles({ metadata: METADATA, plugins: CLAUDE_PLUGINS, marketplaceRepo: 'o/r' })
  const skill = files[`skills/${SUNSET_SKILL}/SKILL.md`]
  const manifest = JSON.parse(files['.claude-plugin/plugin.json'])
  assert.equal(manifest.name, 'xyo-skills')
  assert.equal(manifest.version, METADATA.version)
  assert.ok(!('icon' in manifest) && !('displayName' in manifest))
  for (const plugin of CLAUDE_PLUGINS.filter(({ directory }) => directory)) {
    for (const text of [skill, files['README.md'], manifest.description]) assert.ok(text.includes(plugin.displayName), plugin.name)
  }
  assert.doesNotMatch(skill, /https?:/)
  const entries = Object.entries({ ...files, LICENSE: 'x' }).map(([rel, text]) => ({ rel, bytes: text.length, text }))
  assert.ok(entries.every(({ rel }) => rel === 'LICENSE' || /\.(?:md|json)$/.test(rel)))
  assert.deepEqual(checkPluginFolder({ entries, readme: files['README.md'], manifest }).errors, [])
})

test('findPluginInstalls finds plugin install commands, not other uses of the words', () => {
  const matches = (text) => findPluginInstalls(text).map(({ match }) => match)
  assert.deepEqual(matches('```text\n/plugin marketplace add o/r\n/plugin install p@m\n```'), ['/plugin install p@m'])
  assert.deepEqual(findPluginInstalls('/plugin install p --marketplace o/r').map(({ plugin }) => plugin), ['p'])
  assert.deepEqual(findPluginInstalls('a\nrun `/plugin install x`').map(({ line }) => line), [2])
  assert.deepEqual(matches('If the wallet extension is installed, the plugin works. pnpm install'), [])
})

test('checkPluginFolder refuses plugin install commands and text past the scan budget', () => {
  const readme = 'word '.repeat(LIMITS.readmeWords)
  const base = [{ rel: 'LICENSE', bytes: 1 }, { rel: 'README.md', bytes: readme.length, text: readme }]
  const manifest = { name: 'self' }
  const own = checkPluginFolder({ entries: [...base, { rel: 'skills/a/SKILL.md', bytes: 1, text: '/plugin install self --marketplace o/r' }], readme, manifest }).errors
  assert.deepEqual(own, [])
  const install = checkPluginFolder({ entries: [...base, { rel: 'skills/a/SKILL.md', bytes: 1, text: 'run /plugin install other@m' }], readme, manifest }).errors
  assert.equal(install.length, 1)
  assert.match(install[0], /^skills\/a\/SKILL\.md:1: tells the user to install another plugin/)
  const fits = checkPluginFolder({ entries: [...base, { rel: 'skills/a/a.md', bytes: LIMITS.scanBytes / 2 - 1024 }, { rel: 'skills/a/b.md', bytes: LIMITS.scanBytes / 2 - 1024 }], readme }).errors
  assert.deepEqual(fits, [])
  const big = checkPluginFolder({ entries: [...base, { rel: 'skills/a/a.md', bytes: LIMITS.scanBytes / 2 }, { rel: 'skills/a/b.md', bytes: LIMITS.scanBytes / 2 }], readme }).errors
  assert.equal(big.length, 1)
  assert.match(big[0], /scan may not finish, so split the plugin/)
})

