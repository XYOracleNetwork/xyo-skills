# Shared Test Vectors (XYO)

Authoritative, deterministic JSON test vectors for **XYO Protocol 2.0** and the `sdk-xyo-client-*` SDK family (JavaScript/TypeScript, Python, Go, Rust, Swift, Kotlin/Android, C/C++, and .NET) are published as static files with SHA-256 manifests.

- **Primary domain:** `https://vectors.protocol.xyo.network` (`/manifest.json` rewrites to `/vectors/xyo-protocol/manifest.json`)
- **Root catalog (all groups):** `https://vectors.protocol.xyo.network/vectors/manifest.json`
- **Source repository:** [`XYOracleNetwork/web-vectors.protocol-astro`](https://github.com/XYOracleNetwork/web-vectors.protocol-astro)
- **CORS:** Every `/vectors/**/*.json` file is served statically with `Access-Control-Allow-Origin: *`.

> XL1 chain, XL1 JSON-RPC client, and XL1 browser-wallet interface vectors (`xl1-protocol`, `xl1-client`, `xl1-browser`) are hosted alongside these under `https://vectors.protocol.xl1.network` in the same root manifest.

---

## Vector Groups

### `xyo-protocol`

Group manifest: `https://vectors.protocol.xyo.network/vectors/xyo-protocol/manifest.json`

| File | Contents |
|---|---|
| `accounts.json` | Classical secp256k1 key derivation, Keccak-256 20-byte addresses, deterministic RFC 6979 low-S 64-byte compact signatures, XYO Yellow Paper §8.1.1/§8.1.3 verification tuples, ES256K JWT token vector, and high-S malleability rejection (`invalid_signatures`) |
| `wallets.json` | BIP-39 mnemonic seed derivation, BIP-32/BIP-44 hierarchical derivation paths, compressed/uncompressed public keys, and official BIP-32 Test Vector 1 `xprv`/`xpub` cases |
| `post-quantum.json` | NIST FIPS 204 ACVP ML-DSA-65 deterministic keygen, Bech32m `qm65` quant address encoding/decoding, BIP-85 HMAC-SHA512 entropy vectors, and `QuantHDWallet` derivation addresses |
| `payloads.json` | 35 cross-SDK canonical JSON payload hashes (including ECMAScript `1e-6`/`1e-7` float boundaries), Yellow Paper §8.2.1 & §8.3.2 vectors, UTF-16 code-unit key ordering, `2^63` float and `-0.0`, and radix-1000 `$version` root-vs-data hash separation |
| `boundwitnesses.json` | Signed BoundWitness construction, multi-party signing, `root_hash` and `data_hash` verification, and the Yellow Paper §8.5 4-step chained sequence |
| `sequences-and-huri.json` | `LocalSequence` (32 hex) and `QualifiedSequence` (72 hex) encoding/ordering, `schema_syntax` vs `SchemaNameValidator` rules, and HURI parsing |

### `xyo-client`

Group manifest: `https://vectors.protocol.xyo.network/vectors/xyo-client/manifest.json`

| File | Contents |
|---|---|
| `module-queries.json` | 24 JavaScript core query schemas (`query_profiles.js_core`), 3 client extensions (`query_profiles.extensions`), legacy 27-entry `query_schemas` list, Archivist `next` cursor pagination semantics (`open`, `order`, `limit`), and deterministic multi-node test mnemonics |

### Legacy compatibility bundle (`compat`)

- Path: `/vectors/compat/jsCompatVectors.json`
- Unified legacy-compatible superset combining 5 accounts, 14 HD derivations, 35 payload hashes, 3 bound witnesses (with `root_hash`), and 13 XL1 amounts for incremental SDK migration.

---

## Conformance & Interpretation Rules

- **Verify integrity via manifests.** Fetch `manifest.json` (root or per-group), verify each file's SHA-256 digest before parsing, and cache files locally (e.g., `.cache/xyo-test-vectors/`) so repeated test runs work offline and fail immediately on corruption.
- **Canonical JSON & UTF-16 sorting.** `payloads.json` (`canonical_edge_cases`) requires UTF-16 code-unit key ordering (matching JavaScript `Array.prototype.sort()`) and ECMAScript number formatting (`1e-6` fixed vs `1e-7` exponential, `-0` serialized as `0`).
- **Negative and hash-only examples.**
  - `accounts.json` includes a high-S signature twin (`expected_valid: false`) that MUST be rejected by verification and normalized to low-S.
  - The legacy `ios-boundwitness-meta-epoch1` case in `payloads.json` is tagged `scope: "hash-only"` (`expected_signature_valid: false`): its historical signature does not match the declared address.
  - `sequences-and-huri.json` separates `schema_syntax` (`isSchema`, allows shorter names) from default `SchemaNameValidator` validation (requires at least three dot-separated segments).
- **Query profiles.** Use `query_profiles.js_core` for standard JavaScript SDK module query exports and negotiate `query_profiles.extensions` (`network.xyo.query.module.address.previous`, `.describe`, `.discover`) separately.

## Local Fetch & Verification Pattern

```sh
mkdir -p .cache/xyo-test-vectors
curl -fsSL https://vectors.protocol.xyo.network/vectors/xyo-protocol/manifest.json \
  -o .cache/xyo-test-vectors/xyo-protocol-manifest.json
curl -fsSL https://vectors.protocol.xyo.network/vectors/xyo-protocol/payloads.json \
  -o .cache/xyo-test-vectors/payloads.json
```

Compare `sha256sum` / `shasum -a 256` of each cached JSON file against the corresponding `sha256` field in `manifest.json` before running conformance assertions.

---

## Cross-References

- [Protocol Primitives](primitives.md) — payloads, bound witnesses, hashing, and Zod authoring rules
- [Payload Schema Evolution and Identity](payload-schema-evolution.md) — `$version`, root vs data hashes, and schema syntax
- [Identity & Signing](identity.md) — secp256k1 `Account`/`HDWallet`, `QuantAccount`/`QuantHDWallet`, and detached JWT signing
- [Module System](modules.md) — Archivist `next` pagination and module query schemas
