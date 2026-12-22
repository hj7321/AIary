import localFont from "next/font/local";
import "./globals.css";

const suit = localFont({
  src: "./fonts/SUIT-Variable.woff2",
  variable: "--font-suit",
  display: "swap",
  weight: "100 900",
});

export const metadata = {
  title: "AIary",
  description: "AI 영어 일기 첨삭 저널",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko" className={suit.variable}>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
