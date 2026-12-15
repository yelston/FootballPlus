import type { Metadata } from "next"
import { Barlow_Condensed, Inter } from "next/font/google"
import "./globals.css"

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
})

// Display face for headings: used italic, 700/800, upper case
const barlow = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["700", "800"],
  style: ["italic"],
  variable: "--font-barlow",
  display: "swap",
})

export const metadata: Metadata = {
  title: "Football Plus",
  description: "Youth Soccer Academy Management Platform",
  icons: {
    icon: "/images/logo/FP%20Logo.png",
  },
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
