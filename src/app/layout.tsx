import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "TripVerify 여행사 | 일정과 예산을 한 번에",
  description: "여행지와 날짜를 고르면 전통 명소, 요즘 뜨는 곳, 가는 방법, 예산까지 담은 일정을 만들어 드립니다.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
