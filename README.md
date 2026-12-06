# PayAgentByName — Pay anyone by ENS name. The agent proposes, the chain decides.

An AI agent that pays invoices to recipients identified by **ENS names**, in the token each recipient published on ENS (`payment-preference`, ENSIP-24/31), swapping on **Uniswap** when the recipient's preferred token differs from the treasury's USDC. The treasury is a **Bloxchain-governed account**; every payment goes through our **`PaymentRouter`** contract, which enforces approved payees, accepted tokens, caps, and duplicate protection.

**Core principle:** the contract is the authority; the LLM is advisory and may only *downgrade* a verdict (`APPROVE → REVIEW → BLOCK`), never upgrade it.

> Testnet-only prototype on **Ethereum Sepolia (11155111)**. Demo keys only. No real funds.

![Dashboard](docs/entrega/capturas/dashboard-1440.png)

## What the demo shows

| Scenario | What happens |
|---|---|
| Pay an approved payee in USDC | Agent signs `pay` once; the Router transfers from the treasury |
| Pay a payee who prefers LINK | Agent quotes Uniswap, the Router executes the swap and checks the received balance |
| First payment to a new payee | Agent opens a Bloxchain Delayed-release request; a human reviewer signs in MetaMask; only then the payment runs |
| Unapproved payee | Transaction mines, inner status `FAILED`, `PayeeNotApproved` — no funds move |
| Amount above the per-payment cap | `ExceedsPerPaymentCap` on-chain |
| Duplicate invoice | `InvoiceAlreadyPaid` on-chain |
| Reviewer cancels | Request is cancelled; the payee stays unapproved |

Screens: **Dashboard**, **Invoices**, **Invoice detail (timeline)**, **Reviewer queue**, **Guard rails**, **Audit**.
More captures in [`docs/entrega/capturas/`](docs/entrega/capturas/).

## Architecture

```
domain (pure) ← adapters (real I/O) ← app (use cases) ← api (Fastify /api)
frontend (Vite + React + Tailwind) ──REST──> api
```

- `contracts/` — Hardhat (CommonJS): `PaymentRouter` + unit/fork/invariant tests + deploy script
- `backend/` — Node 22 + TypeScript ESM: domain / adapters / app / api / scripts, SQLite audit trail
- `frontend/` — Vite + React + TypeScript + Tailwind (dark "night treasury" design system)
- `POC/` — validated proofs of concept (reference only)
- `docs/` — product, requirements, component specs and roadmap (Portuguese)

Layer rule is one-way. Unit tests are pure; integration/E2E tests use **real Sepolia, ENS, Uniswap and Anthropic**, with real transactions. There are no mocks of DEX, ENS or Bloxchain.

## Tracks

| Track | What we deliver |
|---|---|
| **Bloxchain** | Governed treasury with owner/agent/broadcaster/reviewer roles; One-signature `pay`; Delayed release + reviewer signature; one allowed and several rejected actions on-chain |
| **ENS** | Recipients resolved live; `payment-preference` data records decide the token; own resolver and subnames under `pagadorb3ioxm.eth` |
| **Uniswap** | Trading API quote + calldata on Sepolia; swap executed by the Router with a balance guard (output diversion reverts with `InsufficientOutput`) |

## Quick start

Requirements: Node ≥ 22.13, npm 10, Git, MetaMask for the reviewer flow.

```bash
# 1. Environment (testnet keys only; .env is gitignored)
cp .env.example .env
#    fill OWNER_PK, AGENT_PK, BROADCASTER_PK, REVIEWER_PK, UNISWAP_API_KEY
#    LLM_API_KEY is optional (any Anthropic- or OpenAI-compatible API; rules-only fallback without it)

# 2. Install
npm --prefix contracts install
npm --prefix backend install
npm --prefix frontend install

# 3. Verify environment, balances, contracts, caps and a real Uniswap quote
npm run preflight

# 4. On-chain setup (idempotent; reuses the provisioned addresses by default)
npm run provision

# 5. Optional: seed six example invoices
npm run seed

# 6a. Development (two servers)
npm run dev:api     # http://localhost:3002/api
npm run dev:web     # http://localhost:5173

# 6b. Or single-origin production build
npm --prefix frontend run build
npm run dev:api     # serves the SPA and /api at http://localhost:3002
```

Port note: the API defaults to **3002** because port 3001 is occupied on the development machine. Change `PORT` in `.env` if needed.

### Reviewer flow (MetaMask)

1. Open `/reviews`, click **Connect MetaMask**.
2. Import the testnet reviewer key from `.env` (`REVIEWER_PK`) into a separate MetaMask profile. The UI shows the expected reviewer address; signing with any other account is rejected.
3. The typed data is built by the backend (EIP-712, `Bloxchain` domain). The signature is sent to the backend; the **broadcaster** submits the meta-transaction and the account verifies it on-chain.
4. The signature executes immediately, **before** the 1-day Bloxchain time lock. This is a documented property of meta-approval; the reviewer is a critical control point.

## Tests

