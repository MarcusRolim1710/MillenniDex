import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['@libsql/client'],
  images: {
    remotePatterns: [{ protocol: 'https', hostname: 'images.ygoprodeck.com' }],
  },
};

export default nextConfig;
