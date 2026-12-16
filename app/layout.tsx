import type { Metadata, Viewport } from "next";
import { Lexend } from "next/font/google";
import "./globals.css";

// Lexend was designed to make reading easier. Its plain 0 can't be mistaken for θ.
const font = Lexend({ variable: "--font-lexend", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "DoubtVision: see your doubt explained",
  description: "Ask a maths, physics, chemistry or science doubt and get a short, narrated, animated explanation with checked equations.",
};

export const viewport: Viewport = { themeColor: "#17342d" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${font.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-pen focus:px-3 focus:py-1 focus:text-white"
        >
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
