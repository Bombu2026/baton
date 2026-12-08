import { describe, expect, test } from 'bun:test';
import { BATON_DECIMALS, BATON_MINT, NETWORK, POT_ADDRESS, RPC_URL, TOKEN_2022_PROGRAM_ID } from './config';
import { RPC_ORIGIN_SLOT, withRpcOrigin } from './csp';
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
  test('index.html leaves one slot for the RPC origin in connect-src', async () => {
    const html = await Bun.file(INDEX_HTML).text();

    expect(cspDirective(html, 'connect-src')).toEqual(["'self'", RPC_ORIGIN_SLOT]);
    expect(html.split(RPC_ORIGIN_SLOT)).toHaveLength(2);
  });

  test('lets each network reach its RPC and nothing else', async () => {
    const html = await Bun.file(INDEX_HTML).text();

    for (const network of Object.values(NETWORKS)) {
      expect(cspDirective(withRpcOrigin(html, network.rpcUrl), 'connect-src')).toEqual(["'self'", new URL(network.rpcUrl).origin]);
    }
  });

  test('refuses a page without the slot, so the build cannot ship a CSP that misses the RPC', () => {
    expect(() => withRpcOrigin('<html></html>', NETWORKS.devnet.rpcUrl)).toThrow();
  });

  test('refuses an RPC that is not HTTPS', () => {
    expect(() => withRpcOrigin(`connect-src 'self' ${RPC_ORIGIN_SLOT}`, 'http://api.devnet.solana.com')).toThrow();
  });
});
