/**
 * The cockpit UI is a pure frontend. Every agent call is proxied to the agent
 * bridge (cockpit/server), which runs the real agents under tsx in their own
 * Node process — so no agent code is ever bundled, and there is no CORS.
 * @type {import('next').NextConfig}
 */
const bridgePort = process.env.BRIDGE_PORT ?? '4310';

const nextConfig = {
  // The repo pins TypeScript 7, whose compiler API Next reads through the CLI.
  experimental: { useTypeScriptCli: true },
  // Two lockfiles live in this repo (root suite + cockpit UI); name the root
  // explicitly so Turbopack does not have to guess.
  turbopack: { root: import.meta.dirname },
  // The cockpit is a demo surface — keep the dev-tools badge out of the corner
  // (and out of screenshots). Compilation errors still show in the terminal.
  devIndicators: false,
  async rewrites() {
    return [
      {
        source: '/api/agent/:path*',
        destination: `http://127.0.0.1:${bridgePort}/:path*`,
      },
    ];
  },
};

export default nextConfig;
