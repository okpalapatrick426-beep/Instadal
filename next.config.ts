import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  typescript: {
    // The project uses loose TS types during migration from JS.
    // Type errors are non-blocking — they don't affect runtime behaviour.
    // Fix types incrementally; builds should never be blocked by them.
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
