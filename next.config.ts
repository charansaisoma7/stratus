import type { NextConfig } from "next"

/** Public share pages carry a secret in the URL: never leak it in a Referer, never index it. */
const linkHeaders = [
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
]

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/s/:path*", headers: linkHeaders },
      { source: "/api/links/:path*", headers: linkHeaders },
    ]
  },
}

export default nextConfig
