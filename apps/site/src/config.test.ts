import { describe, expect, test } from 'bun:test';
import { DEFAULT_GATEWAYS, TURBO_UPLOAD_URL } from '@baton/storage';
import { BATON_DECIMALS, BATON_MINT, NETWORK, POT_ADDRESS, RPC_URL, TOKEN_2022_PROGRAM_ID } from './config';
import { ARWEAVE_ORIGINS, CONNECT_SLOT, connectOrigins, withConnectOrigins } from './csp';
import { NETWORKS, selectNetwork } from './networks';

const INDEX_HTML = new URL('../index.html', import.meta.url);

function cspDirective(html: string, name: string): readonly string[] {
  const policy = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html)?.[1] ?? '';
  const directive = policy
    .split(';')
    .map((part) => part.trim().split(/\s+/))
    .find(([directiveName]) => directiveName === name);
  return directive?.slice(1) ?? [];
}

describe('site config', () => {
  test('follows the network chosen at build time', () => {
    expect(NETWORK).toBe(selectNetwork(process.env['VITE_BATON_NETWORK']));
  });

  test('exposes the chosen network under the names the site reads', () => {
    expect({ RPC_URL, BATON_MINT, BATON_DECIMALS, POT_ADDRESS, TOKEN_2022_PROGRAM_ID }).toEqual({
      RPC_URL: NETWORK.rpcUrl,
      BATON_MINT: NETWORK.mint,
      BATON_DECIMALS: NETWORK.decimals,
      POT_ADDRESS: NETWORK.potAddress,
      TOKEN_2022_PROGRAM_ID: NETWORK.tokenProgram,
    });
  });
});

describe('content security policy', () => {
  test('index.html leaves one slot for the reachable origins in connect-src', async () => {
    const html = await Bun.file(INDEX_HTML).text();

    expect(cspDirective(html, 'connect-src')).toEqual(["'self'", CONNECT_SLOT]);
    expect(html.split(CONNECT_SLOT)).toHaveLength(2);
  });

  test('names the Turbo upload service and the gateways @baton/storage uses', () => {
    expect(ARWEAVE_ORIGINS).toEqual([new URL(TURBO_UPLOAD_URL).origin, ...DEFAULT_GATEWAYS.map((gateway) => new URL(gateway).origin)]);
  });

  test('lets devnet reach its RPC, Turbo and the gateways, and nothing else', async () => {
    const html = await Bun.file(INDEX_HTML).text();

    expect(cspDirective(withConnectOrigins(html, NETWORKS.devnet), 'connect-src')).toEqual([
      "'self'",
      new URL(NETWORKS.devnet.rpcUrl).origin,
      'https://upload.ardrive.io',
      'https://turbo-gateway.com',
      'https://arweave.net',
    ]);
  });

  test('keeps Arweave out of reach while the network has no pot', async () => {
    const html = await Bun.file(INDEX_HTML).text();

    expect(NETWORKS.mainnet.potAddress).toBeNull();
    expect(cspDirective(withConnectOrigins(html, NETWORKS.mainnet), 'connect-src')).toEqual(["'self'", new URL(NETWORKS.mainnet.rpcUrl).origin]);
    expect(connectOrigins({ ...NETWORKS.devnet, potAddress: null })).toEqual([new URL(NETWORKS.devnet.rpcUrl).origin]);
  });

  test('refuses a page without the slot, so the build cannot ship a CSP that misses an origin', () => {
    expect(() => withConnectOrigins('<html></html>', NETWORKS.devnet)).toThrow();
  });

  test('refuses an RPC that is not HTTPS', () => {
    expect(() => withConnectOrigins(`connect-src 'self' ${CONNECT_SLOT}`, { ...NETWORKS.devnet, rpcUrl: 'http://api.devnet.solana.com' })).toThrow();
  });
});
