# Shared Test Vectors (XL1)

Authoritative, deterministic JSON test vectors for **XL1 Chain Protocol**, **XL1 JSON-RPC clients**, and the **XL1 Browser Wallet Interface** are published as static files with SHA-256 manifests.

- **Primary domain:** `https://vectors.protocol.xl1.network` (`/manifest.json` rewrites to `/vectors/xl1-protocol/manifest.json`)
- **Root catalog (all groups):** `https://vectors.protocol.xl1.network/vectors/manifest.json`
- **Source repository:** [`XYOracleNetwork/web-vectors.protocol-astro`](https://github.com/XYOracleNetwork/web-vectors.protocol-astro)
- **CORS:** Every `/vectors/**/*.json` file is served statically with `Access-Control-Allow-Origin: *`.

For the underlying XYO Protocol 2.0 and `xyo-client` vectors (accounts, HD/ML-DSA-65 wallets, canonical JSON payload hashing, BoundWitnesses, sequences, HURI, Archivist pagination), see [Shared Test Vectors (XYO)](../xyo-knowledge/vectors.md).

---

## `xl1-protocol` (Chain Primitives)

Group manifest: `https://vectors.protocol.xl1.network/vectors/xl1-protocol/manifest.json`

| File | Contents |
|---|---|
| `amounts.json` | 13 XL1 denomination conversions (`AttoXL1` through `XL1`), `ShiftedBigInt` short/full formatting rules, and string parsing edge cases (decimal and explicitly prefixed hex, plus negative-input rejections) |
| `transactions-and-blocks.json` | Deterministic `TransactionBoundWitness` (`HydratedTransaction` wire 2-tuple, bare-hex fees, `elevate\|<hash>` script), `BlockBoundWitness` (`HydratedBlock` wire 2-tuple), `XL1BlockRange` key round-trips (`start\|end`) and invalid key rejections, and `StepSizes` constants |

---

## `xl1-client` (JSON-RPC Wire Contract)

Group manifest: `https://vectors.protocol.xl1.network/vectors/xl1-client/manifest.json`

| File | Contents |
|---|---|
| `rpc-methods.json` | JSON-RPC 2.0 error codes and request/notification/batch envelopes, qualified hex account balance strings including `> 2^53` arbitrary precision, and SDK `schema_profiles` vs the 78-entry `standard_rpc_methods` compatibility catalog |

Key wire rules captured in `rpc-methods.json`:
- **Qualified account balances use unsigned hexadecimal**, including digit-only strings: `"10"` on the wire means `16` atto (`qualified_account_balances` pairs each `wire_atto` with `decimal_atto`). Standalone amount parsing uses decimal or explicitly prefixed hex.
- **`schema_profiles`** partitions the pinned JavaScript `AllRpcSchemas` keys into `network`, `wallet`, `xyo` (viewer/runner), and `unqualified`, keeping legacy aliases (such as `transactionViewer_transactionByHash`) in `compatibility_only`. Prefer `transactionViewer_byHash` for transaction lookup (or `xyoViewer_transactionByHash` on the JS viewer).
- **App code still never calls raw RPC methods.** These vectors exist to verify SDKs, wallets, and transport implementations — dApps and services go through the SDK gateway as required in [Gateway — Never Issue Raw RPC Calls](gateway.md#never-issue-raw-rpc-calls).

---

## `xl1-browser` (Browser Wallet Interface)

Group manifest: `https://vectors.protocol.xl1.network/vectors/xl1-browser/manifest.json`

Reference implementation: [`@xyo-network/wallet-xl1-chrome`](https://github.com/XYOracleNetwork/wallet-xl1-chrome). Native mobile wallets (iOS `WKWebView` and Android `WebView`) and browser-wallet integrations verify dApp compatibility against this group.

| File | Contents |
|---|---|
| `page-global.json` | `globalThis.xyo` pre-init (`UninitializedXyoGlobal`) and post-init (`XyoGlobal`) guards, `XyoClient` / `walletAuthentication` surfaces, custom `window` events (`xyo:plugin-ready`, `xyo:wallet-authentication-changed`), `getXyoClient` / `useClientFromWallet` discovery transitions, canonical `NetworkBootstrap` (`mainnet`, `sequence`, `local`), `WalletSigningCapabilitiesV1`, and `WalletProviderPageBootstrap` validation |
| `message-transport.json` | `window.postMessage` `SessionMessageEnvelope` framing, single-element JSON-RPC result array wrapping (`result: [value]`), `destination` routing (`""` wallet-local vs `<networkId>` gateway/passthrough), canonical invoking-origin authority, `providerSystemIdentity` checks (`4900`), legacy `xyoSigner_signTransaction` → `xyoSigner_sign` normalization, and `WalletProviderRpcError` / `XyoCoSignSelfPaymentRpcError` envelopes |
| `signer-and-jwt.json` | Complete browser wallet RPC catalog, active-signer narrowing (`xyoSigner_address` scalar vs `xyoWallet_getAccounts` array), `xyoSigner_sign` transaction vs standalone BoundWitness evidence routing and signatures, `xyoRunner_broadcastTransaction`, sponsored co-signing (`xyoSigner_coSign`, Signing Pool W-3) with all `findCoSigningViolation` cases and self-payment refusal, and detached ES256K JWT policy/scopes/300s TTL, signed JWT vector, SHA-256 digest, and `xyoWallet_isJwtActive` |
| `wallet-signing.json` | Retained sign-only `xyoWalletSigning_*` wire vectors (`receipt-v1` and legacy 1-arg modes), deterministic `network.xyo.wallet.signing-receipt.v1` reviewed-header/preimage/digest/signature vector with positive and tampered verification cases, canonical request digest, all 6 durable outcome states (`absent`, `pending`, `not-attempted`, `unknown`, `signed`, `unverified`), and retention limits |
| `permissions-and-datalakes.json` | EIP-2255 `xyoPermissions_*` RPC vectors, registered permission/caveat profiles (SDK vs wallet-extension caveats), `dataLakeAccess` `lakeId` redaction on `getPermissions`, auto-sign limits/denylist/wildcards/rolling-window count evaluation, and `xyoDataLakes_*` (`list`, `get`, `insert`, `requestAccess`) proxy contracts |

### Cross-platform notes for Chrome, iOS, and Android wallets

- **Platform scope tagging.** Chrome-extension-only handoff artifacts (`xyo:plugin-initialized`, `document.documentElement.dataset.xyoWallet*`, and the `xyo:wallet-provider-system:v1` extension port) are explicitly labeled `chrome-extension-only` in `page-global.json`; iOS `WKWebView` and Android `WebView` wallets inject `globalThis.xyo` directly at document start and do not need to emulate Chrome content-script handoffs.
- **Origin authority.** Every wallet backend MUST derive the invoking origin from trusted host metadata (Chrome `sender.origin`, iOS `WKScriptMessage.frameInfo.securityOrigin`, Android WebView frame origin), never from page-supplied JSON parameters.
- **Single-element result wrapping.** When hosting the shared `PostMessageRpcTransport`, `WalletRpcEngine` wraps every handler return value `v` as `result: [v]` (so `xyoSigner_address` returns `["<addr>"]` while `xyoWallet_getAccounts` returns `[["<addr>"]]`) and `PostMessageRpcTransport` peels `response.result[0]`. Non-array results MUST reject without echoing envelope contents.
- **Co-sign self-payment error.** When the user chooses to pay the fee themselves during `xyoSigner_coSign`, return `XyoCoSignSelfPaymentRpcError` (`code: 4001`, `data: { reason: "self-payment" }`) without replacing `data` with the request or leaking popup-only fields.
- **Secret and internal ID redaction.** `xyoPermissions_getPermissions` MUST redact wallet-internal `lakeId` from `dataLakeAccess` caveats (exposing only `perOriginId` and optional `narrowedSchemas`), and `xyoDataLakes_list` MUST omit internal IDs, endpoints, user labels, and access tokens. (For dApps, `xyoDataLakes_*` remains internal-only — dApps talk to datalakes directly over HTTP.)

---

## Local Fetch & Verification Pattern

Fetch the group manifest, verify every file's SHA-256 digest before parsing, and cache files locally (e.g., `.cache/xl1-test-vectors/`) for offline runs:

```sh
mkdir -p .cache/xl1-test-vectors
curl -fsSL https://vectors.protocol.xl1.network/vectors/xl1-browser/manifest.json \
  -o .cache/xl1-test-vectors/xl1-browser-manifest.json
curl -fsSL https://vectors.protocol.xl1.network/vectors/xl1-browser/wallet-signing.json \
  -o .cache/xl1-test-vectors/wallet-signing.json
```

---

## Cross-References

- [Shared Test Vectors (XYO)](../xyo-knowledge/vectors.md) — `xyo-protocol`, `xyo-client`, and `compat/jsCompatVectors.json`
- [XL1 Chain](chain.md) — `BlockBoundWitness`, `TransactionBoundWitness`, fees, and validity intervals
- [Browser Gateway](gateway-browser.md) — `@xyo-network/xl1-browser-system`, the XL1 browser wallet, and React gateway providers
- [Development on XL1](development.md) — Zod-first schemas, Viewer/Runner architecture, and package barrels
