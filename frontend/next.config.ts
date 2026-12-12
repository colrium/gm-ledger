import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,
  async redirects() {
    return [
      {
        // The book trainer was /training until M69; keep old links working.
        source: "/training",
        destination: "/openings",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
