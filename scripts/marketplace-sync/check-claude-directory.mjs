#!/usr/bin/env node
// Checks a rendered Claude tree against the Claude plugin directory's limits
// for organizations that are not Verified, so a release cannot ship a plugin
// folder the directory will refuse. Only plugins marked `directory: true` in
// claude-plugins.mjs must pass; the others are reported for information.
//
// Usage: node scripts/marketplace-sync/check-claude-directory.mjs <rendered-claude-root>
//        node scripts/marketplace-sync/check-claude-directory.mjs --folder <plugin-folder>
//
// --folder checks one plugin folder, such as the `--sunset` render.
//
// The limits mirror the directory's refusal messages: text and image files
// only (plus the usual repository files), at most 500 KiB of non-image files
// together, each non-image file under 256 KiB, at most 512 files, and a
// README of at least 40 words plus a LICENSE in each plugin folder. Four of
// its policy findings are checked too:
// - a plugin.json that declares `dependencies`;
// - text that reads a secret-named variable (an environment variable, or a
//   shell or template `$NAME`), which the directory reports as using a
//   credential from the user's machine. It names `$PWD` as one;
// - a skill that sends Claude to a URL for instructions, which the directory's
//   policy bans. This is a heuristic: it finds links to files in a hosted
//   repository, to skill packs and to agent instruction files, and wording such
//   as "fetch the URL". Passing it does not prove the directory will agree;
// - text that names an image or font file, or an image type such as a PNG's
//   MIME type, in a plugin that ships an icon. The directory lets a new plugin
//   ship only its icon, and refuses even that when its text names an image;
// - a `/plugin install` command for another plugin. The directory holds for a
//   person's approval a plugin that has Claude or the user install another
//   plugin. A plugin's README may install the plugin itself.
// It also fails a plugin with more than `scanBytes` of non-image text. The
// directory's scan stops when a plugin holds too much text and then refuses
// it ("Too much text to check"). It does not publish the limit: a 404 KiB plugin
// was refused and a 257 KiB one was scanned, so this stays below the smaller.
import fs from 'node:fs/promises'
import path from 'node:path'
import { argv, exit } from 'node:process'
import { fileURLToPath } from 'node:url'

import { CLAUDE_PLUGINS } from './claude-plugins.mjs'

export const LIMITS = {
  textBytes: 500 * 1024,
  scanBytes: 260 * 1024,
  fileBytes: 256 * 1024,
  files: 512,
  readmeWords: 40,
}

const TEXT_EXTENSIONS = new Set(['.md', '.markdown', '.txt', '.json', '.yaml', '.yml'])
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico'])
const REPO_FILES = new Set([
  'LICENSE', 'LICENCE', 'COPYING', 'NOTICE', 'README', 'CHANGELOG', 'CODEOWNERS',
  'VERSION', 'HISTORY', 'CONTRIBUTING', 'CODE_OF_CONDUCT', 'PATENTS', 'TODO',
  '.gitignore', '.gitattributes', '.editorconfig', '.gitkeep', '.npmignore',
  '.dockerignore', '.prettierignore', '.eslintignore', '.markdownlintignore',
])

function isImage(rel) {
  return IMAGE_EXTENSIONS.has(path.posix.extname(rel).toLowerCase())
}

function isAllowed(rel) {
  const base = path.posix.basename(rel)
  if (REPO_FILES.has(base)) return true
  const ext = path.posix.extname(base).toLowerCase()
  if (REPO_FILES.has(base.slice(0, base.length - ext.length)) && TEXT_EXTENSIONS.has(ext)) return true
  return TEXT_EXTENSIONS.has(ext) || IMAGE_EXTENSIONS.has(ext)
}

// Words that make a variable name read as a credential. Names are split on `_`,
// `-` and camelCase, so `SEED_PHRASE`, `seedPhrase` and `PWD` all count.
const SECRET_WORDS = new Set(['pwd', 'pass', 'passwd', 'password', 'passphrase', 'secret', 'secrets', 'token', 'tokens', 'seed', 'mnemonic', 'phrase', 'credential', 'credentials', 'apikey'])
const SECRET_PAIRS = [['api', 'key'], ['private', 'key'], ['access', 'key'], ['secret', 'key']]

