import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@dl/shared", "@dl/sdk"],
  async redirects() {
    return [
      { source: '/adapters', destination: '/dashboard', permanent: true },
      { source: '/grantor', destination: '/dashboard', permanent: true },
      { source: '/delegate', destination: '/dashboard', permanent: true },
      { source: '/admin', destination: '/dashboard', permanent: true },
      { source: '/verifier', destination: '/dashboard', permanent: true }
    ];
  },
};

export default nextConfig;
