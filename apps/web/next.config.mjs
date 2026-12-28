import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
const envFile = new URL("../../.env", import.meta.url);
const port =
  process.env.API_PORT ??
  (existsSync(envFile)
    ? parseEnv(readFileSync(envFile, "utf8")).API_PORT
    : undefined) ??
  "4000";
if (!/^\d{1,5}$/.test(port)) throw Error("Invalid API_PORT");
export default {
  devIndicators: false,
  async redirects() {
    return [
      { source: "/studio.html", destination: "/studio", permanent: false },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: "http://127.0.0.1:" + port + "/api/v1/:path*",
      },
    ];
  },
};
