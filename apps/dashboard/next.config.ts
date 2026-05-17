import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["agentmail", "@google/genai"],
};

export default nextConfig;
