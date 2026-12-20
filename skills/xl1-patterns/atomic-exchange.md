# Atomic Exchange

Read this pattern when two or more parties need to exchange assets (or a payment for an asset) **atomically** — neither side gets what they want unless every side has irreversibly committed. Classic examples: an asset-for-payment purchase, a swap of two on-chain artifacts, a multi-signer release of a held resource.

This is the dApp-shaped projection of the multi-party escrow flow used in the XYO/XNS registrar (`network.xyo.escrow.terms` / `network.xyo.escrow.outcome`, with their validators, in `@xyo-network/payload-plugins/payment`). The full escrow flow uses a server-side [Sentinel](../xyo-knowledge/modules.md) module as its escrow agent to mediate; this pattern shows how to achieve the same atomic-exchange guarantees on XL1 with the chain as the only integration point.

**Builds on:**
- [Commit-Reveal Primitive](commit-reveal.md) — each party's secret commit is one half of the proof
- [Protocol Primitives — Multi-Signer BoundWitnesses](../xyo-knowledge/primitives.md#multi-signer-co-witnessed-boundwitnesses) — joint signatures and authority verification
- [Chain Data Indexing](../xl1-data-patterns/chain-data-indexing-protocol.md) — schema-based reads of exchange state
- [Browser Gateway](../xl1-knowledge/gateway-browser.md) — `addPayloadsToChain` for transaction submission via the wallet

---

The SDK exchange terms/secrets use prescribed **data-hash** commitments. Preserve this shipped protocol contract and use its `is…`/`as…`/`to…` guards — the SDK ships no exchange builders or validators, so build with `PayloadBuilder` and run the [Validation Gates](#validation-gates) yourself. New independent application commitments default to root hashes; an exchange migration needs coordinated compatibility and replay handling. See [Payload Schema Evolution and Identity](../xyo-knowledge/payload-schema-evolution.md).

## Why a separate pattern

Commit-reveal alone gives **fairness** for symmetric games (RPS, sealed-bid auctions): the loser of the protocol simply forfeits and the winner takes their share.

Atomic exchange is different. The setup is asymmetric — *one side has an asset, the other side has payment* — and "you forfeit, I take all" is exactly the failure mode it must prevent. If the buyer commits but the seller never signs, the buyer's payment must not be released. If the seller commits but the buyer never reveals, the asset must remain with the seller.

The structural rule: **settlement only proceeds when every required party has signed their secret reveal.** Missing reveals do not forfeit; they prevent settlement entirely.

---

## Concepts

### Terms

A single immutable payload (`ExchangeTerms`) declaring:
- The set of parties involved (one or more addresses per party)
- The hashed secret each party will reveal at settlement
- The asset(s) being exchanged
- The authority addresses authorized to sign appraisals, receipts, or outcomes
- The validity window (`nbf`/`exp`)

Both (or all) parties co-sign the terms in a single `BoundWitnessBuilder().signers([...]).payload(terms)` call — see [Multi-Signer BoundWitnesses](../xyo-knowledge/primitives.md#multi-signer-co-witnessed-boundwitnesses). The co-signed terms BW is the entry point of the exchange.

The `.signers([...])` examples in this pattern assume every key is in one process. Parties in separate processes reserve each other's slots with `.participant(s)` and each fill their own with `cosignBoundWitness` — see [Parties in separate processes](../xyo-knowledge/primitives.md#parties-in-separate-processes-sequential-cosigning).

### Party secrets

Each party generates a random secret payload, hashes it, and that hash is recorded in `ExchangeTerms`. The plaintext secret is held privately until settlement. At settlement, the party reveals their secret and **all of that party's listed addresses must co-sign the reveal** — proving the party has irrevocably committed to releasing their side of the exchange.

This is the same shape as commit-reveal, but used as a *gating mechanism for asset release* rather than a hidden-choice protocol. The secret's content is irrelevant — its *signed reveal* is the proof.

### Authorities

Some exchanges depend on third-party attestations:
- **Appraisal authority** signs a price/value claim on the asset
- **Payment authority** signs a receipt confirming payment was received
- **Outcome authority** signs the final outcome (analogous to the `outcomeAuthorities` in [prediction markets](commit-reveal-prediction-markets.md#phase-1-create-market))

Each attestation's BW must pass `BoundWitnessValidator.validate()` (its signatures verify) and list a signer from the configured, non-empty authority list (`addressesContainsAny(bw, terms.<...>Authorities)`) — any one signer in the list suffices. `addressesContainsAll` / `addressesContainsAny` check membership in `addresses` only, never the signatures, and both return `true` for an empty list; see [Verifying multi-signer witnesses](../xyo-knowledge/primitives.md#verifying-multi-signer-witnesses).

### Outcome

A lean payload — just `{ outcome: 'fulfilled' | 'rejected', terms: <hash> }` — wrapped in a BW co-signed by every required party. The supporting evidence (the secret reveals, the authority attestations) lives as co-payloads in the same BW. See the same lean-outcome shape used in [prediction markets settlement](commit-reveal-prediction-markets.md#phase-4-settle).

---

## Schema Design

The `network.xyo.exchange.*` namespace is a canonical XYO Foundation–blessed protocol. Import the types from the SDK rather than redefining; these schema names are reserved to the XYO Foundation, while application schemas you author on top belong under your own `com.<your-org>.<app>.*` namespace (see [Schema Naming](../xyo-knowledge/best-practices.md#schema-naming)).

```ts
import {
  ExchangeTerms, ExchangeTermsSchema, isExchangeTerms, asExchangeTerms,
  PartySecretReveal, PartySecretRevealSchema, isPartySecretReveal, asPartySecretReveal,
  ExchangeOutcome, ExchangeOutcomeSchema, isExchangeOutcome, asExchangeOutcome,
} from '@xyo-network/xl1-sdk'
```

### Party-secret commitment

`network.xyo.exchange.party.secret`. The hash of this payload is recorded in `ExchangeTerms.partySecrets`; at settlement the party reveals it co-signed by every address in their party set. Fields:

- `nonce` (string) — random opaque value. The bytes don't matter; what matters is that the party signed them.

### Exchange terms

`network.xyo.exchange.terms`. The entry-point declaration co-signed by every required party. Fields:

- `exchangeId` (string) — stable identifier for this exchange
- `parties` (`XyoAddress[][]`) — at least two parties, each a *set* of addresses (most parties have one wallet, but a multi-sig org might have several). All addresses in the set must co-sign the party's secret reveal at settlement.
- `partySecrets` (`Hash[]`) — one entry per party; the data hash of that party's `PartySecretReveal`
- `assets` (`Hash[]`) — hashes of the asset payload(s) being exchanged
- `appraisalAuthorities`, `paymentAuthorities` (optional `XyoAddress[]`) — addresses whose signature on appraisal / receipt payloads is accepted
- `nbf`, `exp` (`XL1BlockNumber`) — settlement validity window, spread from `BlockDurationZod.shape` so consumers can reuse the same window-state checks as `TransactionBoundWitness`

### Lean outcome

`network.xyo.exchange.outcome`. The settlement record co-signed by every required party, with reveals and authority attestations carried as co-payloads in the same BoundWitness. Fields:

- `terms` (`Hash`) — hash of the `ExchangeTerms` payload this outcome settles
- `outcome` (`'fulfilled' | 'rejected'`)

---

## Validation Gates

Three gates, each with a single responsibility. The settlement gate re-runs the entry gate; never trust that the caller already validated upstream.

| Gate | Runs at | Checks |
|------|---------|--------|
| **Entry** | Before signing `ExchangeTerms` | `parties.length >= 2`; `partySecrets.length === parties.length`; `assets.length >= 1`; valid `nbf`/`exp`; current block ∈ `[nbf, exp)` |
| **Authority** | Before counting an appraisal/receipt | The authority payload's wrapping BW passes `BoundWitnessValidator.validate()` and lists an address from the relevant non-empty `*Authorities` list (`addressesContainsAny`) |
| **Settlement** | Before signing `ExchangeOutcome` | Re-run entry gate; for every party `i`, locate a BW that passes `BoundWitnessValidator.validate()` where (a) all addresses in `parties[i]` are signers (`addressesContainsAll`), and (b) the BW's payloads include the secret whose data hash equals `partySecrets[i]`; `current < exp` |

---

## Lifecycle

```
PROPOSE ──► COUNTERSIGN ──► AUTHORITY ATTEST (optional) ──► REVEAL & SETTLE
   │             │                    │                            │
   ▼             ▼                    ▼                            ▼
 Party A      Party B            Appraisers /              All parties co-sign
 drafts       co-signs           Payment provider          their secret reveals;
 terms        terms BW           sign attestations         Outcome BW emitted
```

### Phase 1: Propose

Party A drafts `ExchangeTerms` with their `partySecrets[A]` filled in (the hash of their generated nonce). The other parties' entries are placeholders the counterparty will fill. Party A signs the draft terms in a single-signer BW and shares it off-chain (link, QR, message).

### Phase 2: Counter-sign

Party B verifies the terms, generates their own party secret, fills in `partySecrets[B]`, and emits a **co-signed** BW:

```ts
import { BoundWitnessBuilder } from '@xyo-network/sdk'

const [termsBw, payloads] = await new BoundWitnessBuilder()
  .signers([accountA, accountB])
  .payload(termsWithBothSecrets)
  .build()
```

This is the canonical "exchange opened" event. `BoundWitnessValidator.validate()` followed by `addressesContainsAll(termsBw, [...partyAAddresses, ...partyBAddresses])` is the entry-gate check any consumer can run on this BW.

### Phase 3: Authority attestation (optional)

If the exchange depends on appraisals or payment receipts, the relevant authority signs a payload referencing the terms by hash and is included in the supporting evidence. The Exchange model ships no appraisal or receipt schema — name your own attestation schemas under your application namespace (e.g. `com.<your-org>.<app>.appraisal`, `com.<your-org>.<app>.receipt`), never under the reserved `network.xyo.*` (see [Schema Naming](../xyo-knowledge/best-practices.md#schema-naming)).

The authority gate validates each attestation: `attestationBw` must pass `BoundWitnessValidator.validate()`, then `addressesContainsAny(attestationBw, terms.appraisalAuthorities)` (or `paymentAuthorities`). Any one address in the list suffices; an empty list must count as "no authority", never as a pass.

### Phase 4: Reveal and settle

Each party reveals their secret. Crucially, the reveal must be **co-signed by all addresses in that party's set** — so a multi-sig party cannot have one signer release the secret unilaterally:

```ts
// Each party emits one of these (they can be in the same BW or separate BWs)
const [revealBw, revealPayloads] = await new BoundWitnessBuilder()
  .signers(partyAAccounts)         // all addresses in parties[A]
  .payload(partyASecretReveal)     // dataHash matches terms.partySecrets[A]
  .build()
```

Once every party's reveal BW exists, any party (or an indexer) can emit the settlement:

```ts
const outcome = new PayloadBuilder<ExchangeOutcome>({ schema: ExchangeOutcomeSchema })
  .fields({ terms: termsHash, outcome: 'fulfilled' })
  .meta({ $sources: [termsHash] })
  .build()

const [settlementBw, settlementPayloads] = await new BoundWitnessBuilder()
  .signers([...allPartyAccounts])
  .payloads([
    outcome,
    ...partySecretReveals,         // co-payloads: the actual revealed secrets
    ...authorityAttestations,      // co-payloads: appraisals, receipts
  ])
  .build()

await datalakeRunner.insert([settlementBw, ...settlementPayloads])
await gateway.addPayloadsToChain([], [settlementBw, ...settlementPayloads])
```

### Rejection

If `current >= exp` and not every party has revealed, the exchange is implicitly rejected — no settlement BW will ever validate. Any party may explicitly emit a `rejected` outcome (signed only by themselves) to mark the exchange closed for indexer convenience, but the absence of a `fulfilled` outcome before `exp` is sufficient evidence that the exchange did not happen.

---

## Verifying an Exchange

A consumer (an indexer, a UI, a counter-party) walks the audit DAG:

```ts
import {
  addressesContainsAll, addressesContainsAny, BoundWitnessValidator, PayloadBuilder,
} from '@xyo-network/sdk'

async function hasValidSignatures(bw: BoundWitness): Promise<boolean> {
  const errors = await new BoundWitnessValidator(bw).validate()
  return errors.length === 0
}

async function isExchangeFulfilled(
  outcome: ExchangeOutcome,
  outcomeBw: BoundWitness,
  // The outcome BW's co-payloads, fetched from the datalake by the hashes it lists
  outcomePayloads: Payload[],
  terms: ExchangeTerms,
  attestations: { bw: BoundWitness; payload: Payload }[],
): Promise<boolean> {
  if (outcome.outcome !== 'fulfilled') return false
  if (outcome.terms !== await PayloadBuilder.dataHash(terms)) return false

  // addressesContainsAll only checks membership — verify the signatures first
  if (!await hasValidSignatures(outcomeBw)) return false

  // Every party must have signed the outcome BW
  for (const party of terms.parties) {
    if (!addressesContainsAll(outcomeBw, party)) return false
  }

  // Every party's secret must be a co-payload in the outcome BW (settlement bundles
  // the reveals — see Phase 4). partySecrets are data hashes, but payload_hashes are
  // root hashes, which differ once a reveal carries `$` meta: keep the co-payloads
  // whose root hash the BW lists, then compare their data hashes.
  const bundled = (await PayloadBuilder.hashPairs(outcomePayloads))
    .filter(([, hash]) => outcomeBw.payload_hashes.includes(hash))
    .map(([payload]) => payload)
  const bundledDataHashes = await PayloadBuilder.dataHashes(bundled)
  for (const secretHash of terms.partySecrets) {
    if (!bundledDataHashes.includes(secretHash)) return false
  }

  // Authority attestations, if required, must be signed by an authority of the right kind
  // (the length guard matters: addressesContainsAny returns true for an empty list)
  if (terms.appraisalAuthorities?.length) {
    const authorities = terms.appraisalAuthorities
    let isAttested = false
    for (const a of attestations.filter(a => isAppraisal(a.payload))) {
      if (await hasValidSignatures(a.bw) && addressesContainsAny(a.bw, authorities)) {
        isAttested = true
        break
      }
    }
    if (!isAttested) return false
  }

  return true
}
```

The check is local and deterministic — every input is on-chain (or in the datalake referenced by on-chain hash). No trusted third party needed at verification time.

---

## Atomic-exchange vs. symmetric commit-reveal

| | **Symmetric commit-reveal** ([prediction markets](commit-reveal-prediction-markets.md)) | **Atomic exchange** (this pattern) |
|---|---|---|
| What is committed | A hidden *choice* (rock/paper/scissors, a bid) | A *party secret* gating asset release |
| Failure mode | Missing reveal → forfeit; opponent wins | Missing reveal → no settlement; nobody gets anything |
| Settlement requires | The outcome value + verified reveals | All parties' co-signed reveals + (optional) authority attestations |
| Authority shape | One address signs the outcome value | Per-purpose lists (appraisal, payment, outcome) |
| BW signer cardinality | One participant per phase | Multi-signer BWs throughout |

If a project oscillates between these (e.g. "swap if fair, otherwise game"), pick one shape and commit to it. Mixing them produces brittle gates.

---

## Anti-patterns

| Anti-pattern | Why it fails | Do this instead |
|---|---|---|
| Treating a missing reveal as forfeit (releasing the asset to the revealer) | Inverts the safety property of atomic exchange — turns it into "first to commit wins" | Settlement requires *all* reveals; missing reveal → exchange does not settle |
| Storing the party-secret plaintext in `ExchangeTerms` | Anyone can pre-compute the reveal; settlement is no longer gated on the party | Store only `dataHash(secretPayload)`; reveal at settlement time |
| Letting one address from a multi-sig party reveal alone | Defeats the multi-sig requirement | Use `addressesContainsAll` against the full party set; require co-signed reveal BWs |
| Using `addressesContainsAny` for party reveals | A single party member can release the secret unilaterally | Use `addressesContainsAll` for parties; reserve `addressesContainsAny` for authority lists |
| Treating `addressesContainsAll` / `addressesContainsAny` as signature checks | They test membership in `addresses` only — a BW with a `null` or forged signature slot passes, and an empty list always passes | Run `BoundWitnessValidator.validate()` on the BW first; treat an empty authority list as "no authority" |
| Embedding winners/asset-recipients inside `ExchangeOutcome` | Authority gains discretion to omit a party | Keep the outcome lean (`fulfilled` / `rejected`); recipients are derivable from `parties` and `assets` |
| Skipping the entry-gate re-run inside the settlement gate | Caller-supplied state may have drifted; bypasses validation | Always re-run the entry gate inside the settlement gate |
