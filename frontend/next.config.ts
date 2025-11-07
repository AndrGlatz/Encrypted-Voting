import type { NextConfig } from "next";

// Get basePath from environment variable (set by GitHub Actions)
// If NEXT_PUBLIC_BASE_PATH is not set, default to empty string for local development
// In GitHub Actions, this will be set to empty string for username.github.io repos,
// or /repo-name for other repositories
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const assetPrefix = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

// Check if we're building for GitHub Pages (when NEXT_PUBLIC_BASE_PATH is explicitly set)
const isGitHubPages = process.env.NEXT_PUBLIC_BASE_PATH !== undefined;
const isProduction = process.env.NODE_ENV === "production";

const nextConfig: NextConfig = {
  // Enable static export for GitHub Pages deployment
  output: isProduction && isGitHubPages ? "export" : undefined,
  
  // Set basePath for GitHub Pages (empty for username.github.io, /repo-name for others)
  basePath: basePath,
  
  // Set assetPrefix to match basePath
  assetPrefix: assetPrefix,
  
  // Disable image optimization for static export
  images: {
    unoptimized: true,
  },
  
  headers() {
    // Required by FHEVM 
    // Note: Headers are not supported in static export, but we keep this for development
    if (isProduction && isGitHubPages) {
      return Promise.resolve([]);
    }
    return Promise.resolve([
      {
        source: '/:path*',
        headers: [
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin',
          },
          {
            key: 'Cross-Origin-Embedder-Policy',
            value: 'require-corp',
          },
        ],
      },
      {
        source: '/:path*.wasm',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/wasm',
          },
          {
            key: 'Cross-Origin-Embedder-Policy',
            value: 'require-corp',
          },
        ],
      },
    ]);
  }
};

export default nextConfig;

