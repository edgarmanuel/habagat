/**
 * Automated Habagat control test via Playwright.
 * Exercises real pointer events + the in-page simDrag debug API.
 */
import { chromium } from "playwright";

const URL = process.env.HABAGAT_URL || "http://127.0.0.1:5173";

function log(step, data) {
  console.log(`\n=== ${step} ===`);
  console.log(typeof data === "string" ? data : JSON.stringify(data, null, 2));
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: [
      "--enable-unsafe-webgpu",
      "--enable-features=Vulkan,UseSkiaRenderer",
      "--ignore-gpu-blocklist",
      "--use-angle=d3d11",
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") {
      console.log(`[browser ${msg.type()}] ${msg.text()}`);
    }
  });
  page.on("pageerror", (err) => console.log(`[pageerror] ${err.message}`));

  log("goto", URL);
  const resp = await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  log("http", { status: resp?.status() });

  // Wait for either gate (no WebGPU) or game HUD / debug hook
  const outcome = await Promise.race([
    page
      .waitForFunction(
        () => {
          const gate = document.getElementById("gate");
          const gateHidden = gate?.classList.contains("hidden");
          const boot = document.getElementById("boot");
          const bootHidden = boot?.classList.contains("hidden");
          const hasApi = !!(window).__habagat;
          const gateVisible = gate && !gateHidden;
          return { hasApi, bootHidden, gateVisible, gateText: gate?.innerText?.slice(0, 200) };
        },
        null,
        { timeout: 45000 },
      )
      .then(async () => {
        // poll until boot done
        for (let i = 0; i < 90; i++) {
          const s = await page.evaluate(() => {
            const gate = document.getElementById("gate");
            const boot = document.getElementById("boot");
            return {
              hasApi: !!(window).__habagat,
              bootHidden: boot?.classList.contains("hidden"),
              gateHidden: gate?.classList.contains("hidden"),
              gateText: (gate?.innerText || "").slice(0, 280),
              status: document.getElementById("status")?.textContent || "",
              hint: document.getElementById("hint")?.textContent || "",
            };
          });
          if (s.hasApi || (s.bootHidden && !s.gateHidden)) return s;
          if (s.bootHidden && s.gateHidden && s.hasApi) return s;
          await page.waitForTimeout(500);
        }
        return page.evaluate(() => ({
          hasApi: !!(window).__habagat,
          bootHidden: document.getElementById("boot")?.classList.contains("hidden"),
          gateHidden: document.getElementById("gate")?.classList.contains("hidden"),
          gateText: (document.getElementById("gate")?.innerText || "").slice(0, 280),
          status: document.getElementById("status")?.textContent || "",
        }));
      }),
  ]);

  log("boot state", outcome);

  if (!outcome.hasApi) {
    log("FAIL", "Game debug API not available (WebGPU gate or init failed).");
    log("gate", outcome.gateText);
    await page.screenshot({ path: "tmp/control-test-fail.png", fullPage: true });
    await browser.close();
    process.exit(2);
  }

  // 1) Programmatic simDrag through the same handlers as mouse
  const sim = await page.evaluate(() => {
    const api = window.__habagat;
    const canvas = document.getElementById("renderCanvas");
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    // Drag from lower-center (near courier) upward (toward high ground)
    return {
      before: { phase: api.getPhase(), draft: api.getDraftLen(), breath: api.getBreath() },
      result: api.simDrag(w * 0.5, h * 0.72, w * 0.5, h * 0.28, 18),
      after: { phase: api.getPhase(), draft: api.getDraftLen(), breath: api.getBreath() },
      size: { w, h },
    };
  });
  log("simDrag", sim);

  await page.waitForTimeout(400);
  await page.screenshot({ path: "tmp/control-test-after-sim.png" });

  // 2) Real pointer events on the canvas element
  const canvasBox = await page.locator("#renderCanvas").boundingBox();
  log("canvasBox", canvasBox);
  if (canvasBox) {
    // Wait for ride to finish if previous sim started riding
    for (let i = 0; i < 40; i++) {
      const phase = await page.evaluate(() => window.__habagat.getPhase());
      if (phase === "aim" || phase === "won" || phase === "lost") break;
      await page.waitForTimeout(250);
    }
    // Reset if needed
    await page.evaluate(() => {
      const p = window.__habagat.getPhase();
      if (p === "won" || p === "lost") {
        // click to reset
      }
    });
    // If still riding, wait more; if won/lost, click once to reset
    const phaseNow = await page.evaluate(() => window.__habagat.getPhase());
    if (phaseNow === "won" || phaseNow === "lost") {
      await page.mouse.click(
        canvasBox.x + canvasBox.width * 0.5,
        canvasBox.y + canvasBox.height * 0.5,
      );
      await page.waitForTimeout(200);
    }

    const x0 = canvasBox.x + canvasBox.width * 0.48;
    const y0 = canvasBox.y + canvasBox.height * 0.75;
    const x1 = canvasBox.x + canvasBox.width * 0.52;
    const y1 = canvasBox.y + canvasBox.height * 0.25;

    await page.mouse.move(x0, y0);
    await page.mouse.down();
    const midSteps = 16;
    for (let i = 1; i <= midSteps; i++) {
      const t = i / midSteps;
      await page.mouse.move(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
    }
    // sample mid-drag state before release
    const mid = await page.evaluate(() => ({
      phase: window.__habagat.getPhase(),
      draft: window.__habagat.getDraftLen(),
      status: document.getElementById("status")?.textContent || "",
    }));
    log("mid real pointer drag", mid);
    await page.mouse.up();
    await page.waitForTimeout(300);
    const afterPtr = await page.evaluate(() => ({
      phase: window.__habagat.getPhase(),
      draft: window.__habagat.getDraftLen(),
      breath: window.__habagat.getBreath(),
      status: document.getElementById("status")?.textContent || "",
    }));
    log("after real pointer drag", afterPtr);
    await page.screenshot({ path: "tmp/control-test-after-pointer.png" });

    const ok =
      mid.phase === "drawing" ||
      afterPtr.phase === "riding" ||
      (sim.result && (sim.result.phase === "riding" || sim.after.phase === "riding"));

    if (!ok) {
      log("FAIL", "Neither simDrag nor real pointer produced drawing/riding.");
      await browser.close();
      process.exit(1);
    }
    log("PASS", {
      simPhase: sim.after.phase,
      pointerMid: mid.phase,
      pointerAfter: afterPtr.phase,
    });
  }

  await browser.close();
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
