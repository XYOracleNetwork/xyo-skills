#!/usr/bin/env node
import { runRenderer } from './lib.mjs';

// Anthropic's plugin directory reads `icon` from plugin.json for the listing
// (Claude Code itself ignores it). The listing icon is a square PNG kept
// outside assets/ so it ships in the Claude tree only.
const LISTING_ICON = '.claude-plugin/icon.png';

await runRenderer({
  name: 'Claude',
  managedPaths: ['skills', 'assets', 'LICENSE', '.claude-plugin'],
  copies: ({ metadata }) => [
    { from: 'skills', to: 'skills', excludeRedirectStubs: true },
    { from: 'assets', to: 'assets' },
    { from: 'LICENSE', to: 'LICENSE' },
    { from: metadata.listingIcon, to: LISTING_ICON },
  ],
  generate: ({ metadata }) => {
    const pluginEntry = {
      name: metadata.name,
      description: metadata.description,
      version: metadata.version,
      author: { name: metadata.author.name },
      source: './',
      category: metadata.category.slug,
      tags: metadata.keywords,
      keywords: metadata.keywords,
    };

    return {
      '.claude-plugin/marketplace.json': {
        name: metadata.name,
        owner: metadata.owner,
        metadata: {
          description: metadata.description,
          version: metadata.version,
        },
        plugins: [pluginEntry],
      },
      '.claude-plugin/plugin.json': {
        name: metadata.name,
        version: metadata.version,
        description: metadata.description,
        author: metadata.author,
        homepage: metadata.homepage,
        repository: metadata.repository,
        license: metadata.license,
        keywords: metadata.keywords,
        icon: `./${LISTING_ICON}`,
      },
    };
  },
});
