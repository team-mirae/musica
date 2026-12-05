import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Outfit } from "next/font/google";
import { preload } from "react-dom";
import { Footer } from "@/components/footer";
import { ServiceWorker } from "@/components/service-worker";
import "./globals.css";

const outfit = Outfit({ variable: "--font-outfit", subsets: ["latin"], weight: ["500", "600"] });
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "musica",
  description: "Classical music scoring with an agent-first editing interface.",
  applicationName: "musica",
  appleWebApp: { capable: true, title: "musica", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#1F35C9",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  // The music font must be ready before a score is drawn.
  preload("/fonts/Bravura.woff2", { as: "font", type: "font/woff2", crossOrigin: "" });
  return (
    <html lang="en" className={`${outfit.variable} ${inter.variable} ${mono.variable}`}>
      <body>
        {children}
        <Footer />
        <ServiceWorker />
      </body>
    </html>
  );
}
