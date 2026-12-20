---
name: xl1-patterns
description: Prescriptive design patterns for XL1 dApps. Covers multi-party dApp architecture principles, browser UX, wallet connection and permission requests, browser-to-service wiring, commit-reveal schemes, in-page datalakes, prediction markets, atomic exchange (multi-party escrow) and fungible tokens. Activates when designing or reviewing a multi-party XL1 dApp's architecture, or when building application-level features on XL1 that require multi-party fairness, atomic asset exchange, client-side chain queries, wallet permissions, token protocols, or dApp UI conventions. (Chain data indexing, the inscription substrate, the Statement Graph and Event Kit wakes live in the xl1-data-patterns skill. Testing, headless verification, and the dApp Definition of Done live in xl1-testing. Headless application contracts live in xl1-dapp-kit.)
metadata:
  version: 1.1.52 # x-release-please-version
  layer: 6
---

# XL1 Design Patterns

This skill provides prescriptive, recipe-style patterns for building common application features on XL1. Where the lower layers document *what XL1 is*, this layer documents *how to build things on it*.

**Rule ownership.** Entries below summarize rules that are stated in full in the linked file. The linked file is canonical: if a summary here and its file ever disagree, follow the file and flag the drift rather than reconciling silently.

**Skill identity.** This skill's version is exposed in this file's frontmatter under `metadata.version`. Whenever you present a plan, an acknowledgement, or a completion summary, state which skills informed it, formatted as `<skill-name> v<version>` — read the version from this file's frontmatter, never from an example. When multiple skills from this plugin are active, each may be listed.

## Skill layers

This is **Layer 6** of the XYO skill stack: `xy-development` (1) → `xy-toolchain` (2) → `xyo-knowledge` (3) → `xl1-knowledge` (4) → `xl1-data-patterns` (5) → `xl1-patterns` (6) → `xl1-dapp-kit` (7) → `xl1-testing` (8) → `xl1-scaffold` (9) → `xl1-build` (10).

