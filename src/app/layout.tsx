import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Lao } from "next/font/google";
import "./globals.css";
import { LanguageProvider } from "@/components/LanguageProvider";

const notoSansLao = Noto_Sans_Lao({
  subsets: ["lao", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto-sans-lao",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ແບ່ງຈ່າຍ · Split Pay",
  description:
    "Mobile-first expense splitter for friend groups in Lao kip (LAK).",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#f6f5f0",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="lo" className={`${notoSansLao.variable} ${inter.variable}`}>
      <body className="min-h-dvh antialiased">
        <LanguageProvider>
          <div className="mx-auto min-h-dvh w-full max-w-lg">{children}</div>
        </LanguageProvider>
      </body>
    </html>
  );
}
