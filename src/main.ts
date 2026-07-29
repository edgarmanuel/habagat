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

function isAndroid(): boolean {
  return /Android/i.test(navigator.userAgent);
}

function isInAppBrowser(): boolean {
  const ua = navigator.userAgent || "";
  // FB/IG/TikTok in-app browsers often lack WebGPU or break touch.
  return (
    /\bFBAN\b|\bFBAV\b|\bInstagram\b|\bLine\b|\bMicroMessenger\b|\bTikTok\b|\bBytedanceWebview\b/i.test(
      ua,
    )
  );
}

async function main() {
  if (isInAppBrowser()) {
    showGate(
      "Open in Chrome (not the in-app browser). Android 12+ with WebGPU required for Habagat.",
    );
    return;
  }

  if (!navigator.gpu) {
    const extra = isAndroid()
      ? " On Android: use Chrome 121+, update system WebView, and avoid battery saver / data saver modes that block WebGPU."
      : "";
    showGate(
      `navigator.gpu is missing. Use Chrome/Edge with WebGPU, or watch the portfolio video when linked.${extra}`,
    );
    return;
  }

  try {
    const adapter = await navigator.gpu.requestAdapter({
      powerPreference: "high-performance",
    });
    if (!adapter) {
      showGate(
        isAndroid()
          ? "No WebGPU adapter. Needs Android 12+ Chrome on a supported GPU. Try Chrome stable, or play Inkfall instead."
          : "No WebGPU adapter. GPU/driver may not support WebGPU on this device.",
      );
      return;
    }

    boot.textContent = isAndroid()
      ? "Init WebGPU (Android)..."
      : "Init WebGPU engine...";
    const game = await createGame(canvas, {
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
    // Dev/test hook - used by automated control tests
    (window as unknown as { __habagat?: unknown }).__habagat = game.debug;

    boot.classList.add("hidden");
    hud.classList.remove("hidden");
  } catch (err) {
    console.error(err);
    const msg = err instanceof Error ? err.message : String(err);
    showGate(`WebGPU init failed: ${msg}`);
  }
}

main();