- **Builds on:** [xl1-data-patterns](../xl1-data-patterns/SKILL.md) (5) — chain data indexing, the inscription substrate, the Statement Graph and Event Kit wakes, which several patterns here build on; [xl1-knowledge](../xl1-knowledge/SKILL.md) (4) — chain data model, datalakes, gateway (generic, browser, and Node); [xyo-knowledge](../xyo-knowledge/SKILL.md) (3) — payloads, bound witnesses, modules, identity; `xy-toolchain` and `xy-development` from [ariestools-skills](https://github.com/ariestools/ariestools-skills) (1–2) — build tooling, ESLint, TypeScript config, Vitest; coding conventions, Git, testing, workflow
- **Hands off to:** [xl1-dapp-kit](../xl1-dapp-kit/SKILL.md) (7) — when adopting `@xyo-network/dapp-kit*` (headless runtime, application ports, effect journals and recovery, hosting); [xl1-testing](../xl1-testing/SKILL.md) (8) — to verify the work (headless testnet, local chain, browser mode) and to walk the dApp Definition of Done before reporting it complete; [xl1-scaffold](../xl1-scaffold/SKILL.md) (9) — when starting a new XL1 project; [xl1-build](../xl1-build/SKILL.md) (10) — when the build request is still vague

## Payload schema and hash prerequisites

Before adapting a recipe, read [Payload Schema Evolution and Identity](../xyo-knowledge/payload-schema-evolution.md): stable ASCII schema names, explicit version/shape support, frozen definitions with deliberate closure, and root hashes for new application references/commitments. Existing protocol-specific data-hash algorithms remain contracts; their documented exceptions do not make data hashes the default for new applications.

## Table of Contents

### [Architecture principles](architecture-principles.md)
**Read first when designing or reviewing any XL1 dApp whose state matters to more than one party** (games, markets, auctions, registries, leaderboards), with or without dapp-kit. Seven principles (the dApp is an engine and every interface a client; state is anchored evidence; a written protocol; the house as a bound protocol role; load from indexes, not replay; constant-cost indexes; cheaply verifiable index answers), worker authority and coordination, cross-cutting rules, a trust table and review questions. When assigning worker roles or choosing work discovery, concurrency, recovery or coordination, also consult the cross-cutting [ariestools-architecture](https://github.com/ariestools/ariestools-skills/blob/main/skills/ariestools-architecture/SKILL.md) skill when it is installed; availability and the XL1-specific application are explained in [Worker authority and coordination](architecture-principles.md#worker-authority-and-coordination).

### [Browser UX](browser-ux.md)
**REQUIRED reading for any dApp with a UI** — which is nearly all of them. Covers wallet connection lifecycle (`ConnectAccountsStack` and its slot props), lifting the granted accounts into app state with `onAccountsChanged` (not the compatibility `onAccountConnected`), the `useConnectAccount` singleton pitfall, capability-aware components (a granted account plus a write-capable runner), dApp UI structure, and display conventions (hash/address clamping, copy-to-clipboard). The UX layer that sits on top of [Browser Gateway](../xl1-knowledge/gateway-browser.md) construction. Skip only if the work is genuinely UI-less (a pure indexer service or a CLI).

### [Wallet](wallet.md)
Read when a dApp needs to request permissions from the XL1 browser wallet beyond what `ConnectAccountsStack` handles by default — or when you are tempted to ask for "datalake permissions" and need to know why that is the wrong path. Documents the five registered RPC permissions: the two publicly supported account methods, which share one grant (request `xyoWallet_getAccounts`; it covers `xyoSigner_address`), the experimental auto-sign permission on `xyoSigner_sign`, and the hard rule against `xyoDataLakes_*` (internal-only, including the SDK's `DataLake*` components). Also the SDK hooks (`useGrantedAccounts`, `RequestPermissionsButton`, `usePermissions`) for going below `ConnectAccountsStack`.

### [Browser ↔ Service Wiring](browser-service-wiring.md)
**REQUIRED reading whenever the dApp has both a React app and a companion HTTP service** (the default monorepo flow). Names the prescriptive port pair (`:3000` app, `:3001` service), the `/api/*` base-path convention, the Vite dev proxy that keeps everything same-origin, and the prod single-domain reverse-proxy story. Same-origin by default means **no CORS middleware** on the service. The escape hatch for genuinely cross-origin layouts is documented but treated as an exception. Skip only when there is no service (a pure read-only React app or a service-only project with no UI).

### Chain data patterns (in xl1-data-patterns)
Indexing, the inscription substrate, the Statement Graph and Event Kit wakes live in [xl1-data-patterns](../xl1-data-patterns/SKILL.md). Read [Chain Data Indexing — Protocol](../xl1-data-patterns/chain-data-indexing-protocol.md) before any pattern that reads application data from the chain, and [Inscription Substrate](../xl1-data-patterns/inscription-substrate.md) before Fungible Tokens.

### [Commit-Reveal Primitive](commit-reveal.md)
Read when building any feature where multiple parties make simultaneous decisions and seeing another's choice first would be unfair. Covers the two-phase commit-reveal workflow, schema design for commits and reveals, on-chain recording, hash verification, and timeout handling.

### [In-Page Data Lakes](in-page-datalakes.md)
Read when your React dApp needs read-only access to chain data without requiring a wallet connection. Covers the in-page gateway architecture (public reads through `gateways.inPageGateway`, since `defaultGateway` is the wallet's whenever it is installed), querying datalakes from React components, and combining read-only access with wallet-gated writes.

### [Commit-Reveal Prediction Markets](commit-reveal-prediction-markets.md)
Read when building a game, prediction market, or any application with a stake-commit-reveal-settle lifecycle. This is a composite pattern that combines commit-reveal, chain data indexing, and in-page datalakes into a complete recipe. Uses `nbf`/`exp` validity windows, configured `outcomeAuthorities`, lean settlement payloads, and `$sources` linkage between phases.

### [Atomic Exchange](atomic-exchange.md)
Read when two or more parties need to exchange assets atomically — neither side gets what they want unless every side has irrevocably committed. The dApp-shaped projection of the XYO/XNS escrow flow: multi-party paired secrets, multi-signer BoundWitnesses, configurable authority lists for appraisals and receipts, lean outcome payloads, and the strict rule that missing reveals prevent settlement (rather than forfeiting). Composes commit-reveal as a *gating mechanism for asset release* rather than a hidden-choice protocol.

### [Fungible Tokens (XRC-20)](fungible-tokens.md)
Read when building a fungible token on XL1 in the style of Bitcoin's BRC-20 — open ticker registration, capped mints, address-to-address transfers, off-chain ledger from on-chain events. Layered directly on the inscription substrate. Covers deploy/mint/transfer schemas, the dual-pass indexer, canonical ordering rules, and the deliberate divergence from BRC-20's two-step transfer.

### [dApp Definition of Done](../xl1-testing/dapp-checklist.md) (in xl1-testing)
**REQUIRED before reporting any XL1 dApp work as complete** — the completion gate for every pattern above is owned by [xl1-testing](../xl1-testing/SKILL.md) (Layer 8); walk it and report pass/fail per relevant section.
