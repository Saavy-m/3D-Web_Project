/** @type {import('next').NextConfig} */
const nextConfig = {
  // Spline's /next subpath is ESM-only — must be transpiled by webpack
  transpilePackages: ['@splinetool/react-spline', '@splinetool/runtime'],

  // Strict Mode double-mounts every component in dev, which creates two
  // WebGL contexts simultaneously. Browsers impose a hard limit (~8–16)
  // and will kill the first context, causing "Context Lost".
  reactStrictMode: false,
}

export default nextConfig
