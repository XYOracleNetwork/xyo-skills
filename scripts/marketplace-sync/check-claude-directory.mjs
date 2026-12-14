#!/usr/bin/env node
// Checks a rendered Claude tree against the Claude plugin directory's limits
// for organizations that are not Verified, so a release cannot ship a plugin
// folder the directory will refuse. Only plugins marked `directory: true` in
// claude-plugins.mjs must pass; the others are reported for information.
//
// Usage: node scripts/marketplace-sync/check-claude-directory.mjs <rendered-claude-root>
//
// The limits mirror the directory's refusal messages: text and image files
// only (plus the usual repository files), at most 500 KiB of non-image files
// together, each non-image file under 256 KiB, at most 512 files, and a
// README of at least 40 words plus a LICENSE in each plugin folder.
import fs from 'node:fs/promises'
import path from 'node:path'
import { argv, exit } from 'node:process'
import { fileURLToPath } from 'node:url'

import { CLAUDE_PLUGINS } from './claude-plugins.mjs'

export const LIMITS = {
  textBytes: 500 * 1024,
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

/**
 * Checks one plugin folder. `entries` are `{ rel, bytes, isSymlink? }` with
 * POSIX paths relative to the folder; `readme` is README.md's text or null.
 * Returns `{ errors, textBytes }`.
 */
export function checkPluginFolder({ entries, readme }) {
  const errors = []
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
  }
  if (textBytes > LIMITS.textBytes) errors.push(`non-image files hold ${textBytes} bytes together; the limit is ${LIMITS.textBytes}`)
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
      const full = path.join(current, entry.name)
      const rel = path.relative(dir, full).split(path.sep).join('/')
      if (entry.isSymbolicLink()) {
        entries.push({ rel, bytes: 0, isSymlink: true })
      } else if (entry.isDirectory()) {
        await walk(full)
      } else {
        entries.push({ rel, bytes: (await fs.stat(full)).size })
      }
    }
  }
  await walk(dir)
  return entries
}

async function main() {
  const root = argv[2]
  if (!root) {
    console.error('usage: node scripts/marketplace-sync/check-claude-directory.mjs <rendered-claude-root>')
    exit(2)
  }
  let failed = false
  for (const plugin of CLAUDE_PLUGINS) {
    const dir = path.join(root, 'plugins', plugin.name)
    const entries = await collect(dir)
    const readme = await fs.readFile(path.join(dir, 'README.md'), 'utf8').catch(() => null)
    const { errors, textBytes } = checkPluginFolder({ entries, readme })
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
    console.error('\nA plugin marked `directory: true` in claude-plugins.mjs would be refused by the Claude plugin directory.')
    exit(1)
  }
}

if (argv[1] && path.resolve(argv[1]) === fileURLToPath(import.meta.url)) await main()
