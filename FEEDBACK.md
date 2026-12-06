# Builder feedback — PayAgentByName (Agente Pagador de Contas)

Project: **PayAgentByName** — an AI invoice-paying agent on Ethereum Sepolia, with a Bloxchain-governed treasury, ENS payment preferences and Uniswap swaps.
Repository: <https://github.com/vjr-joseroberto/PayAgentByName>

## Bloxchain

### What we built

A `BasicAccount` treasury with four roles (owner, payment agent, reviewer, broadcaster). Routine payments use **One signature** (`requestAndApproveExecution`) restricted to the `pay` selector. New payees use **Delayed release** (`executeWithTimeLock`); a human reviewer signs an EIP-712 meta-approval that executes **before** the 1-day time lock. Configuration (guard whitelist, roles, grants, limits, allowance) is applied by idempotent batches from a setup script.

### What worked well

- The guard model `(target, selector)` plus the 9 `TxAction` steps map cleanly onto a least-privilege payment agent: the agent can pay and request payee approval, but cannot approve its own request, change limits or move funds directly.
- `waitForTransactionAndAssertInner` is exactly the right primitive for a system where an inner call can fail while the outer transaction mines successfully.
- The SDK's `GuardController` / `RuntimeRBAC` / `MetaTransactionSigner` cover the full flow, including building the same EIP-712 payload a browser wallet signs.
- The one-day time lock plus the reviewer signature is a good default for high-risk actions; the demo can show `PENDING` and cancellation without waiting.

### Friction found (with evidence)

1. **Gas documentation is outdated.** The docs mention ~16M gas to deploy an account; on Sepolia the mint needed **~76.6M** gas. Configuration batches cost ~18M (guard) and ~23M (roles). We use 80M outer limits and 40–60M inner limits as a result.
2. **Double grant per action.** Every governed action needs a grant on the **function selector** *and* on the **native handler selector** (`executeWithTimeLock`, `requestAndApproveExecution`, meta-approve/cancel). `flowReadiness` only sees the first; missing the second surfaces as `NoPermission(<wallet>)` at execution time. This is the single most expensive discovery.
3. **Inner failure mines as success.** A governed call whose inner call reverts produces a successful outer receipt with an inner `FAILED` status. Without `waitForTransactionAndAssertInner` an integration reports success while no funds moved. All our on-chain writes assert the inner status.
4. **`hasActionPermission` is absent in SDK 2.0.2.** Checking effective permissions requires reading `getActiveRolePermissions` and matching bitmaps manually.
5. **`createMetaTxParams` and permission reads are role-gated.** They need a sender with a role (or `readAs`). A neutral "read-only" client fails.
6. **Deadline units differ.** `createMetaTxParams` takes a **duration**, while the builder API uses an **absolute timestamp**. `metaTxDeadlineFor` bridges it; using the wrong unit produces transactions that are born expired on an on-demand-mining chain.
7. **Whitelist does not limit value.** The guard only checks `(target, selector)`, so monetary limits must live in the called contract. We built `PaymentRouter` for per-payment/daily caps, payee allowlisting and duplicate protection.
8. **The npm package README points to a `docs/` folder outside the package**, and the SDK is **ESM-only**. The backend had to be ESM while Hardhat stayed in an isolated CommonJS package.
9. **Meta-approval ignores the time lock.** This is documented as possible, but it is a significant security property for anyone assuming "delayed" means "cannot execute early". We surface it in the UI and README.

### Suggestions (prioritized)

1. Expose a single **effective-permission check** that includes handler grants (and fold it into `flowReadiness`).
2. Return the **inner status** from the transaction helper by default, or add a receipt field that makes inner failure impossible to miss.
3. Update the gas tables and include Sepolia measured numbers; document the raised-gas regime explicitly.
4. Document the deadline unit difference next to both APIs.
5. Ship a minimal end-to-end example (role + guard + One signature + Delayed release) inside the npm package, with its own docs.
6. Consider an official "spending limit" primitive or a documented pattern for combining a value-limiting contract with the guard.

## Uniswap

### What we built

The agent uses the Trading API only to **quote and obtain calldata**; the `PaymentRouter` executes the swap. Because the caller is a contract, we use the **Permit2-disabled** flow (`x-permit2-disabled: true`), which returns calldata targeting a Uniswap proxy that pulls funds through a normal ERC-20 `approve`.

### What worked well

- Quotes on Sepolia are reliable and fast, with `routing: CLASSIC`.
- The disabled-Permit2 flow is exactly what a contract caller needs (no ERC-1271 signature).
- `recipient`/`swapper` are embedded in the calldata, which made the security test straightforward: we ask the API to divert the output to an attacker, and the Router's balance guard reverts with `InsufficientOutput`.
- The API's `requestId` is useful for audit.

### Friction found

1. **The returned swap target differed from the docs.** On Sepolia the API returned the legacy proxy `0x02E5…B2a9`, while the docs referenced `0x0000000085E1…Affad`. We allowlist both in the Router constructor.
2. **Permit2 with a contract caller is under-documented.** The docs discuss ERC-1271 mainly for `/order`; for `/swap` the clean answer is the Permit2-disabled header, which is not prominent.
3. **`recipient` vs `swapper` ambiguity.** The docs are not fully consistent; we set both to the Router and, more importantly, measure the received balance on-chain.
4. **Testnet liquidity is thin.** We cap demo amounts at 0.5 USDC and use 3% slippage. Larger amounts can produce legitimate `InsufficientOutput`.
5. **Error bodies are more useful than status codes**; surfacing `errorCode`/`detail` in the docs would speed up debugging.

### Suggestions

1. Document the "contract caller" recipe as a first-class flow, with the `x-permit2-disabled` header and the proxy address per chain.
2. Publish the current Sepolia proxy/Universal Router addresses in the API reference (not only in a changelog).
3. Add an explicit `recipient` field in the `/swap` response or a validation that warns when `recipient != swapper`.
4. Provide a small TypeScript example for quoting + executing from a smart contract.

## ENS

- `payment-preference` (ENSIP-31 / ERC-7930) is a great fit for "the recipient chooses the token"; the data-record + text-record fallback made the integration robust.
- The PermissionedResolver `initialize(grants, calls)` signature is easy to get wrong; the default helper initializer reverts without data. Documenting the exact initializer (and the DNS-encoded setter arguments) saved time.
- The registrar accepting MockUSDC/MockDAI/Circle USDC (but not "readiness" tokens) is worth calling out in the deployments page.

## Repository

<https://github.com/vjr-joseroberto/PayAgentByName>
