import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: '__PROJECT_NAME__' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="mx-auto max-w-xl p-6">{children}</body>
    </html>
  );
}
