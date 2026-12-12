import type { Metadata, Viewport } from 'next';
import './globals.css';
import { PwaRegister } from '@/components/PwaRegister';

export const metadata: Metadata = {
  title: 'MillenniDex · sua coleção de Yu-Gi-Oh!',
  description:
    'Escaneie suas cartas de Yu-Gi-Oh! TCG, acompanhe o valor de mercado e organize sua coleção.',
  manifest: '/manifest.webmanifest',
  applicationName: 'MillenniDex',
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'MillenniDex' },
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
};

export const viewport: Viewport = {
  themeColor: '#05070d',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh">
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
