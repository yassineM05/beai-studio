import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Pin the workspace root so a lockfile elsewhere on the machine isn't picked up.
  turbopack: { root: process.cwd() },
  experimental: {
    optimizePackageImports: ["lucide-react", "radix-ui", "motion"],
  },
};

export default nextConfig;
