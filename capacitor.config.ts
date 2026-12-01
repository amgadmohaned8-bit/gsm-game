
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.gsm.game',
  appName: 'Global Soccer Manager',
  webDir: 'capacitor-web',
  plugins: {
    SplashScreen: {
      launchShowDuration: 2500,
      launchAutoHide: true,
      backgroundColor: '#070A10',
      showSpinner: false,
      androidScaleType: 'CENTER_INSIDE'
    }
  },
  server: {
    url: 'https://gsm-game.vercel.app',
    cleartext: false
  }
};

export default config;
