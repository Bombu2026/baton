import { describe, expect, test } from 'bun:test';
import { DEFAULT_NETWORK, NETWORKS, selectNetwork, type NetworkName } from './networks';

const ABI_JSON = new URL('../../../programs/baton_pot/abi.json', import.meta.url);
const NAMES: readonly NetworkName[] = ['devnet', 'mainnet'];

interface AbiCluster {
  readonly placeholderKeys: boolean;
  readonly programId: string;
  readonly mint: string;
  readonly pot: { readonly address: string };
  readonly potTokenAccount: string;
}

interface Abi {
  readonly clusters: Readonly<Record<NetworkName, AbiCluster>>;
  readonly mintDecimals: number;
  readonly programs: { readonly token2022Program: string };
}

const readAbi = async (): Promise<Abi> => (await Bun.file(ABI_JSON).json()) as Abi;

describe('networks', () => {
  test('devnet reads the test mint on the public devnet RPC', () => {
    expect(NETWORKS.devnet.mint).toBe('8NCqRPB2NsSnVCxCAS4MLVa8AqGkR1qTYmMH3a464BaZ');
    expect(NETWORKS.devnet.rpcUrl).toBe('https://api.devnet.solana.com');
  });

  test('every network matches the program ABI', async () => {
    const abi = await readAbi();

    for (const name of NAMES) {
      const cluster = abi.clusters[name];
      expect(NETWORKS[name]).toMatchObject({
        name,
        mint: cluster.mint,
        decimals: abi.mintDecimals,
        tokenProgram: abi.programs.token2022Program,
        potAddress: cluster.placeholderKeys ? null : cluster.pot.address,
        programId: cluster.placeholderKeys ? null : cluster.programId,
      });
    }
  });

  test('donors send to the pot PDA, never to its token account', async () => {
    const abi = await readAbi();

    expect(NETWORKS.devnet.potAddress).toBe('AzAi7oP8tnC1Yi3WKDk4XRb3HMttkjYEPh7tAQsmELSB');
    expect(NETWORKS.devnet.potAddress).not.toBe(abi.clusters.devnet.potTokenAccount);
  });

  test('mainnet shows no pot address while its keys are placeholders', () => {
    expect(NETWORKS.mainnet.potAddress).toBeNull();
    expect(NETWORKS.mainnet.mint).toBe('Hg5Ja55T5wESq4vyFoiVCMeHXtGyVA69X2UHq8hgpump');
    expect(NETWORKS.mainnet.rpcUrl).toBe('https://api.mainnet-beta.solana.com');
  });

  test('every RPC is served over HTTPS', () => {
    for (const name of NAMES) expect(new URL(NETWORKS[name].rpcUrl).protocol).toBe('https:');
  });

  test('the pot address is never the mint', () => {
    for (const name of NAMES) expect(NETWORKS[name].potAddress).not.toBe(NETWORKS[name].mint);
  });

  test('only mainnet carries the real $BATON, devnet wears the test badge', () => {
    expect(NETWORKS.devnet.testBadge).toBe('Devnet · test tokens');
    expect(NETWORKS.mainnet.testBadge).toBeNull();
  });
});

describe('selectNetwork', () => {
  test('picks the network by its name', () => {
    expect(selectNetwork('devnet')).toBe(NETWORKS.devnet);
    expect(selectNetwork('mainnet')).toBe(NETWORKS.mainnet);
  });

  test('falls back to devnet while mainnet has no pot', () => {
    expect(DEFAULT_NETWORK).toBe('devnet');
    expect(selectNetwork(undefined)).toBe(NETWORKS.devnet);
    expect(selectNetwork('')).toBe(NETWORKS.devnet);
  });

  test('refuses any other name, so a typo stops the build', () => {
    expect(() => selectNetwork('testnet')).toThrow('testnet');
    expect(() => selectNetwork('Mainnet')).toThrow('Mainnet');
  });
});
