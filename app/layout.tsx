import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./phone.css";
import "./lite.css";
import OrientationGate from "@/components/OrientationGate";
import PwaRegister from "@/components/PwaRegister";
import TimeSync from "@/components/TimeSync";
import CapacitorBackButton from "@/components/CapacitorBackButton";
import CapacitorFullscreen from "@/components/CapacitorFullscreen";
import CapacitorPushNotifications from "@/components/CapacitorPushNotifications";
export const metadata: Metadata = {
  title: "GSM | Global Soccer Manager",
  description:
    "Choose your league, take charge of a club and build a managerial legacy.",
  applicationName: "GSM",
  appleWebApp: { capable: true, title: "GSM", statusBarStyle: "black" },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#05070d",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        {/* decide graphics mode before first paint so weak phones never render the heavy effects */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var s=JSON.parse(localStorage.getItem("gsm-settings")||"{}"),n=navigator,p=matchMedia("(pointer:coarse)").matches&&Math.min(screen.width,screen.height)<=900,w=p||(n.deviceMemory||8)<=4||(n.hardwareConcurrency||8)<=4;document.documentElement.dataset.perf=(s.perf==="lite"||((!s.perf||s.perf==="auto")&&w))?"lite":"full"}catch(e){}`,
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@500;700;800;900&family=Chakra+Petch:wght@400;500;600;700&family=Russo+One&family=Exo+2:wght@400;600;700&family=Spectral:wght@500;700&family=Cairo:wght@400;600;700&family=Cormorant+Garamond:wght@500;600;700&family=Manrope:wght@400;500;600;700;800&family=Inter:wght@400;500;600;700;800&family=Barlow+Condensed:ital,wght@0,500;0,600;0,700;1,700&family=Alexandria:wght@400;500;600;700;800&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Amiri:wght@400;700&display=swap"
        />
      </head>
     <body className="min-h-full flex flex-col">
  {children}
  <OrientationGate />
  <PwaRegister />
  <TimeSync />
  <CapacitorBackButton />
  <CapacitorFullscreen />
  <CapacitorPushNotifications />
</body>
    </html>
  );
}