export function isSecretName(name) {
  const words = name.replaceAll(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().split(/[_-]+/).filter(Boolean)
  if (words.some((word) => SECRET_WORDS.has(word))) return true
  return SECRET_PAIRS.some(([a, b]) => words.some((word, i) => word === a && words[i + 1] === b))
}

const VARIABLE_READS = [
  /process\.env\.([A-Za-z_]\w*)/g,
  /process\.env\[\s*['"`]([^'"`]+)['"`]\s*\]/g,
  /import\.meta\.env\.([A-Za-z_]\w*)/g,
  /os\.(?:getenv\(|environ(?:\.get\(|\[))\s*['"]([^'"]+)['"]/g,
  /Deno\.env\.get\(\s*['"]([^'"]+)['"]/g,
  /\$\{?([A-Za-z_]\w*)/g,
]

/**
 * Lines of `text` that read a secret-named variable, as `{ line, name }`.
 */
export function findSecretReads(text) {
  const found = []
  const lines = text.split('\n')
  for (const [index, line] of lines.entries()) {
    const names = new Set()
    for (const pattern of VARIABLE_READS) {
      for (const match of line.matchAll(pattern)) {
        if (isSecretName(match[1])) names.add(match[1])
      }
    }
    for (const name of names) found.push({ line: index + 1, name })
  }
  return found
}

// URLs that hold instructions rather than data or reference pages: files and
// folders in a hosted repository, a skill pack's repository, and the file names
// agents load instructions from.
const INSTRUCTION_URLS = [
  /^https?:\/\/(?:www\.)?(?:github|gitlab)\.com\/[^\s/]+\/[^\s/]+\/(?:-\/)?(?:blob|tree|raw)\//i,
  /^https?:\/\/(?:www\.)?github\.com\/[^\s/]+\/[^\s/#?]*skills?(?:[/#?]|$)/i,
  /^https?:\/\/(?:raw\.githubusercontent|gist\.github|gist\.githubusercontent)\.com\//i,
  /\/(?:SKILL|AGENTS|CLAUDE|GEMINI)\.md(?:[#?]|$)/i,
  /\/llms(?:-full)?\.txt(?:[#?]|$)/i,
]
const URL_RE = /https?:\/\/[^\s<>()[\]"'`|]+/g
const FETCH_WORDING_RE = /\b(?:fetch|open|load|read|download|follow|browse)\s+(?:the|that|this|its|each)\s+(?:linked\s+)?(?:url|web ?page|source revision|accessible source)\b/i

/**
 * Lines of `text` that send Claude to the web for instructions, as
 * `{ line, match }`, where `match` is the URL or the wording.
 */
export function findRemoteInstructions(text) {
  const found = []
  for (const [index, line] of text.split('\n').entries()) {
    for (const [raw] of line.matchAll(URL_RE)) {
      const url = raw.replace(/[.,;:!?*]+$/, '')
      if (INSTRUCTION_URLS.some((pattern) => pattern.test(url))) found.push({ line: index + 1, match: url })
    }
    const wording = FETCH_WORDING_RE.exec(line)
    if (wording) found.push({ line: index + 1, match: wording[0] })
  }
  return found
}

const IMAGE_REFERENCE_RE = /\b(?:image\/[a-z][a-z0-9.+-]*|font\/[a-z][a-z0-9.+-]*)|[\w-]+\.(?:png|jpe?g|gif|webp|ico|svg|woff2?|ttf|otf)\b/gi

/** Lines of `text` that name an image or font file or type, as `{ line, match }`. */
export function findImageReferences(text) {
  return text.split('\n').flatMap((line, index) => [...line.matchAll(IMAGE_REFERENCE_RE)].map(([match]) => ({ line: index + 1, match })))
}

const PLUGIN_INSTALL_RE = /\/plugin\s+install\s+([A-Za-z0-9._-]+)[^\n`]*/g

/** `{ line, match, plugin }` for each `/plugin install <plugin>` command in `text`. */
export function findPluginInstalls(text) {
  const found = []
  for (const match of text.matchAll(PLUGIN_INSTALL_RE)) {
    found.push({ line: text.slice(0, match.index).split('\n').length, match: match[0].trim(), plugin: match[1] })
  }
  return found
}

/**
 * Checks one plugin folder. `entries` are `{ rel, bytes, isSymlink?, text? }`
 * with POSIX paths relative to the folder, and `text` set for text files;
 * `readme` is README.md's text or null, and `manifest` the parsed
 * .claude-plugin/plugin.json or null. Returns `{ errors, textBytes }`.
 */
export function checkPluginFolder({ entries, readme, manifest = null }) {
  const errors = []
  const shipsImage = entries.some((entry) => isImage(entry.rel))
  let textBytes = 0
  for (const entry of entries) {
    if (entry.isSymlink) {
      errors.push(`${entry.rel}: symlink (the directory copies plugin folders as plain files)`)
      continue
    }
    if (!isAllowed(entry.rel)) errors.push(`${entry.rel}: file type not accepted from organizations that are not Verified`)
    if (isImage(entry.rel)) continue
    textBytes += entry.bytes
    if (entry.bytes >= LIMITS.fileBytes) errors.push(`${entry.rel}: ${entry.bytes} bytes; non-image files must stay under ${LIMITS.fileBytes}`)
    for (const { line, name } of findSecretReads(entry.text ?? '')) {
      errors.push(`${entry.rel}:${line}: reads \`${name}\`, which the directory treats as a credential from the user's machine; take the value as a parameter, or show a placeholder such as YOUR_API_KEY`)
    }
    // The manifest has to name the icon, so it is exempt.
    if (shipsImage && entry.rel !== '.claude-plugin/plugin.json') {
      for (const { line, match } of findImageReferences(entry.text ?? '')) {
        errors.push(`${entry.rel}:${line}: names an image or font (\`${match}\`), which the directory refuses in a plugin that ships an icon; reword it`)
      }
    }
    for (const { line, match, plugin } of findPluginInstalls(entry.text ?? '')) {
      if (plugin === manifest?.name) continue
      errors.push(`${entry.rel}:${line}: tells the user to install another plugin (\`${match}\`), which the directory holds for a person's approval; install only this plugin`)
    }
    // README.md and the manifest are for people and the listing, not for Claude.
    if (entry.rel.startsWith('skills/')) {
      for (const { line, match } of findRemoteInstructions(entry.text ?? '')) {
        errors.push(`${entry.rel}:${line}: sends Claude to the web for instructions (\`${match}\`), which the directory bans; ship the text in the plugin, or name the skill that holds it`)
      }
    }
  }
  if (Array.isArray(manifest?.dependencies) && manifest.dependencies.length > 0) {
    errors.push('.claude-plugin/plugin.json declares `dependencies`, which the directory accepts only from Verified organizations; declare them in the marketplace entry instead')
  }
  if (textBytes > LIMITS.textBytes) {
    errors.push(`non-image files hold ${textBytes} bytes together; the limit is ${LIMITS.textBytes}`)
  } else if (textBytes > LIMITS.scanBytes) {
    errors.push(`non-image files hold ${textBytes} bytes together; above ${LIMITS.scanBytes} the directory's scan may not finish, so split the plugin`)
  }
  if (entries.length > LIMITS.files) errors.push(`${entries.length} files; the limit is ${LIMITS.files}`)
  if (!entries.some((entry) => entry.rel === 'LICENSE')) errors.push('no LICENSE file')
  if (readme === null) {
    errors.push('no README.md')
  } else {
    const words = readme.split(/\s+/).filter(Boolean).length
    if (words < LIMITS.readmeWords) errors.push(`README.md has ${words} words; at least ${LIMITS.readmeWords} are required`)
  }
  return { errors, textBytes }
}

