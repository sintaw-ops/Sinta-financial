/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  serverExternalPackages: ["unpdf"],
};
export default nextConfig;
