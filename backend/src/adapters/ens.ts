import { createPublicClient, encodeFunctionData, decodeFunctionResult, http, namehash, parseAbi, toHex, type Address, type Hex } from 'viem';
import { normalize, packetToBytes } from 'viem/ens';
import { sepolia } from 'viem/chains';
import { addEnsContracts } from '@ensdomains/ensjs';
import { config } from '../config.js';
import { decodePreferenceSafe, type PreferenceDecode } from '../domain/preference.js';
import { publicClient } from './chain.js';

const ensChain = addEnsContracts(sepolia);
const ensClient = createPublicClient({
  chain: ensChain,
  transport: http(config.sepoliaRpcUrl, { retryCount: 8, retryDelay: 2_000, timeout: 120_000 }),
});

const UR_ABI = parseAbi(['function resolve(bytes name, bytes data) view returns (bytes, address)']);
const READER_ABI = parseAbi([
  'function addr(bytes32 node) view returns (address)',
  'function data(bytes32 node, string key) view returns (bytes)',
  'function text(bytes32 node, string key) view returns (string)',
]);

export type EnsResolution = {
  name: string;
  address?: Address;
  preferences: PreferenceDecode;
  source: 'data' | 'text' | 'none';
};

const dnsName = (name: string) => toHex(packetToBytes(name));

async function resolveVia(name: string, functionName: 'addr' | 'data' | 'text', args: string[] = []): Promise<unknown> {
  const call = encodeFunctionData({
    abi: READER_ABI,
    functionName,
    args: [namehash(name), ...args] as never,
  });
  const [out] = await ensClient.readContract({
    address: ensChain.contracts.ensUniversalResolver.address,
    abi: UR_ABI,
    functionName: 'resolve',
    args: [dnsName(name), call],
  });
  return decodeFunctionResult({ abi: READER_ABI, functionName, data: out } as never);
}

/** Resolve address + payment-preference (data record, then text-record fallback). RF-10/11/12/14. */
export async function resolveEnsName(input: string): Promise<EnsResolution> {
  const name = normalize(input);
  let address: Address | undefined;
  try {
    const a = (await resolveVia(name, 'addr')) as Address;
    if (a && a !== '0x0000000000000000000000000000000000000000') address = a;
  } catch {
    address = undefined;
  }

  let source: EnsResolution['source'] = 'none';
  let preferences: PreferenceDecode = { status: 'empty', entries: [] };

  try {
    const data = (await resolveVia(name, 'data', ['payment-preference'])) as Hex;
    const decoded = decodePreferenceSafe(data);
    if (decoded.status !== 'empty') {
      preferences = decoded;
      source = 'data';
    } else {
      preferences = decoded;
    }
  } catch {
    // A revert on `data` is treated as "no data record".
  }

  if (source === 'none') {
    try {
      const text = (await resolveVia(name, 'text', ['payment-preference'])) as string;
      if (text && text !== '') {
        const decoded = decodePreferenceSafe(text as Hex);
        if (decoded.status !== 'empty') {
          preferences = decoded;
          source = 'text';
        }
      }
    } catch {
      // no text record either
    }
  }

  return { name, address, preferences, source };
}

/** Lower-level read used by tests/scripts. */
export async function readAddressRecord(name: string): Promise<Address | undefined> {
  try {
    return (await resolveVia(normalize(name), 'addr')) as Address;
  } catch {
    return undefined;
  }
}

export async function readPaymentPreference(name: string): Promise<PreferenceDecode> {
  const r = await resolveEnsName(name);
  return r.preferences;
}

export { ensChain };
