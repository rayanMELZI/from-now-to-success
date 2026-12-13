import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth";
import { ThemeProvider } from "@/lib/theme";
import { OnboardingProvider } from "@/lib/onboarding";
import { Nav } from "@/components/Nav";
import { OfflineBanner } from "@/components/OfflineBanner";
import { RegisterSW } from "@/components/RegisterSW";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "fromNowToSuccess",
  description: "Your habit roadmap, from now to success",
  appleWebApp: { capable: true, title: "FNTS", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  // Explicit, since this export replaces Next's own default meta tag rather
  // than adding to it — omitting these leaves mobile browsers to guess a
  // desktop-width layout and scale the whole page to fit.
  width: "device-width",
  initialScale: 1,
  // The browser/PWA chrome takes its colour from here, so it has to follow
  // the theme or a dark install gets a bright bar above a dark app.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f4" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0a09" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-screen flex flex-col bg-page text-ink transition-colors">
        {/* Start restoring the session now, while the app's code is still on
            its way: every page waits on this one round trip before it can
            ask for its data. api.ts picks the answer up instead of sending
            its own. Same request, same cookie — only sooner. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var p=fetch('/api/auth/refresh',{method:'POST',credentials:'same-origin'});p.catch(function(){});window.__fntsRefresh=p}catch(e){}})()",
          }}
        />
        {/* A remembered account means the header is coming: flag it before
            first paint so its space is held (globals.css, .nav-slot), at the
            height it last had here (Nav.tsx stores it). The account key is
            offline.ts's USER_KEY. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{if(localStorage.getItem('fnts.lastUser')){var d=document.documentElement,h=+localStorage.getItem('fnts.navHeight');d.setAttribute('data-nav','');if(h>0)d.style.setProperty('--nav-height',h+'px')}}catch(e){}})()",
          }}
        />
        {/* set the theme class before first paint to avoid a flash */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var t=localStorage.theme;var d=t==='dark'||((!t||t==='system')&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}})()",
          }}
        />
        <ThemeProvider>
          <AuthProvider>
            <OnboardingProvider>
              <RegisterSW />
              <div className="nav-slot sticky top-0 z-40">
                <OfflineBanner />
                <Nav />
              </div>
              {/* bottom padding clears the mobile tab bar */}
              <main className="flex flex-1 flex-col pb-16 sm:pb-0">{children}</main>
            </OnboardingProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
