// index.html holds this slot in `connect-src`. vite.config.ts fills it with the origin of the
// network's RPC, so the page reaches that RPC and nothing else.
export const RPC_ORIGIN_SLOT = '__BATON_RPC_ORIGIN__';

export function withRpcOrigin(html: string, rpcUrl: string): string {
  const url = new URL(rpcUrl);
  if (url.protocol !== 'https:') throw new Error(`The RPC must be served over HTTPS: ${rpcUrl}`);
  const parts = html.split(RPC_ORIGIN_SLOT);
  if (parts.length !== 2) throw new Error(`index.html must hold ${RPC_ORIGIN_SLOT} exactly once in its CSP.`);
  return parts.join(url.origin);
}
