import assert from 'node:assert/strict'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { addSiblingNote, assignSkills, CLAUDE_PLUGINS, rewriteCrossPluginLinks } from './marketplace-sync/claude-plugins.mjs'
import { checkPluginFolder, findSecretReads, isSecretName, LIMITS } from './marketplace-sync/check-claude-directory.mjs'
import { isRedirectStub, parseMetadata } from './skill-layers.mjs'

const SKILLS_DIR = fileURLToPath(new URL('../skills', import.meta.url))
const SOURCE_URL = 'https://github.com/o/r/blob/v1.0.0/skills'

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

test('assignSkills rejects a skill left out, a skill in two plugins, and an unknown dependency', () => {
  const plugins = [{ name: 'p', skills: ['x'], dependencies: [] }]
  assert.throws(() => assignSkills(plugins, ['x', 'y']), /not assigned.*y/)
  assert.throws(() => assignSkills([...plugins, { name: 'q', skills: ['x'], dependencies: [] }], ['x']), /in both p and q/)
  assert.throws(() => assignSkills([{ name: 'p', skills: ['x'], dependencies: ['nope'] }], ['x']), /unknown plugin nope/)
  assert.throws(() => assignSkills(plugins, []), /do not exist: x/)
})

test('rewriteCrossPluginLinks rewrites only links into another plugin, keeping anchors', () => {
  const content = [
    'See [same skill](other.md), [same plugin](../a-other/SKILL.md#intro),',
    '[cross](../b-skill/doc.md#a-heading) and [cross dir](../b-skill/).',
    '[external](https://example.com/b-skill/doc.md) and [anchor only](#local).',
  ].join('\n')
  const { content: out, targets } = rewriteCrossPluginLinks({ content, fileRel: 'a-skill/SKILL.md', pluginOf, sourceUrl: SOURCE_URL })
  assert.equal(out, [
    'See [same skill](other.md), [same plugin](../a-other/SKILL.md#intro),',
    `[cross](${SOURCE_URL}/b-skill/doc.md#a-heading) and [cross dir](${SOURCE_URL}/b-skill/).`,
    '[external](https://example.com/b-skill/doc.md) and [anchor only](#local).',
  ].join('\n'))
  assert.deepEqual(targets, ['plugin-b'])
})

test('rewriteCrossPluginLinks leaves code alone and handles nested files, angle brackets and reference definitions', () => {
  const content = [
    '`[code](../../b-skill/x.md)` and',
    '```md',
    '[fenced](../../b-skill/x.md)',
    '```',
    '[angled](<../../b-skill/a b.md>) [ref]',
    '',
    '[ref]: ../../b-skill/y.md',
  ].join('\n')
  const { content: out } = rewriteCrossPluginLinks({ content, fileRel: 'a-skill/sub/doc.md', pluginOf, sourceUrl: SOURCE_URL })
  assert.equal(out, [
    '`[code](../../b-skill/x.md)` and',
    '```md',
    '[fenced](../../b-skill/x.md)',
    '```',
    `[angled](<${SOURCE_URL}/b-skill/a%20b.md>) [ref]`,
    '',
    `[ref]: ${SOURCE_URL}/b-skill/y.md`,
  ].join('\n'))
})

test('addSiblingNote goes under the title, and does nothing without siblings', () => {
  const content = '---\nname: a\n---\n\n# Title\n\nBody\n'
  assert.equal(addSiblingNote({ content, repoUrl: 'https://github.com/o/r', siblings: [] }), content)
  const out = addSiblingNote({ content, repoUrl: 'https://github.com/o/r', siblings: ['plugin-b'] }).split('\n')
  assert.equal(out[4], '# Title')
  assert.equal(out[5], '')
  assert.match(out[6], /^> \*\*Part of the XYO plugin set\.\*\* .*`github\.com\/o\/r\/blob\/…\/skills\/<skill>\/…`.*`plugin-b`/)
  assert.throws(() => addSiblingNote({ content: 'no title', repoUrl: 'https://github.com/o/r', siblings: ['x'] }), /no `# ` title/)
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
