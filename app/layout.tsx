import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import '@hackclub/theme/css'
import { Elements } from './elements'

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Verify Certificate",
  description: "Verify a Hack Club Certificate",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <hc-grid-paper size="32" className="flex flex-1 flex-col">
          <Elements />
          <div className="flex-1">{children}</div>
          <hc-footer className="compact-footer" />
        </hc-grid-paper>
      </body>
    </html>
  );
}
