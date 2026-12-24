import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  base: "./",
  plugins: [
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "ChaskiBoom-Lab · BattleChess 2D",
        short_name: "ChaskiBoom-Lab",
        lang: "es-AR",
        theme_color: "#19141d",
        background_color: "#19141d",
        display: "standalone",
        icons: [192, 512].map((n) => ({
          src: n + ".png",
          sizes: n + "x" + n,
          type: "image/png",
        })),
      },
      workbox: {
        globPatterns: ["**/*.{js,mjs,webp,wav,mp3,css,html,svg,png,woff2,wasm,txt}"],
        globIgnores: ["**/engine/alex-v1/**", "**/node_modules/**"],
        runtimeCaching: [
          {
            urlPattern: /\/engine\/argentina\/daniela-v8\.bin$/,
            handler: "CacheFirst",
            options: { cacheName: "chaskiboom-lab-daniela-v8" },
          },
          {
            urlPattern: /\/engine\/alex-v1\//,
            handler: "CacheFirst",
            options: { cacheName: "chaskiboom-lab-alex-v1" },
          },
        ],
        maximumFileSizeToCacheInBytes: 9000000,
      },
    }),
  ],
});
