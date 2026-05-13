import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { ModelPreloader } from '@/components/ModelPreloader'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Satyam — Healthcare Intelligence Platform',
  description:
    'AI-powered genomic analysis, real-time diagnostics, and precision medicine unified on one intelligent platform.',
  openGraph: {
    title: 'Satyam — Healthcare Intelligence Platform',
    description:
      'AI-powered genomic analysis, real-time diagnostics, and precision medicine.',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className={`${inter.variable} font-sans bg-[#030712] text-white antialiased`}>
        <ModelPreloader />
        {children}
      </body>
    </html>
  )
}
