import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { withConnectOrigins } from './src/csp';
import { selectNetwork, type NetworkConfig } from './src/networks';

const siteRoot = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(siteRoot, '../..');
const packageEntry = (name: string): string => resolve(repoRoot, 'packages', name, 'src/index.ts');

// The production CSP lives in index.html. The dev server needs inline <style> tags
// (Vite injects CSS through JS) and a websocket for HMR, so it gets a looser copy.
function devCsp(): Plugin {
  return {
    name: 'baton-dev-csp',
    apply: 'serve',
    transformIndexHtml(html) {
      return html
        .replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")
        .replace("connect-src 'self'", "connect-src 'self' ws://localhost:* ws://127.0.0.1:*");
    },
  };
}

// Same VITE_BATON_NETWORK as import.meta.env in config.ts: the CSP opens the chosen network's RPC,
// and Turbo and the gateways once that network has a pot (csp.ts).
function networkCsp(network: NetworkConfig): Plugin {
  return {
    name: 'baton-network-csp',
    configResolved(config) {
      config.logger.info(`Baton network: ${network.name} (${network.rpcUrl})`);
    },
    transformIndexHtml(html) {
      return withConnectOrigins(html, network);
    },
  };
}

export default defineConfig(({ mode }) => ({
  root: siteRoot,
  base: './',
  plugins: [tailwindcss(), devCsp(), networkCsp(selectNetwork(loadEnv(mode, siteRoot, 'VITE_')['VITE_BATON_NETWORK']))],
  resolve: {
    alias: [
      { find: /^@baton\/art$/, replacement: packageEntry('art') },
      { find: /^@baton\/engine$/, replacement: packageEntry('engine') },
      { find: /^@baton\/verifier$/, replacement: packageEntry('verifier') },
      { find: /^@baton\/chain$/, replacement: packageEntry('chain') },
      { find: /^@baton\/storage$/, replacement: packageEntry('storage') },
      { find: /^@baton\/games$/, replacement: packageEntry('games') },
      { find: /^@baton\/games\/(.+)$/, replacement: resolve(repoRoot, 'packages/games/src/$1/index.ts') },
    ],
  },
  // The proof of work runs in a module worker served from the page's origin (services/remote/worker-build.ts).
  worker: { format: 'es' },
  server: {
    fs: { allow: [repoRoot] },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 0,
  },
}));
