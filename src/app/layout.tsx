import type { Metadata, Viewport } from "next"
import { Familjen_Grotesk, Inter } from "next/font/google"

import { Providers } from "@/components/providers"

import "./globals.css"

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" })
const familjen = Familjen_Grotesk({
  variable: "--font-familjen",
  subsets: ["latin"],
  display: "swap",
})

export const metadata: Metadata = {
  title: { default: "Stratus", template: "%s | Stratus" },
  description: "Store, organize and share your files.",
  applicationName: "Stratus",
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0d1426" },
    { media: "(prefers-color-scheme: light)", color: "#f2f5fa" },
  ],
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${familjen.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
