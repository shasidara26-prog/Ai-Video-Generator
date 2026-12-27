import "./globals.css";
import { Providers } from "./providers";
import type { ReactNode } from "react";

export const metadata = { title: "Forma — AI Video Studio" };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
