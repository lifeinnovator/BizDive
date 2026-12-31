import type { Metadata } from "next";
import { Toaster } from "sonner";
import "./globals.css";

const serviceTitle = "BizDive(비즈다이브) | AI 경영컨설팅 & 창업멘토링"
const serviceDescription = "비즈다이브는 기업 대표와 예비창업자를 위한 AI 경영컨설팅 & 창업멘토링 서비스입니다. 무료 7D 기업경영진단으로 강점과 보완할 점을 확인하고, 사업에 필요한 상담을 선택하세요."

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL || 'https://bizdive.vercel.app'
  ),
  title: {
    default: serviceTitle,
    template: "%s | BizDive"
  },
  description: serviceDescription,
  keywords: ["비즈다이브", "BizDive", "AI 경영컨설팅", "창업멘토링", "7D 기업경영진단", "사업계획서 검토"],
  icons: {
    icon: [
      { url: '/favicon.png?v=2' },
    ],
    apple: [
      { url: '/favicon.png?v=2' },
    ],
  },
  openGraph: {
    title: serviceTitle,
    description: serviceDescription,
    type: "website",
    locale: "ko_KR",
    siteName: "비즈다이브",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "Organization",
              "name": "비즈다이브",
              "url": "https://bizdive.kr",
              "logo": "https://bizdive.kr/BizDive_Logo_Confirm.png",
              "contactPoint": {
                "@type": "ContactPoint",
                "email": "admin@bizdive.kr",
                "contactType": "customer service"
              }
            })
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "SoftwareApplication",
              "name": "BizDive",
              "operatingSystem": "All",
              "applicationCategory": "BusinessApplication",
              "description": serviceDescription
            })
          }}
        />
      </head>
      <body className="font-sans antialiased">

        {children}
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
