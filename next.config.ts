import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep the repository's shared agent instructions under team control.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
