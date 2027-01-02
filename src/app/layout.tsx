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
import { recoveryHosts } from "@/lib/config";
import "./globals.css";
import "./interaction.css";

export const metadata: Metadata = {
  title: { default: "MADZONE — городские автоквесты", template: "%s | MADZONE" },
  description: "Командные автоквесты: разгадывайте задания, находите коды и проходите маршрут.",
  appleWebApp: { capable: true, title: "MADZONE", statusBarStyle: "default" },
  icons: { icon: ["/favicon.ico", "/icon-192.png"], apple: "/icon-192.png" },
};

const themeScript = "try{var t=localStorage.getItem('madzone-theme')||localStorage.getItem('autoquest-theme');if(t==='light'||t==='dark'||t==='system'){document.documentElement.dataset.theme=t;var l=t==='light'||(t==='system'&&matchMedia('(prefers-color-scheme: light)').matches);document.querySelector('meta[name=theme-color]').content=l?'#f4f5f7':'#0c0d0f'}}catch{}";

// Works even when the browser cannot download the app chunks. Never copy a path or a token.
const recoveryScript = `
{
  const connection = navigator.connection;
  if (connection && (connection.saveData || ["slow-2g", "2g", "3g"].includes(connection.effectiveType))) {
    document.documentElement.dataset.economy = "";
  }
}
if (location.hostname === "madzonegame.ru" && !location.pathname.startsWith("/mini-app")) {
  const timer = setTimeout(() => {
    const link = document.getElementById("slow-site-recovery");
    if (link && navigator.onLine) link.hidden = false;
  }, 12000);
  window.addEventListener("madzone:ready", () => {
    clearTimeout(timer);
    const link = document.getElementById("slow-site-recovery");
    if (link) link.hidden = true;
  }, { once: true });
}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru" data-theme="dark" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head><meta name="theme-color" content="#0c0d0f" /><script dangerouslySetInnerHTML={{ __html: themeScript + ";" + recoveryScript }} /></head>
      <body>
        <a hidden suppressHydrationWarning id="slow-site-recovery" href={`https://${recoveryHosts[0]}/sign-in?method=login`}
          target="_blank" rel="noreferrer" style={{ position: "fixed", zIndex: 10000, left: "50%", transform: "translateX(-50%)",
            bottom: "calc(16px + env(safe-area-inset-bottom))", padding: "12px 18px", background: "#deff37", color: "#101214",
            borderRadius: 24, textAlign: "center", fontWeight: 700, width: "max-content", maxWidth: "92vw" }}>
          Долгая загрузка? Резервный вход ↗
        </a>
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
