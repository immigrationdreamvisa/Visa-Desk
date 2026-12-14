import type { Metadata } from 'next';
import { Manrope, Inter, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';
import { HubProvider } from '@/components/HubProvider';

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-manrope',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'VisaDesk — Office Visa Case Hub',
  description:
    'Multi-site office workspace for managing client accounts, site-specific visa forms, and internal case records.',
  icons: {
    icon: '/favicon.ico',
    shortcut: '/favicon.ico',
  },
  openGraph: {
    title: 'VisaDesk — Office Visa Case Hub',
    description:
      'Multi-site office workspace for managing client accounts, site-specific visa forms, and internal case records.',
    type: 'website',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${manrope.variable} ${inter.variable} ${ibmPlexMono.variable}`}
    >
      <body
        className="min-h-screen bg-[#F7F6FB] text-[#191827] text-sm antialiased"
        suppressHydrationWarning
      >
        <HubProvider>{children}</HubProvider>
      </body>
    </html>
  );
}
