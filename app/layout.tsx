import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'DeluluMumu AI - English to Burmese Novel Translator',
  description: 'Soft pastel AI novel translation & literary studio',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="my">
      <body>{children}</body>
    </html>
  );
}
