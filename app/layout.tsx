import type { Metadata, Viewport } from "next";
import { Kalam, Lexend } from "next/font/google";
import "./globals.css";

// Lexend was designed to make reading easier. Its plain 0 can't be mistaken for θ.
const text = Lexend({ variable: "--font-lexend", subsets: ["latin"] });

// Kalam is a teacher's handwriting, for the big words on the board only.
const handwriting = Kalam({ variable: "--font-kalam", subsets: ["latin"], weight: "700" });

export const metadata: Metadata = {
  title: "DoubtVision: see your doubt explained",
  description:
    "Ask a maths, physics, chemistry or science doubt and get a short, narrated, animated explanation with checked equations.",
};

export const viewport: Viewport = { themeColor: "#17342d" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${text.variable} ${handwriting.variable} h-full antialiased`}>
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
