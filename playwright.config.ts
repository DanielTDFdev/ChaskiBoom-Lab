import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testMatch: "**/*.spec.ts",
  reporter: process.env.GITHUB_ACTIONS ? "github" : "list",
  use: { baseURL: "http://127.0.0.1:4180/ChaskiBoom-Lab/" },
  webServer: { command: "node tests/server.mjs", port: 4180 },
  projects: [
    {
      name: "chromium",
      use: {
        browserName: "chromium",
        launchOptions: { executablePath: process.env.CHROMIUM_PATH },
      },
    },
    {
      name: "android",
      use: {
        ...devices["Pixel 5"],
        browserName: "chromium",
        launchOptions: { executablePath: process.env.CHROMIUM_PATH },
      },
    },
    { name: "webkit", use: { ...devices["iPhone 13"], browserName: "webkit" } },
  ],
});
