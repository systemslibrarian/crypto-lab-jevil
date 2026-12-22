import { defineConfig } from "vite";
import pyodideAssets from "crypto-lab-hidden-bit/vite-pyodide";
import pythonKit from "crypto-lab-hidden-bit/vite-python-kit";

// Served from https://systemslibrarian.github.io/crypto-lab-jevil/
export default defineConfig({
  worker: { format: "es" as const },
  plugins: [
    pyodideAssets(),
    pythonKit({ directory: "python", fileName: "jevil-python-kit.zip", prefix: "jevil-python-kit" }),
  ],
  base: "/crypto-lab-jevil/",
  build: { target: "es2022" },
});
