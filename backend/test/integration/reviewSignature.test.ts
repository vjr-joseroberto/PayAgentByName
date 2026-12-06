import { describe, it, expect } from 'vitest';
import { recoverTypedDataAddress } from 'viem';
import { buildReviewTypedData } from '../../src/adapters/bloxchain.js';
import { walletFor, addressOf } from '../../src/adapters/chain.js';

// txId 45 is a real (cancelled) pending transaction created during provisioning/demo.
// Signing its typed data does not submit anything; it proves the EIP-712 payload matches
// the reviewer wallet and that another key recovers a different address.
const TX_ID = 45n;

describe('RF-41/42: reviewer EIP-712 payload', () => {
  it('the reviewer signature recovers the reviewer address and a stranger does not', async () => {
    const { typedData } = await buildReviewTypedData(TX_ID, 'cancel');
    expect(typedData.types.EIP712Domain).toBeUndefined(); // viem/wallets add it themselves

    const signature = await walletFor('REVIEWER').signTypedData({
      domain: typedData.domain,
      types: typedData.types,
      primaryType: typedData.primaryType,
      message: typedData.message,
    } as never);

    const recovered = await recoverTypedDataAddress({
      domain: typedData.domain,
      types: typedData.types,
      primaryType: typedData.primaryType,
      message: typedData.message,
      signature,
    } as never);
    expect(recovered.toLowerCase()).toBe(addressOf('REVIEWER').toLowerCase());
    expect(typedData.expectedSigner.toLowerCase()).toBe(addressOf('REVIEWER').toLowerCase());

    const other = await walletFor('OWNER').signTypedData({
      domain: typedData.domain,
      types: typedData.types,
      primaryType: typedData.primaryType,
      message: typedData.message,
    } as never);
    const recoveredOther = await recoverTypedDataAddress({
      domain: typedData.domain,
      types: typedData.types,
      primaryType: typedData.primaryType,
      message: typedData.message,
      signature: other,
    } as never);
    expect(recoveredOther.toLowerCase()).not.toBe(addressOf('REVIEWER').toLowerCase());
  });
});
