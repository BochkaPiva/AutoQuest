import type { Metadata } from "next";
import "@fontsource-variable/onest";
import "@fontsource-variable/oxanium";
import "@fontsource-variable/golos-text";
import "@fontsource-variable/geologica";
import "@fontsource-variable/inter";
import { BottomNavigation } from "@/components/bottom-navigation";
import { SiteHeader } from "@/components/site-header";
import { WorkspaceTransition } from "@/components/workspace-transition";
import { ReturnNavigation } from "@/components/back-link";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "MADZONE — городские автоквесты", template: "%s | MADZONE" },
  description: "Командные автоквесты: разгадывайте задания, находите коды и проходите маршрут.",
  appleWebApp: { capable: true, title: "MADZONE", statusBarStyle: "default" },
  icons: { icon: ["/favicon.ico", "/icon-192.png"], apple: "/icon-192.png" },
};

const themeScript = "try{var t=localStorage.getItem('madzone-theme')||localStorage.getItem('autoquest-theme');if(t==='light'||t==='dark'||t==='system'){document.documentElement.dataset.theme=t;var l=t==='light'||(t==='system'&&matchMedia('(prefers-color-scheme: light)').matches);document.querySelector('meta[name=theme-color]').content=l?'#f4f5f7':'#0c0d0f'}}catch{}";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru" data-theme="dark" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head><meta name="theme-color" content="#0c0d0f" /><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>
        <WorkspaceTransition>
          <a className="skip-link" href="#main">К содержанию</a>
          <ReturnNavigation>
            <div className="app-content">
              <SiteHeader />
              {children}
            </div>
          </ReturnNavigation>
          <BottomNavigation />
        </WorkspaceTransition>
      </body>
    </html>
  );
}
