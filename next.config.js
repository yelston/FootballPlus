/** @type {import('next').NextConfig} */
const nextConfig = {
  // Old staff tools moved to the read-only Legacy area (plan, 14 Dec); keep old links working.
  async redirects() {
    return ['attendance', 'teams-log', 'funding-register', 'coaching', 'staff', 'positions', 'house'].map((p) => ({
      source: `/${p}`,
      destination: `/legacy/${p}`,
      permanent: false,
    }))
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.supabase.co',
      },
    ],
  },
}

module.exports = nextConfig
