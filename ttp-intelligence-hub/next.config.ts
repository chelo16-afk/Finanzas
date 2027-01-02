import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  // Las imágenes solo pueden venir de la propia app: evita que una respuesta de IA filtre datos por URL.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; img-src 'self' data:; object-src 'none'; base-uri 'self'" },
];

const config: NextConfig = {
  turbopack: { root: __dirname },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default config;
