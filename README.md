# KinStream — Pay anyone by ENS name. The agent proposes, the chain decides.

An AI agent that pays invoices to recipients identified by **ENS names**, in the token each recipient published on ENS (`payment-preference`, ENSIP-24/31), swapping on **Uniswap** when the recipient's preferred token differs from the treasury's USDC. The treasury is a **Bloxchain-governed account**; every payment goes through our **`PaymentRouter`** contract, which enforces approved payees, accepted tokens, caps, and duplicate protection.

**Core principle:** the contract is the authority; the LLM is advisory and may only *downgrade* a verdict (`APPROVE → REVIEW → BLOCK`), never upgrade it.

> Testnet-only prototype on **Ethereum Sepolia (11155111)**. No real funds. Demo keys only.

## Tracks

| Track | What we deliver |
|---|---|
| **Bloxchain** | Governed treasury with owner/agent/broadcaster/reviewer roles; One-signature `pay`; Delayed release + reviewer signature for new payees; one allowed and one rejected action on-chain |
| **ENS** | Recipients resolved live; `payment-preference` data records decide the token; own resolver and subnames |
| **Uniswap** | Trading API quote + calldata on Sepolia; swap executed by the Router with a balance guard |

## Architecture

```
domain (pure) ← adapters (real I/O) ← app (use cases) ← api (Fastify)
frontend (Vite + React) ──REST──> api
```

- `contracts/` — Hardhat (CommonJS): `PaymentRouter` + tests + deploy script
- `backend/` — Node 22 + TypeScript ESM: domain / adapters / app / api / scripts
- `frontend/` — Vite + React + TypeScript + Tailwind

Dependency direction is one-way: `domain ← adapters ← app ← api`. No mocks in integration/E2E tests — they run against real Sepolia, ENS, Uniswap and Anthropic.

## Quick start

```bash
# 1. Environment (copy the example and fill the testnet keys)
cp .env.example .env

# 2. Install
npm --prefix contracts install
npm --prefix backend install
npm --prefix frontend install

# 3. Verify environment, keys, balances and on-chain state
npm run preflight

# 4. On-chain setup (idempotent; reuses the provisioned POC addresses by default)
npm run provision

# 5. Seed example invoices
npm run seed

# 6. Run the app
npm run dev:api    # http://localhost:3001
npm run dev:web    # http://localhost:5173
```

## Tests

```bash
npm --prefix contracts test          # U-01…U-11 (local EVM)
npm --prefix contracts run test:inv  # I-01/I-02 invariants
npm --prefix contracts run test:fork # F-01…F-05 (Sepolia fork, real Uniswap)
npm --prefix backend run test:unit   # pure domain
npm --prefix backend run test:int    # real Sepolia / ENS / Uniswap / Anthropic
npm --prefix backend run test:e2e    # 5 demo scenarios on Sepolia
npm --prefix frontend test           # pure UI helpers
```

## On-chain addresses (Sepolia)

| Item | Address |
|---|---|
| Treasury (Bloxchain `BasicAccount`) | `0x7489eF60259Cc124ed330D84462130D251DeAE46` |
| `PaymentRouter` | `0xdf7fb9aC9251796F84b1cB2f6Fb51A1494ECB8D5` |
| ENS parent name | `pagadorb3ioxm.eth` |
| ENS resolver (own) | `0x1A8421366d947c3eF57D7d8784BDc2DA63734c94` |
| Circle USDC | `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238` |
| LINK | `0x779877A7B0D9E8603169DdbD7836e478b4624789` |

## Limitations and risks

- Testnet prototype, demo tokens, demo keys in `env`; no real value.
- The agent is **not** the authority: the Router and the human reviewer are.
- The token cap is enforced by `PaymentRouter`; the Bloxchain whitelist only constrains `(target, selector)`.
- Reviewer meta-approval executes **before** the 1-day Bloxchain time lock; the reviewer is a critical point.
- Router deployed from the POC (reuse mode): it does not include the extra hardenings (e.g. `minOut > 0` enforcement, self-payee rejection) that would require a redeploy and reprovisioning.
- LLM runs in **rules-only** fallback when `ANTHROPIC_API_KEY` is absent.
- ENSIP-24/31 are drafts; a text-record fallback is supported.

## License

MIT
