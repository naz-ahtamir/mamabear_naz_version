import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MamaBear Indonesia — Online Store & Ops Hub",
  description: "Nutrisi & pelancar ASI berbahan alami BPOM dan Halal untuk Mama.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Quicksand:wght@500;600;700&family=Urbanist:wght@400;500;600;700;800&display=swap"
        />
      </head>
      <body className="antialiased min-h-screen">{children}</body>
    </html>
  );
}
