import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@dl/shared", "@dl/sdk"],
};

export default nextConfig;
