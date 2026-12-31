#!/usr/bin/env node
/**
 * Runner-only browser acceptance test for the built BranchNook fictional demo.
 * Uses Node 22 built-in HTTP server + WebSocket CDP client against runner-installed
 * Google Chrome headless (no external npm dependencies, no security-flag weakening).
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn, execFileSync } from "node:child_process";

const BASE_PREFIX = "/branchnook";
const DIST_DIR = path.resolve("apps/web/dist-demo");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function assert(condition, message) {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

function findChromeBinary() {
  const candidates = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"];
  for (const bin of candidates) {
    try {
      const version = execFileSync(bin, ["--version"], { encoding: "utf8" }).trim();
      if (version) {
        return { bin, version };
      }
    } catch {
      // Try next candidate
    }
  }
  throw new Error("No supported headless Chrome/Chromium binary found on runner.");
}

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
      if (!reqUrl.pathname.startsWith(BASE_PREFIX)) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not found");
        return;
      }

      let relPath = reqUrl.pathname.slice(BASE_PREFIX.length);
      if (relPath === "" || relPath === "/") {
        relPath = "/index.html";
      }

      const resolved = path.resolve(rootDir, "." + relPath);
      if (!resolved.startsWith(rootDir)) {
        res.writeHead(403, { "Content-Type": "text/plain" });
        res.end("Forbidden");
        return;
      }

      fs.readFile(resolved, (err, data) => {
        if (err) {
          res.writeHead(404, { "Content-Type": "text/plain" });
          res.end("Not found");
          return;
        }
        const ext = path.extname(resolved).toLowerCase();
        res.writeHead(200, {
          "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
          "Cache-Control": "no-store",
        });
        res.end(data);
      });
    });

    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

function launchHeadlessChrome(chromeBin, userDataDir) {
  return new Promise((resolve, reject) => {
    const args = [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu",
      "--disable-background-networking",
      "about:blank",
    ];
    const child = spawn(chromeBin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderrBuf = "";
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for Chrome DevTools endpoint. stderr=${stderrBuf}`));
    }, 15000);

    child.stderr.on("data", (chunk) => {
      stderrBuf += chunk.toString("utf8");
      const match = stderrBuf.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        const wsUrl = new URL(match[1]);
        resolve({ child, debugPort: Number(wsUrl.port), browserWsUrl: wsUrl.href });
      }
    });

    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited prematurely with code ${code}. stderr=${stderrBuf}`));
    });
  });
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.eventHandlers = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.id) {
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          if (msg.error) {
            entry.reject(new Error(`CDP ${entry.method}: ${msg.error.message}`));
          } else {
            entry.resolve(msg.result);
          }
        }
      } else if (msg.method) {
        const handlers = this.eventHandlers.get(msg.method) || [];
        for (const h of handlers) h(msg.params);
      }
    });
  }

  on(method, handler) {
    const list = this.eventHandlers.get(method) || [];
    list.push(handler);
    this.eventHandlers.set(method, list);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Page eval exception: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  close() {
    this.ws.close();
  }
}

// Use Chrome's own loopback browser endpoint, not the page-target socket.
async function requestBrowserClose(wsUrl) {
  if (!wsUrl) return;
  await new Promise((resolve) => {
    const ws = new WebSocket(wsUrl);
    const finish = () => {
      clearTimeout(timer);
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close();
      resolve();
    };
    const timer = setTimeout(finish, 3000);
    ws.addEventListener("open", () => {
      try {
        ws.send(JSON.stringify({ id: 1, method: "Browser.close" }));
      } catch {
        finish();
      }
    }, { once: true });
    ws.addEventListener("message", (event) => {
      const response = JSON.parse(event.data);
      if (response.id === 1) finish();
    });
    // Chrome may terminate the socket before replying to Browser.close.
    ws.addEventListener("close", finish, { once: true });
    ws.addEventListener("error", finish, { once: true });
  });
}

async function removeDisposableProfile(userDataDir) {
  const deadline = Date.now() + 15000;
  for (;;) {
    try {
      await fs.promises.rm(userDataDir, { recursive: true, force: true });
      return;
    } catch (error) {
      const remaining = deadline - Date.now();
      if (!["ENOTEMPTY", "EBUSY", "EPERM"].includes(error.code) || remaining <= 0) throw error;
      await new Promise((resolve) => setTimeout(resolve, Math.min(250, remaining)));
    }
  }
}

async function waitFor(fn, description, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await fn();
    if (val) return val;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for: ${description}`);
}

async function run() {
  assert(Number(process.versions.node.split(".")[0]) >= 22, "Node.js >= 22 required");
  assert(typeof WebSocket === "function", "Global WebSocket required");
  assert(fs.existsSync(path.join(DIST_DIR, "index.html")), `Missing built demo at ${DIST_DIR}`);

  const chromeInfo = findChromeBinary();
  console.log(`Chrome detected: ${chromeInfo.bin} (${chromeInfo.version})`);

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "bn-demo-cdp-"));
  const { server, port } = await startStaticServer(DIST_DIR);
  const baseUrl = `http://127.0.0.1:${port}${BASE_PREFIX}/`;
  console.log(`Loopback static server listening at ${baseUrl}`);

  let chromeChild = null;
  let browserWsUrl = null;
  let cdp = null;

  try {
    const launched = await launchHeadlessChrome(chromeInfo.bin, userDataDir);
    chromeChild = launched.child;
    browserWsUrl = launched.browserWsUrl;

    const targetsRes = await fetch(`http://127.0.0.1:${launched.debugPort}/json/list`);
    const targets = await targetsRes.json();
    const pageTarget = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
    assert(pageTarget, "No CDP page target found");

    cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Network.enable");

    const badRequests = [];
    const pageErrors = [];

    cdp.on("Network.requestWillBeSent", (params) => {
      const url = params.request?.url || "";
      const isLoopback = url.startsWith(`http://127.0.0.1:${port}/`);
      const isSafeScheme = url.startsWith("data:") || url.startsWith("blob:") || url === "about:blank";
      if (!isLoopback && !isSafeScheme) {
        badRequests.push(`External/non-loopback request: ${url}`);
      }
      if (url.includes("/api/")) {
        badRequests.push(`Forbidden /api/ request: ${url}`);
      }
    });

    cdp.on("Runtime.exceptionThrown", (params) => {
      pageErrors.push(params.exceptionDetails?.text || "Unknown runtime exception");
    });

    // 1. Landing route
    await cdp.send("Page.navigate", { url: baseUrl });
    await waitFor(
      () => cdp.eval(`Boolean(document.querySelector("h1#bn-demo-landing-title"))`),
      "landing heading"
    );
    const landingCheck = await cdp.eval(`({
      title: document.title,
      heading: document.querySelector("h1#bn-demo-landing-title")?.textContent?.trim(),
      notice: document.querySelector(".bn-demo-landing-notice")?.textContent?.trim(),
      ctaHref: document.querySelector("a.bn-demo-cta-primary")?.getAttribute("href")
    })`);
    assert(landingCheck.title === "BranchNook — Family Tree Workspace", `Unexpected landing title: ${landingCheck.title}`);
    assert(landingCheck.heading === "BranchNook", `Unexpected landing heading: ${landingCheck.heading}`);
    assert(/fictional/i.test(landingCheck.notice || ""), "Missing fictional notice on landing");
    assert(landingCheck.ctaHref === "#/explore", `Unexpected CTA href: ${landingCheck.ctaHref}`);

    // 2. Navigate to #/explore via CTA click
    await cdp.eval(`document.querySelector("a.bn-demo-cta-primary").click()`);
    await waitFor(
      () => cdp.eval(`document.querySelector("h1.bn-demo-hero-title")?.textContent?.trim() === "Explore your family tree"`),
      "explore heading"
    );
    const defaultProfile = await waitFor(
      () => cdp.eval(`document.querySelector("h2#bn-demo-profile-title")?.textContent?.trim()`),
      "default inspector heading"
    );
    assert(defaultProfile === "Leo Brooks", `Expected default Leo Brooks, got ${defaultProfile}`);

    // 3. Responsive checks at 320, 768, 1440
    for (const [width, height] of [[320, 780], [768, 1024], [1440, 900]]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: width < 768,
      });
      await waitFor(
        () => cdp.eval(`document.querySelectorAll(".react-flow__node-person").length > 0`),
        `tree nodes at ${width}x${height}`
      );
      const layoutMetrics = await cdp.eval(`({
        innerWidth: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        flowHeight: document.querySelector(".react-flow")?.getBoundingClientRect().height || 0
      })`);
      assert(
        layoutMetrics.scrollWidth <= layoutMetrics.innerWidth,
        `Horizontal overflow at ${width}x${height}: scrollWidth=${layoutMetrics.scrollWidth} > innerWidth=${layoutMetrics.innerWidth}`
      );
      assert(layoutMetrics.flowHeight > 100, `ReactFlow height too small at ${width}x${height}: ${layoutMetrics.flowHeight}`);
    }

    // 4. List view + keyboard Enter inspect
    await cdp.eval(`
      Array.from(document.querySelectorAll("button.bn-demo-nav-btn, button.bn-demo-tab-btn"))
        .find((b) => b.textContent.trim() === "List" && b.offsetParent !== null)
        ?.click()
    `);
    await waitFor(
      () => cdp.eval(`Boolean(document.querySelector("section.bn-demo-list-view"))`),
      "List view section"
    );
    await cdp.send("Page.bringToFront");
    const targetName = await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll("button.bn-demo-list-select-btn"))
        .find((b) => !b.textContent.includes("Leo Brooks"));
      if (!btn) return null;
      btn.scrollIntoView({ block: "center" });
      btn.focus();
      if (document.activeElement !== btn || !document.hasFocus()) return null;
      return btn.querySelector(".bn-demo-list-name")?.textContent?.trim() || null;
    })()`);
    assert(targetName, "Could not find non-default person in List view");

    await cdp.send("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "Enter",
      code: "Enter",
      text: "\r",
      unmodifiedText: "\r",
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13,
    });
    await cdp.send("Input.dispatchKeyEvent", {
      type: "keyUp",
      key: "Enter",
      code: "Enter",
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13,
    });

    try {
      await waitFor(
        () => cdp.eval(`document.querySelector("h2#bn-demo-profile-title")?.textContent?.trim() === ${JSON.stringify(targetName)} &&
          [...document.querySelectorAll("button.bn-demo-list-select-btn[aria-pressed='true']")].some(btn =>
            btn.querySelector(".bn-demo-list-name")?.textContent?.trim() === ${JSON.stringify(targetName)})`),
        `inspector updated via keyboard Enter to ${targetName}`
      );
    } catch (error) {
      console.error("Fictional demo keyboard state:", await cdp.eval(`({
        pageFocused: document.hasFocus(),
        activeTag: document.activeElement?.tagName,
        activePressed: document.activeElement?.getAttribute("aria-pressed"),
        selectedNames: [...document.querySelectorAll("button.bn-demo-list-select-btn[aria-pressed='true'] .bn-demo-list-name")].map(node => node.textContent.trim()),
        inspector: document.querySelector("h2#bn-demo-profile-title")?.textContent?.trim()
      })`));
      throw error;
    }

    // 5. Ancestors view check
    await cdp.eval(`
      Array.from(document.querySelectorAll("button.bn-demo-nav-btn, button.bn-demo-tab-btn"))
        .find((b) => b.textContent.trim() === "Ancestors" && b.offsetParent !== null)
        ?.click()
    `);
    await waitFor(
      () => cdp.eval(`document.querySelector("h1.bn-demo-hero-title")?.textContent?.trim() === "Trace your roots"`),
      "Ancestors heading"
    );

    assert(badRequests.length === 0, `Network isolation failed: ${badRequests.join("; ")}`);
    assert(pageErrors.length === 0, `Page runtime errors: ${pageErrors.join("; ")}`);

    console.log("PASS: Runner headless Chrome CDP acceptance passed (landing, #/explore, 320/768/1440px, List keyboard Enter inspect, Ancestors, loopback-only network).");
  } finally {
    if (cdp) cdp.close();
    if (chromeChild && chromeChild.exitCode === null && chromeChild.signalCode === null) {
      // Stop only this runner-owned Chrome process and wait for it to finish
      // flushing its disposable profile before removing the profile directory.
      const waitForExit = (timeoutMs) => new Promise((resolve) => {
        if (chromeChild.exitCode !== null || chromeChild.signalCode !== null) return resolve(true);
        const onExit = () => { clearTimeout(timer); resolve(true); };
        const timer = setTimeout(() => { chromeChild.off("exit", onExit); resolve(false); }, timeoutMs);
        chromeChild.once("exit", onExit);
      });
      await requestBrowserClose(browserWsUrl);
      if (!(await waitForExit(5000))) {
        chromeChild.kill("SIGTERM");
        if (!(await waitForExit(5000))) {
          chromeChild.kill("SIGKILL");
          assert(await waitForExit(5000), "Runner-owned Chrome did not exit");
        }
      }
    }
    server.close();
    await removeDisposableProfile(userDataDir);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
