import type { CapacitorConfig } from "@capacitor/cli";

/*
 * ESSAIM — appli Android et iPhone (Capacitor).
 * L'appli embarque la PWA compilée (web/dist) : rien n'est chargé depuis un
 * serveur au démarrage. Elle parle au relais défini par VITE_PUBLIC_ORIGIN.
 */
const config: CapacitorConfig = {
  appId: "soupex.essaim",
  appName: "ESSAIM",
  webDir: "dist",
  backgroundColor: "#060509",
  android: { allowMixedContent: false },
  ios: { contentInset: "never" },
  plugins: {
    LocalNotifications: { smallIcon: "ic_stat_essaim", iconColor: "#ff2e93" },
  },
};

export default config;
