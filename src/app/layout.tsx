import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope";
import "@fontsource-variable/unbounded";
import "@fontsource-variable/oxanium";
import "@fontsource-variable/golos-text";
import { BottomNavigation } from "@/components/bottom-navigation";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "MADZONE — городские автоквесты", template: "%s | MADZONE" },
  description: "Командные автоквесты: разгадывайте задания, находите коды и проходите маршрут.",
  appleWebApp: { capable: true, title: "MADZONE", statusBarStyle: "default" },
  icons: { icon: ["/favicon.ico", "/icon-192.png"], apple: "/icon-192.png" },
};

export const viewport: Viewport = {
  themeColor: "#0c0d0f",
};

const themeScript = "try{var t=localStorage.getItem('madzone-theme')||localStorage.getItem('autoquest-theme');if(t==='light'||t==='dark'||t==='system'){document.documentElement.dataset.theme=t}}catch{}";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru" data-theme="dark" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>
        <a className="skip-link" href="#main">К содержанию</a>
        <SiteHeader />
        {children}
        <BottomNavigation />
      </body>
    </html>
  );
}
