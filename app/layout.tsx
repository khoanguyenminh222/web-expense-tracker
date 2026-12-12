import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";

export const dynamic = "force-dynamic";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["vietnamese", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-vietnam",
  display: "swap",
});

export const metadata: Metadata = {
  title: "KASH — Quản lý thu chi thông minh",
  description: "KASH — Sổ thu chi thế hệ mới, tự động đồng bộ giao dịch ngân hàng & ví điện tử từ Android.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Reading the per-request nonce header ensures Next.js renders dynamically and
  // stamps the matching nonce attribute onto every framework hydration <script>.
  await headers();
  return (
    <html
      lang="vi"
      className={`${beVietnamPro.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
