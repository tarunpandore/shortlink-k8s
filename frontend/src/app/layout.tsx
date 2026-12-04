import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-inter" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

export const metadata: Metadata = {
  title: "shortlink — FastAPI & Redis URL Shortener",
  description:
    "Light, minimal URL shortener and route inspector powered by FastAPI, Redis on Kubernetes, and Render.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-type="software" className={`${jakarta.variable} ${jetbrains.variable}`}>
      <body className="min-h-screen bg-[#F8F7F4] text-[#111318] antialiased selection:bg-[#1D4ED8] selection:text-white">
        {children}
      </body>
    </html>
  );
}
