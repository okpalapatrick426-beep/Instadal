import { CartProvider } from './CartContext';
import DalFloating from './components/DalFloating';
import ServiceWorkerRegistrar from './components/ServiceWorkerRegistrar';
import AnalyticsTracker from './components/AnalyticsTracker';
import './globals.css';

export const metadata = {
  title: 'Instadal – Fast Delivery Across Nigeria',
  description: 'Instadal delivers food, groceries, packages and more across Nigeria. From restaurants and supermarkets to fashion and gadgets — order anything, delivered fast. Now in Awka, expanding nationwide.',
  keywords: [
    'delivery Nigeria', 'food delivery Nigeria', 'package delivery Nigeria',
    'grocery delivery Nigeria', 'courier Nigeria', 'delivery app Nigeria',
    'food delivery Awka', 'delivery Anambra', 'delivery Southeast Nigeria',
    'restaurant delivery Nigeria', 'supermarket delivery Nigeria',
    'same day delivery Nigeria', 'Instadal', 'delivery Lagos', 'delivery Abuja',
    'delivery Port Harcourt', 'delivery Enugu', 'delivery Onitsha',
    'delivery Owerri', 'delivery Benin City', 'delivery Kaduna',
    'delivery Kano', 'delivery Ibadan', 'fashion delivery Nigeria',
    'gadget delivery Nigeria', 'mall delivery Nigeria',
  ],
  metadataBase: new URL('https://instadal.vercel.app'),
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  verification: {
    google: '_wGGLgzB3z1i0qVwXB5cBDwppid8ufzUEJXChMOJYAk',
  },
  openGraph: {
    title: 'Instadal – Fast Delivery Across Nigeria',
    description: 'Order food, groceries, packages and more. Delivered fast across Nigeria.',
    url: 'https://instadal.vercel.app',
    siteName: 'Instadal',
    images: [{ url: '/og-image.png', width: 1200, height: 630 }],
    type: 'website',
    locale: 'en_NG',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Instadal – Fast Delivery Across Nigeria',
    description: 'Order anything, delivered fast. Now in Awka — expanding across Nigeria.',
    images: ['/og-image.png'],
  },
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Instadal',
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <CartProvider>
          {children}
        </CartProvider>
        <ServiceWorkerRegistrar />
        <AnalyticsTracker />
        <DalFloating />
      </body>
    </html>
  );
}

