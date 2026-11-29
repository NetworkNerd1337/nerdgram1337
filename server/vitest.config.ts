import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig } from "vitest/config";

const realHome = os.homedir();
const instanceHome = path.join(os.tmpdir(), `nerdgram-vitest-home-${process.pid}`);
fs.mkdirSync(instanceHome, { recursive: true });
const instanceFile = path.join(os.tmpdir(), `nerdgram-vitest-instance-${process.pid}.json`);
const puppeteerCache = process.env.PUPPETEER_CACHE_DIR ?? path.join(realHome, ".cache", "puppeteer");

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    env: {
      HOME: instanceHome,
      NERDGRAM_INSTANCE_FILE: instanceFile,
      PUPPETEER_CACHE_DIR: puppeteerCache,
    },
    // The data directory is process.env.NERDGRAM_DATA_DIR. Keep files sequential.
    fileParallelism: false,
    testTimeout: 15_000,
  },
});