async function collect(dir) {
  const entries = []
  async function walk(current) {
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      // A clone's own metadata is not part of the plugin.
      if (current === dir && entry.name === '.git') continue
      const full = path.join(current, entry.name)
      const rel = path.relative(dir, full).split(path.sep).join('/')
      if (entry.isSymbolicLink()) {
        entries.push({ rel, bytes: 0, isSymlink: true })
      } else if (entry.isDirectory()) {
        await walk(full)
      } else {
        const bytes = (await fs.stat(full)).size
        const text = TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase()) ? await fs.readFile(full, 'utf8') : undefined
        entries.push({ rel, bytes, text })
      }
    }
  }
  await walk(dir)
  return entries
}

async function main() {
  const single = argv[2] === '--folder'
  const root = single ? argv[3] : argv[2]
  if (!root) {
    console.error('usage: node scripts/marketplace-sync/check-claude-directory.mjs <rendered-claude-root> | --folder <plugin-folder>')
    exit(2)
  }
  const targets = single
    ? [{ name: path.basename(path.resolve(root)), directory: true, dir: root }]
    : CLAUDE_PLUGINS.map((plugin) => ({ ...plugin, dir: path.join(root, 'plugins', plugin.name) }))
  let failed = false
  for (const { dir, ...plugin } of targets) {
    const entries = await collect(dir)
    const readme = await fs.readFile(path.join(dir, 'README.md'), 'utf8').catch(() => null)
    const manifest = JSON.parse(await fs.readFile(path.join(dir, '.claude-plugin/plugin.json'), 'utf8'))
    const { errors, textBytes } = checkPluginFolder({ entries, readme, manifest })
    const size = `${(textBytes / 1024).toFixed(1)} KiB of ${LIMITS.textBytes / 1024} KiB, ${entries.length} files`
    if (!plugin.directory) {
      console.log(`- ${plugin.name}: ${size} (not submitted to the directory${errors.length > 0 ? `; would fail: ${errors.length} issue(s)` : ''})`)
      continue
    }
    if (errors.length === 0) {
      console.log(`✓ ${plugin.name}: ${size}`)
      continue
    }
    failed = true
    for (const error of errors) console.error(`::error::${plugin.name}: ${error}`)
  }
  if (failed) {
    console.error('\nThe Claude plugin directory would refuse a plugin that is submitted to it.')
    exit(1)
  }
}

if (argv[1] && path.resolve(argv[1]) === fileURLToPath(import.meta.url)) await main()