```bash
npm --prefix contracts test          # U-01…U-11 · local EVM
npm --prefix contracts run test:inv  # I-01/I-02 · invariants
npm --prefix contracts run test:fork # F-01…F-05 · Sepolia fork, real Uniswap
npm --prefix backend run test:unit   # domain (pure, < 1 s)
npm --prefix backend run test:int    # real Sepolia / ENS / Uniswap, API contract, EIP-712
npm --prefix backend run test:e2e    # the demo scenarios on Sepolia (spends testnet USDC)
npm --prefix frontend test           # format/errors/explorer + live API contract
```

Latest results: contracts **11 unit + 1 invariant + 5 fork**, backend **13 unit + 7 integration + 9 E2E**, frontend **11**. `tsc --noEmit` and `vite build` are clean.

E2E budget: each full run spends ~2 USDC (four 0.5 USDC payments). The treasury holds a limited Circle USDC balance; running the demo repeatedly can exhaust it. The Router daily cap is currently raised to 50 USDC for the recording (the first UTC day of the POC had already spent 8 USDC with the original 8 USDC cap).

## On-chain addresses (Sepolia)

| Item | Address |
|---|---|
| Treasury (Bloxchain `BasicAccount`) | `0x7489eF60259Cc124ed330D84462130D251DeAE46` |
| `PaymentRouter` | `0xdf7fb9aC9251796F84b1cB2f6Fb51A1494ECB8D5` |
| ENS parent name | `pagadorb3ioxm.eth` |
| ENS resolver (own) | `0x1A8421366d947c3eF57D7d8784BDc2DA63734c94` |
| Circle USDC | `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238` |
| LINK | `0x779877A7B0D9E8603169DdbD7836e478b4624789` |

### Example transactions

| What | Transaction |
|---|---|
| Same-token payment (0.5 USDC, consultor.eth) | [`0x3c5d17e179cc1f062324d7909c9d3380a23fe97647145753369b8a528371d720`](https://sepolia.etherscan.io/tx/0x3c5d17e179cc1f062324d7909c9d3380a23fe97647145753369b8a528371d720) |
| USDC→LINK swap payment (padaria.eth) | [`0xc338b42a6977df6105c869bfc627aaae392c00f55aa840fd4d436c564bdb1112`](https://sepolia.etherscan.io/tx/0xc338b42a6977df6105c869bfc627aaae392c00f55aa840fd4d436c564bdb1112) |
| On-chain rejection (`ExceedsPerPaymentCap`) | [`0x58bc05a8797b7d9322798040360564883f611f03dc19aeb1aeab00a98f5e27a2`](https://sepolia.etherscan.io/tx/0x58bc05a8797b7d9322798040360564883f611f03dc19aeb1aeab00a98f5e27a2) |

The audit trail in the app links every on-chain step to Sepolia Etherscan.

## Environment variables

See [`.env.example`](.env.example). Highlights:

- `SEPOLIA_RPC_URL` (reads/simulation, Tenderly) and `SEND_RPC_URL` (transaction submission, publicnode) — Tenderly returns 429 on `eth_sendRawTransaction`.
- `TREASURY_ADDRESS`, `PAYMENT_ROUTER_ADDRESS`, `ENS_PARENT_NAME`, `ENS_RESOLVER_ADDRESS`, `TREASURY_TOKEN`, `PREFERRED_TOKEN`.
- `LIMIT_PER_PAYMENT`, `LIMIT_DAILY`, `ALLOWANCE` (base units).
- `UNISWAP_API_KEY` (required); LLM (optional, provider-agnostic): `LLM_PROVIDER` (`anthropic`|`openai`), `LLM_BASE_URL`, `LLM_API_KEY` (`ANTHROPIC_API_KEY` still works as an alias), `LLM_MODEL`, `LLM_JSON_MODE`, `LLM_EXTRA_BODY`, `LLM_TIMEOUT_MS`.
- `PORT` (3002), `SLIPPAGE_BPS` (300 = 3%), `DB_PATH`, `CORS_ORIGIN`, `DEMO_TOKEN` (set it before exposing the app publicly).

## Limitations and risks

- Testnet prototype, demo tokens, demo keys in env; no real value.
- The agent is **not** the authority: the Router and the human reviewer are.
- The token cap is enforced by `PaymentRouter`; the Bloxchain whitelist only constrains `(target, selector)` and does not limit value.
- Reviewer meta-approval executes **before** the 1-day Bloxchain time lock; the reviewer is a critical point.
- The live Router is the validated POC deployment (reuse mode). It does **not** include the extra hardenings that would require a redeploy and reprovisioning (e.g. enforcing `minOut > 0`, rejecting self-payee approvals).
- The LLM is advisory and provider-agnostic (Anthropic format or OpenAI-compatible format, e.g. DeepSeek). It runs in **rules-only** fallback when `LLM_API_KEY` is absent or the call fails.
- ENSIP-24/31 are drafts; a text-record fallback is supported.
- The registry accepts MockUSDC/MockDAI/Circle USDC; the resolver and subnames are already provisioned.
- Circle USDC on Sepolia is finite; repeated E2E runs can exhaust the treasury.

## Security

- `.env`, private keys and the SQLite file are gitignored; no key is written to the repository or to logs.
- Only `treasury` can call the Router; only signed meta-transactions that pass Bloxchain roles/guard can make the treasury call it.
- The Router measures the swap output and reverts on diversion; it never trusts the Uniswap calldata.
- `FEEDBACK.md` covers the Bloxchain and Uniswap developer experience.

## License

MIT
