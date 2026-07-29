/**
 * Connect to system Chrome (remote debugging) and test Habagat controls.
 * Headless Playwright Chromium often lacks WebGPU on Windows.
 */
import { chromium } from "playwright";

const CDP = process.env.CDP_URL || "http://127.0.0.1:9222";
const APP = process.env.HABAGAT_URL || "http://localhost:5173/";

function log(step, data) {
  console.log(`\n=== ${step} ===`);
  console.log(typeof data === "string" ? data : JSON.stringify(data, null, 2));
}

async function waitForApi(page, ms = 60000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const s = await page.evaluate(() => {
      const gate = document.getElementById("gate");
      const boot = document.getElementById("boot");
      return {
        hasApi: !!(window).__habagat,
        href: location.href,
        bootHidden: !!boot?.classList.contains("hidden"),
        gateHidden: !!gate?.classList.contains("hidden"),
        gateText: (gate?.innerText || "").slice(0, 240),
        status: document.getElementById("status")?.textContent || "",
        hint: document.getElementById("hint")?.textContent || "",
      };
    });
    if (s.hasApi) return s;
    if (s.bootHidden && !s.gateHidden) return s; // gate shown
    await page.waitForTimeout(400);
  }
  return page.evaluate(() => ({
    hasApi: !!(window).__habagat,
    gateText: (document.getElementById("gate")?.innerText || "").slice(0, 240),
    status: document.getElementById("status")?.textContent || "",
  }));
}

async function main() {
  const browser = await chromium.connectOverCDP(CDP);
  const context = browser.contexts()[0] || (await browser.newContext());
  let page = context.pages().find((p) => p.url().includes("5173") || p.url().includes("habagat"));
  if (!page) page = context.pages()[0] || (await context.newPage());

  page.on("console", (msg) => {
    if (msg.type() === "error") console.log(`[browser error] ${msg.text()}`);
  });
  page.on("pageerror", (err) => console.log(`[pageerror] ${err.message}`));

  log("page url", page.url());
  if (!page.url().includes("5173")) {
    await page.goto(APP, { waitUntil: "domcontentloaded", timeout: 30000 });
  } else {
    // Force reload so latest code + __habagat hook loads
    await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
  }

  const boot = await waitForApi(page);
  log("boot", boot);

  if (!boot.hasApi) {
    log("FAIL", "No __habagat API - WebGPU gate or old bundle without debug hook.");
    await page.screenshot({ path: "tmp/control-test-fail.png" }).catch(() => {});
    process.exit(2);
  }

  // --- Test A: simDrag (same handlers as mouse, no browser event path) ---
  const sim = await page.evaluate(() => {
    const api = window.__habagat;
    const canvas = document.getElementById("renderCanvas");
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const before = { phase: api.getPhase(), draft: api.getDraftLen(), breath: api.getBreath() };
    const result = api.simDrag(w * 0.5, h * 0.75, w * 0.5, h * 0.22, 20);
    const after = { phase: api.getPhase(), draft: api.getDraftLen(), breath: api.getBreath() };
    return { before, result, after, size: { w, h } };
  });
  log("A simDrag", sim);
  await page.screenshot({ path: "tmp/control-test-A-sim.png" });

  // Wait out ride if any
  for (let i = 0; i < 50; i++) {
    const p = await page.evaluate(() => window.__habagat.getPhase());
    if (p === "aim" || p === "won" || p === "lost") break;
    await page.waitForTimeout(200);
  }
  // Reset if ended
  let phase = await page.evaluate(() => window.__habagat.getPhase());
  if (phase === "won" || phase === "lost") {
    await page.evaluate(() => {
      const c = document.getElementById("renderCanvas");
      const r = c.getBoundingClientRect();
      // trigger reset via pointer path on status click area - use sim tiny then click
    });
    const box = await page.locator("#renderCanvas").boundingBox();
    if (box) {
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(200);
    }
  }
  // If still riding from sim, wait more
  for (let i = 0; i < 40; i++) {
    phase = await page.evaluate(() => window.__habagat.getPhase());
    if (phase !== "riding" && phase !== "drawing") break;
    await page.waitForTimeout(250);
  }
  phase = await page.evaluate(() => window.__habagat.getPhase());
  if (phase === "won" || phase === "lost") {
    const box = await page.locator("#renderCanvas").boundingBox();
    if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(150);
  }

  // --- Test B: real pointer events ---
  const box = await page.locator("#renderCanvas").boundingBox();
  log("canvasBox", box);
  let mid = null;
  let afterPtr = null;
  if (box) {
    const x0 = box.x + box.width * 0.5;
    const y0 = box.y + box.height * 0.78;
    const x1 = box.x + box.width * 0.5;
    const y1 = box.y + box.height * 0.2;

    await page.mouse.move(x0, y0);
    await page.mouse.down();
    for (let i = 1; i <= 20; i++) {
      const t = i / 20;
      await page.mouse.move(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, { steps: 1 });
    }
    mid = await page.evaluate(() => ({
      phase: window.__habagat.getPhase(),
      draft: window.__habagat.getDraftLen(),
      status: document.getElementById("status")?.textContent || "",
    }));
    log("B mid real drag", mid);
    await page.mouse.up();
    await page.waitForTimeout(350);
    afterPtr = await page.evaluate(() => ({
      phase: window.__habagat.getPhase(),
      draft: window.__habagat.getDraftLen(),
      breath: window.__habagat.getBreath(),
      status: document.getElementById("status")?.textContent || "",
    }));
    log("B after real drag", afterPtr);
    await page.screenshot({ path: "tmp/control-test-B-pointer.png" });
  }

  // --- Test C: does canvas receive pointerdown at all? ---
  const probe = await page.evaluate(() => {
    return new Promise((resolve) => {
      const c = document.getElementById("renderCanvas");
      let got = false;
      const h = (e) => {
        got = true;
        c.removeEventListener("pointerdown", h);
        resolve({
          got: true,
          type: e.type,
          pointerType: e.pointerType,
          x: e.clientX,
          y: e.clientY,
          target: e.target?.id,
        });
      };
      c.addEventListener("pointerdown", h, { once: true });
      // synthetic event
      const r = c.getBoundingClientRect();
      const ev = new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height * 0.7,
        pointerId: 99,
        pointerType: "mouse",
        buttons: 1,
      });
      c.dispatchEvent(ev);
      setTimeout(() => {
        if (!got) resolve({ got: false });
      }, 100);
    });
  });
  log("C synthetic pointerdown on canvas", probe);

  const simOk = sim.after?.phase === "riding" || sim.result?.phase === "riding";
  const ptrOk = mid?.phase === "drawing" || afterPtr?.phase === "riding";

  log("SUMMARY", {
    simOk,
    ptrOk,
    simPhase: sim.after?.phase,
    midPhase: mid?.phase,
    afterPhase: afterPtr?.phase,
    syntheticGot: probe.got,
  });

  if (!simOk && !ptrOk) {
    log("FAIL", "Controls did not enter drawing/riding.");
    process.exit(1);
  }
  log("PASS", "At least one control path works.");
  // Don't close the user's browser
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
