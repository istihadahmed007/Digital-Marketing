import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  async headers() {
    // Keep public embeds available while protecting sign-in and private ERP screens.
    const privateRoutes = [
      '/login', '/register', '/auth', '/forgot-password', '/reset-password',
      '/portal/account', '/portal/login', '/dashboard', '/customers', '/contacts',
      '/leads', '/companies', '/deals', '/quotations', '/bookings', '/visas',
      '/invoices', '/accounting', '/expenses', '/suppliers', '/settings',
      '/desk', '/agent', '/reports', '/workspaces', '/integrations', '/social-accounts',
      '/marketing', '/campaigns', '/calendar', '/ai-studio', '/ai-tools',
      '/seo', '/shorts', '/social-marketing', '/automations', '/analytics', '/tasks',
    ];
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      ...privateRoutes.map(route => ({
        source: route + '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      })),
    ];
  },
  experimental: {
    // Use the TypeScript 5 API to avoid truncated CLI configuration on large projects.
    useTypeScriptCli: false,
    agentUpgrade: 'security',
  },
  serverExternalPackages: ['@ffmpeg-installer/ffmpeg', '@ffprobe-installer/ffprobe'],
  webpack: (config) => {
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      '@': path.resolve(__dirname, 'src'),
    };
    return config;
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
