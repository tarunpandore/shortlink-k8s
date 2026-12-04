import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

export const metadata: Metadata = {
  title: "shortlink-k8s | FastAPI & Kubernetes URL Shortener",
  description:
    "Minimal frontend for shortlink-k8s, a Python FastAPI + Redis URL shortener deployed on Kubernetes (kind) and Render.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-type="software" className={`${inter.variable} ${jetbrains.variable}`}>
      <body className="min-h-screen bg-[#0B0B0D] text-[#E2E4E9] antialiased selection:bg-[#3A080E] selection:text-[#E2E4E9]">
        {children}
      </body>
    </html>
  );
}
