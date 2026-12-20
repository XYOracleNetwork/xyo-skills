---
name: xl1-data-patterns
description: Prescriptive patterns for XL1 chain data. Covers chain data indexing (the protocol rules, browser-side reads and long-running indexer services), the inscription substrate for owned, transferable on-chain artifacts, Statement Graph relationship claims, and Event Kit authenticated wake delivery. Activates when retrieving, filtering or watching application data on XL1, building an indexer service, designing ownable artifacts or a substrate for token protocols, recording signed relationship graphs (bindings, grants, approvals, membership), or waking a sleepable host with wallet-JWT wakes. (Application patterns built on this data, such as commit-reveal, prediction markets, atomic exchange, fungible tokens and wallet UX, live in the xl1-patterns skill.)
metadata:
  version: 1.1.53 # x-release-please-version
  layer: 5
---

# XL1 Data Patterns

This skill provides prescriptive patterns for the data XL1 applications read and build on: indexing application data from the chain, substrates that give on-chain records ownership and relationships, and authenticated wakes that tell a sleeping host that new data has arrived. The application patterns in xl1-patterns compose these.

**Rule ownership.** Entries below summarize rules that are stated in full in the linked file. The linked file is canonical: if a summary here and its file ever disagree, follow the file and flag the drift rather than reconciling silently.

**Skill identity.** This skill's version is exposed in this file's frontmatter under `metadata.version`. Whenever you present a plan, an acknowledgement, or a completion summary, state which skills informed it, formatted as `<skill-name> v<version>` — read the version from this file's frontmatter, never from an example. When multiple skills from this plugin are active, each may be listed.

## Skill layers

This is **Layer 5** of the XYO skill stack: `xy-development` (1) → `xy-toolchain` (2) → `xyo-knowledge` (3) → `xl1-knowledge` (4) → `xl1-data-patterns` (5) → `xl1-patterns` (6) → `xl1-dapp-kit` (7) → `xl1-testing` (8) → `xl1-scaffold` (9) → `xl1-build` (10).

- **Builds on:** [xl1-knowledge](../xl1-knowledge/SKILL.md) (4) — chain data model, datalakes, published indexes, gateway (generic, browser, and Node), FinalizedBlockStream; [xyo-knowledge](../xyo-knowledge/SKILL.md) (3) — payloads, bound witnesses, schemas, identity; `xy-toolchain` and `xy-development` from [ariestools-skills](https://github.com/ariestools/ariestools-skills) (1–2) — build tooling and coding conventions
- **Hands off to:** [xl1-patterns](../xl1-patterns/SKILL.md) (6) — the architecture principles every multi-party dApp follows, and the application patterns built on this data (commit-reveal, prediction markets, atomic exchange, fungible tokens, in-page datalakes, wallet and browser UX); [xl1-dapp-kit](../xl1-dapp-kit/SKILL.md) (7) — when the host is a dapp-kit runtime that turns wakes into application events; [xl1-testing](../xl1-testing/SKILL.md) (8) — to verify the work and to walk the dApp Definition of Done before reporting it complete

## Payload schema and hash prerequisites

Before adapting a recipe, read [Payload Schema Evolution and Identity](../xyo-knowledge/payload-schema-evolution.md): stable ASCII schema names, explicit version/shape support, frozen definitions with deliberate closure, and root hashes for new application references/commitments. Existing protocol-specific data-hash algorithms remain contracts; their documented exceptions do not make data hashes the default for new applications.

## Table of Contents

### Chain Data Indexing — by role

Split by role into protocol, client and service files. Read the protocol file first; then the role file matching what you're building.

#### [Chain Data Indexing — Protocol](chain-data-indexing-protocol.md)
Conceptual rules for retrieving, filtering, and watching application-specific chain data — schemas, anchoring choices (Path A/B/C), `Destination as Protocol` (sentinel addresses), schema lookup through the published payloads index on Mainnet and Sequence (in place of a block walk), the four scan strategies, and finalized-vs-latest semantics. Environment-agnostic; both clients and services rely on it.

#### [Chain Data Indexing — Client](chain-data-indexing-client.md)
Browser-side reads — but **only for ephemeral, single-user, trivial cases**. A `useChainData` hook recipe (your own code, not an SDK export) for polled reads, capability detection in components, and a sharp boundary on what does and does not belong in the browser. Anything multi-user, durable, or reorg-sensitive needs the service file instead.

#### [Chain Data Indexing — Service](chain-data-indexing-service.md)
Long-running indexer service. Process model (sync/persist/serve loops), state persistence and atomic checkpoints, restart-resume semantics, exposing results via HTTP API, signer indexers and durable submission, deployment shape (process supervision, single-instance, `/api/healthz`, network from env).

### [Inscription Substrate](inscription-substrate.md)
Read when your application needs persistent, transferable, owned objects on XL1 — the equivalent of Bitcoin's Ordinals. Covers the artifact-vs-event split, content-addressed inscription IDs, single-step signed transfers, finalization-only indexer replay, and ownership ledger derivation. The substrate that higher-layer protocols compose on top of, such as fungible tokens (in xl1-patterns), collections and recursive content.

### [Statement Graph](statement-graph.md)
Read when you need a replayable, source-attributed relationship / assertion graph on XL1 (bindings, grants, approvals, membership). Closed lifecycle (one `network.xyo.statement.claim` carrying `{ source, subject, hashes }`) + open product vocabulary; fold 4 has no revoke verb and requires every claimed object in the claim's own transaction. Peer of inscription substrate — not for NFT-like custody.

### [Authenticated Wake Delivery](authenticated-wake-delivery.md)
Read when a sleepable indexer/host must be woken by wallet-JWT publishers authorized by a Statement Graph grant plus an active D-005 handshake subscription — not HMAC webhooks. Event Kit 2.2.x (Node ≥ 26): finalized XL1 / finalized Ethereum / UTC-interval sources, explicit `durable` / `best-effort` delivery, active-source admission, `wakeId` vs `jti`, and WakeQueue leases. Wakes schedule work; they are not chain truth.

### [dApp Definition of Done](../xl1-testing/dapp-checklist.md) (in xl1-testing)
**REQUIRED before reporting any XL1 dApp work as complete** — the completion gate for every pattern above is owned by [xl1-testing](../xl1-testing/SKILL.md) (Layer 8); walk it and report pass/fail per relevant section.
