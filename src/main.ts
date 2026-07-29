import "./style.css";
import { createGame } from "./game";

const canvas = document.getElementById("renderCanvas") as HTMLCanvasElement;
const boot = document.getElementById("boot")!;
const gate = document.getElementById("gate")!;
const gateDetail = document.getElementById("gate-detail")!;
const videoLink = document.getElementById("video-link") as HTMLAnchorElement;
const hud = document.getElementById("hud")!;
const breathFill = document.getElementById("breath-fill")!;
const statusEl = document.getElementById("status")!;
const hintEl = document.getElementById("hint")!;

/** Optional: set after you upload a portfolio clip (D path). */
const PORTFOLIO_VIDEO_URL = ""; // e.g. https://...

function showGate(detail: string) {
  boot.classList.add("hidden");
  gate.classList.remove("hidden");
  gateDetail.textContent = detail;
  if (PORTFOLIO_VIDEO_URL) {
    videoLink.href = PORTFOLIO_VIDEO_URL;
    videoLink.classList.remove("hidden");
  }
}

async function main() {
  if (!navigator.gpu) {
    showGate(
      "navigator.gpu is missing. Use Chrome/Edge with WebGPU, or watch the portfolio video when linked.",
    );
    return;
  }

  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
      showGate("No WebGPU adapter. GPU/driver may not support WebGPU on this device.");
      return;
    }

    boot.textContent = "Init WebGPU engine...";
    await createGame(canvas, {
      setBreath: (ratio) => {
        breathFill.style.width = `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`;
      },
      setStatus: (text) => {
        statusEl.textContent = text;
      },
      setHint: (text) => {
        hintEl.textContent = text;
      },
    });

    boot.classList.add("hidden");
    hud.classList.remove("hidden");
  } catch (err) {
    console.error(err);
    const msg = err instanceof Error ? err.message : String(err);
    showGate(`WebGPU init failed: ${msg}`);
  }
}

main();
