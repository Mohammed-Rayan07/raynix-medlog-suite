import type { Metadata } from 'next';
import { IBM_Plex_Sans_Arabic, Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import { CockpitProvider } from '../lib/state';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

// Arabic face for the RTL layout; weights are fixed (not a variable font).
const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-arabic-face',
});

export const metadata: Metadata = {
  title: 'Raynix Suite — Medical-Logistics AI Cockpit',
  description:
    'Operations cockpit for the Raynix medical-logistics agent suite. Runs the real agents on synthetic data (MODE=mock).',
};

export default function RootLayout({ children }: { children: ReactNode }): ReactNode {
  return (
    <html lang="en" dir="ltr" className={`${inter.variable} ${plexArabic.variable}`}>
      <body className="min-h-screen">
        <CockpitProvider>{children}</CockpitProvider>
      </body>
    </html>
  );
}
