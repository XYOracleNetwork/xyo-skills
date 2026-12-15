# Unattended Sequence Testing (CLI wallet)

> Sub-doc of [xl1-testing](SKILL.md). Approach: an external, funded actor on the
> Sequence testnet driven through the standalone `xl1-wallet` CLI, unattended.

Set up an agent to run **unattended** tests against the XL1 **Sequence testnet**
using the standalone `xl1-wallet` CLI (`@xyo-network/wallet-xl1-cli`). The user
unlocks the test wallet for the run, so no interactive prompt blocks automation,
and the agent never handles the wallet password or the recovery phrase.

## ⛔ TESTNET ONLY — read first

This approach runs a **hot wallet**: while the wallet is unlocked for the run,
anything that runs as this user can move funds without a prompt. That is
acceptable **only** because the wallet holds nothing but valueless **Sequence
test tokens**.

- **Never** point this wallet, its password, or these unattended flows at
  `xl1-mainnet` or any wallet that holds real XL1.
- **Never** import a mainnet/recovery phrase that controls real funds into the
  test wallet home.
- Fund the test address **only** with Sequence test tokens, and keep the balance
  minimal (enough for gas + the amounts under test).
- If you are ever unsure which network is active, **stop and check** (see
  [Guardrail](#guardrail-verify-the-network-before-every-send)) before any `send`.

If the user asks to run this against mainnet or with real XL1, refuse and explain
that this approach is testnet-only by design.

## Who handles the secret

The wallet password and the recovery phrase belong to the user. The agent never
reads, generates, stores, or prints either one.

- **The user** chooses the password (a fresh one for this test wallet only, kept
  in their own password manager or CI secret store), creates the wallet, and
  unlocks it for each run. See [Unlocking a run](#unlocking-a-run-the-users-step).
- **The agent** only runs `xl1-wallet` commands with
  `ARIES_WALLET_NON_INTERACTIVE=1`. It does not look the password up anywhere on
  the machine (no OS keychain or credential-store lookups, no reading files,
  dotfiles, or shell history for it), never sets `ARIES_WALLET_PASSWORD` itself,
  and never writes a password or recovery phrase into files, scripts, logs, or
  commit messages.
- If a command fails with `Wallet is locked…`, the wallet is not unlocked for this
  run. **Stop and ask the user** to unlock it; do not try to find the password.
- If the user offers to paste the password or recovery phrase into the chat,
  decline and point them to [Unlocking a run](#unlocking-a-run-the-users-step).

## When to use this vs. headless testnet verification

- **This approach** — you need an external, funded **actor** on Sequence driven
  through the `xl1-wallet` CLI (fund an address, send real testnet transactions,
  broadcast signed tx files), running unattended over many invocations once the
  user has unlocked the wallet.
- **[Headless testnet verification](headless-testnet-verification.md)** — you need
  to verify a dApp's chain interactions **in-process** from a Node script using a
  funded test wallet's seed phrase and `GatewayBuilder.buildRunner()`. Lighter weight, no CLI.

They compose: use this approach to fund/operate a Sequence actor, and headless
testnet verification to assert program behavior.

## Prerequisites

- Node.js `>=26` (the `engines` floor declared by `@xyo-network/wallet-xl1-cli`).
- The `xl1-wallet` CLI, the command of the `@xyo-network/wallet-xl1-cli` npm
  package. Check for it with `xl1-wallet --help`. If it is missing, ask the user
  to install the package globally; do not install it for them.

- A place the user keeps the test wallet's password: their password manager, or
  their CI system's secret store for CI runs.

## How the CLI supports unattended runs

- **`ARIES_WALLET_NON_INTERACTIVE=1`** — refuses terminal password and
  recovery-phrase prompts, so a locked wallet fails fast (`Wallet is locked…`)
  instead of hanging an unattended run on a prompt. Private-key access then needs
  an unlocked session or `ARIES_WALLET_PASSWORD`. Set it on every unattended
  invocation.
- **`xl1-wallet unlock --ttl <seconds>`** — stores a short-lived encrypted session
  in the wallet home, so later commands against the same home run without the
  password until the TTL ends. `xl1-wallet lock` clears it.
- **`ARIES_WALLET_PASSWORD`** — when set and non-empty, every command uses it
  instead of prompting (first-time init and later unlocks alike). It is the
  user's to set, in the environment the run executes in; the agent never sets it.
- **`--password-fd 3`** — accepted by every command; reads the current password
  from inherited descriptor 3, ahead of `ARIES_WALLET_PASSWORD` and of
  `ARIES_WALLET_NON_INTERACTIVE=1`, which keeps it out of the process
  environment. Only descriptor 3 is accepted, read once and exactly as given (no
  newline stripped): bash/zsh process substitution with `printf %s` works, and a
  here-string fails because it adds a newline. It suits a wrapper the user writes
  around their own password source; the agent's flows below do not use it.
- **`XL1_WALLET_HOME`** — overrides the wallet storage directory (default
  `~/.xl1/wallet/cli`). Use a dedicated directory so the test wallet is isolated
  from any real wallet on the machine.
- Seed phrases are encrypted at rest under the wallet home; commands needing key
  access decrypt with the password or an unlocked session.

## One-time setup

Do this once per machine. Step 2 is the user's; the agent runs the rest.

**1. Choose an isolated wallet home.**

```sh
export XL1_WALLET_HOME="$HOME/.xl1/wallet/sequence-test"   # isolated from any real wallet
```

Keep `XL1_WALLET_HOME` exported (or re-export it) on **every** unattended run so
the CLI targets the test wallet, not the default home. The user's terminal must
use the same path.

**2. Ask the user to create the wallet in their own terminal.**

> Please create the Sequence test wallet in your own terminal:
>
> ```sh
> export XL1_WALLET_HOME="$HOME/.xl1/wallet/sequence-test"
> xl1-wallet create --label sequence-test
> ```
>
> When it asks for a password, use a new one for this test wallet only, and keep
> it in your password manager. `create` shows the recovery phrase once; don't
> paste it or the password into this chat. Then unlock the wallet so I can finish
> the setup: `xl1-wallet unlock --ttl 900`.

The first wallet in a home is auto-activated. If the home already contains a
wallet, a new one is not auto-activated — `xl1-wallet use <id>` selects it.

**3. Select Sequence and derive the root account.** Once the user has unlocked
the wallet:

```sh
export XL1_WALLET_HOME="$HOME/.xl1/wallet/sequence-test"
export ARIES_WALLET_NON_INTERACTIVE=1

xl1-wallet network use xl1-sequence            # select the Sequence testnet
xl1-wallet account derive 0 --label root       # derive the funding/root account (offset 0)
```

The `network use xl1-sequence` step is **mandatory**: a fresh wallet home's
active network is `xl1-mainnet`, and skipping the step points every later
`balance`/`send` at mainnet.

**4. Read the root address to fund.** Account **offset 0** is the address tests
send from and the one the user funds:

```sh
ROOT_ADDR="$(xl1-wallet account show 0 --json | jq -r .address)"
echo "Fund this Sequence address: $ROOT_ADDR"
```

## Unlocking a run (the user's step)

Before each unattended run, the user unlocks the test wallet in one of two ways:

- **Unlock session (preferred for local runs).** In their own terminal, with the
  same `XL1_WALLET_HOME`, the user runs `xl1-wallet unlock --ttl <seconds>`,
  sized to the run, and types the password from their password manager. The
  agent's commands use the cached session until it expires; the password never
  enters the agent's environment. `xl1-wallet lock` ends it early.
- **Environment variable (CI, or runs longer than a session).** The user maps the
  password from their secret store to `ARIES_WALLET_PASSWORD` in the environment
  the run executes in (for example, a CI secret exposed to that job only, or the
  shell they start the run from), and removes it when the run ends. In docs and
  config examples, write the value as the placeholder `YOUR_WALLET_PASSWORD`,
  never a real one.

## Funding the wallet (requires the user)

The agent cannot obtain Sequence test tokens itself. **Ask the user to transfer
Sequence test tokens** to the root address, and make the network explicit:

> Please send some **XL1 Sequence testnet** tokens to `‹ROOT_ADDR›`
> (network `xl1-sequence`). This is a test wallet — a small amount is enough to
> cover gas plus the amounts under test. Do **not** send mainnet XL1.

Then poll the balance until it arrives:

```sh
until [ "$(xl1-wallet balance 0 --json | jq -r '.atto')" != "0" ]; do
  echo "waiting for Sequence test funds…"; sleep 15
done
xl1-wallet balance 0 --json | jq '{ xl1, atto, network: .network.id }'
```

`balance --json` returns `{ address, offset, xl1, atto, network: { id, label,
isCustom, chainId? } }` — the RPC URL is deliberately left out (it can carry
credentials).

## Running unattended tests

Every unattended invocation follows the same shape: the user has unlocked the
wallet for the run; (re-)export the isolated wallet home, refuse prompts, and
run commands with `--json`.

```sh
export XL1_WALLET_HOME="$HOME/.xl1/wallet/sequence-test"
export ARIES_WALLET_NON_INTERACTIVE=1
```

Common operations (all support `--json` for parsing):

```sh
# Balance of the root account
xl1-wallet balance 0 --json

# Dry-run a transfer first — signs and validates the plan WITHOUT submitting
xl1-wallet send <recipient> 1 --xl1 --offset 0 --dry-run --json

# Real transfer on Sequence (units: --xl1 default, or --milli/--micro/--nano/--pico/--femto/--atto)
xl1-wallet send <recipient> 1 --xl1 --offset 0 --json

# Sign / broadcast a transaction file (on-chain payloads)
xl1-wallet tx sign  unsigned-transaction.json --output signed-transaction.json
xl1-wallet tx broadcast signed-transaction.json
```

Prefer `--dry-run` first to validate the transaction plan, then submit. Parse the
`--json` output rather than scraping text. If the session expires mid-run, the
next command fails with `Wallet is locked…`: stop and ask the user to unlock again.

## Guardrail: verify the network before every send

Before any `send`, `tx broadcast`, or funding instruction, assert the active
network is Sequence — never mainnet:

```sh
NET="$(xl1-wallet network list --json | jq -r '.[] | select(.active == true) | .id')"
# (or read .network.id from `xl1-wallet balance 0 --json`)
if [ "$NET" != "xl1-sequence" ]; then
  echo "ABORT: active network is '$NET', not xl1-sequence. Refusing to send." >&2
  exit 1
fi
```

`network list --json` returns an array of `{ id, label, isCustom, chainId?,
active }` (no RPC URL), where `active` is a boolean marking the selected
network — hence the `select(.active == true)` filter above. `balance --json`
also carries the active network at `.network.id` if you prefer a single call.

Networks available by default: `xl1-sequence` (testnet,
`https://beta.api.chain.xyo.network/rpc`) and `xl1-mainnet`
(`https://api.chain.xyo.network/rpc`) — and `xl1-mainnet` is the default active
network in a fresh home. This skill's flows are valid **only** for
`xl1-sequence`.

## Rotation / teardown

The test wallet is disposable. To rotate or tear it down:

```sh
xl1-wallet lock                          # end any unlocked session
xl1-wallet reset --confirm=RESET --yes   # delete wallet CLI files in this XL1_WALLET_HOME
```

A bare `xl1-wallet reset` asks you to type `RESET` and then confirm, and under
`ARIES_WALLET_NON_INTERACTIVE=1` it refuses without both flags. Reset needs no
password, removes only the CLI's own wallet files, and leaves the directory and
unrelated files in place. The user then deletes the test wallet's password from
their password manager or secret store.

Because only test tokens are ever at risk, a compromised test wallet costs
nothing — recreate it and re-fund.

## Cross-References

- [Headless testnet verification](headless-testnet-verification.md) — in-process, seed-phrase dApp verification (the lighter alternative).
- [xl1-testing](SKILL.md) — the testing barrel this approach belongs to.
- [xl1-knowledge / Node Gateway](../xl1-knowledge/gateway-node.md) — programmatic gateway construction. Note the SDK's `DefaultNetworks` id for the same testnet is `sequence` (the standalone CLI names it `xl1-sequence`); the RPC URL is identical.
- [xl1-knowledge / Gateway](../xl1-knowledge/gateway.md) — networks table, transaction methods, units (AttoXL1).
