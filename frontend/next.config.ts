import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@dl/shared", "@dl/sdk"],
  async redirects() {
    return [
      { source: '/adapters', destination: '/dashboard', permanent: true },
      { source: '/grantor', destination: '/dashboard', permanent: true },
      { source: '/delegate', destination: '/dashboard', permanent: true },
      { source: '/admin', destination: '/dashboard', permanent: true },
      { source: '/verifier', destination: '/dashboard/verify', permanent: true },
      { source: '/verify', destination: '/dashboard/verify', permanent: true },
      { source: '/delegations/new', destination: '/dashboard/create', permanent: true },
      { source: '/delegations', destination: '/dashboard/activity', permanent: true }
    ];
  },
};

export default nextConfig;
