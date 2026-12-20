import type { Metadata, Viewport } from "next"
import localFont from "next/font/local"
import "./globals.css"

// Fonts are bundled (app/fonts, SIL Open Font License) so builds don't depend on
// reaching Google Fonts; a failed fetch there broke a Vercel build on 18 Dec.
const inter = localFont({
  src: "./fonts/inter-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-inter",
  display: "swap",
})

// Display face for headings: used italic, 700/800, upper case
const barlow = localFont({
  src: [
    { path: "./fonts/barlow-condensed-latin-700-italic.woff2", weight: "700", style: "italic" },
    { path: "./fonts/barlow-condensed-latin-800-italic.woff2", weight: "800", style: "italic" },
  ],
  variable: "--font-barlow",
  display: "swap",
})

export const metadata: Metadata = {
  title: "Football Plus",
  description: "Youth Soccer Academy Management Platform",
  icons: {
    icon: "/images/logo/FP%20Logo.png",
    apple: "/icons/apple-touch-icon.png",
  },
  // Installable to the Home Screen; iPhones only allow web push for Home Screen apps.
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Football Plus",
    statusBarStyle: "default",
  },
}

export const viewport: Viewport = {
  themeColor: "#111111",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${barlow.variable}`}>
      <body className="font-sans">{children}</body>
    </html>
  )
}
