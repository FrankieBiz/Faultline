import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, expect, test, type LaunchOptions } from "@playwright/test";
import { runAutonomousCrawler } from "../../src/crawler.js";
import { browserEnvironment } from "../../src/env.js";
import { executeCheckoutScenario } from "../../src/oracle.js";

// The crawler and the oracle load pages a user names. On Linux, Playwright
// starts Chromium with --no-sandbox unless `chromiumSandbox` is set, so these
// tests record the options each one passes when it launches its own browser.
test.describe("Chromium launch isolation", () => {
  const launches: (LaunchOptions | undefined)[] = [];
  const originalLaunch = chromium.launch;

  test.beforeEach(() => {
    launches.length = 0;
    // Record the options and refuse to start, so no browser or app is needed.
    chromium.launch = async (options?: LaunchOptions) => {
      launches.push(options);
      throw new Error("test-only launch refusal");
    };
  });
  test.afterEach(() => {
    chromium.launch = originalLaunch;
  });

  const expectSandboxed = (options: LaunchOptions | undefined): void => {
    expect(options).toMatchObject({ headless: true, chromiumSandbox: true });
    expect(options?.args ?? []).not.toContain("--no-sandbox");
    // The scrubbed environment still applies; the sandbox replaces nothing.
    expect(options?.env).toEqual(browserEnvironment());
  };

  test("the crawler launches Chromium with its sandbox on", async () => {
    const report = await runAutonomousCrawler({ url: "http://127.0.0.1:9/" });
    // One attempt: a refused launch is reported, never retried without the sandbox.
    expect(launches).toHaveLength(1);
    expectSandboxed(launches[0]);
    expect(report).toMatchObject({ status: "error", error: expect.stringContaining("test-only launch refusal") });
  });

  test("a host without a usable sandbox gets a crawl error that says so", async () => {
    // Abridged from Playwright 1.64 on Linux when user namespaces are disabled.
    chromium.launch = async (options?: LaunchOptions) => {
      launches.push(options);
      throw new Error([
        "browserType.launch: Target page, context or browser has been closed",
        "Chromium sandboxing failed!",
        "  - [pid=1][err] [FATAL:content/browser/zygote_host/zygote_host_impl_linux.cc:130] No usable sandbox!",
      ].join("\n"));
    };
    const report = await runAutonomousCrawler({ url: "http://127.0.0.1:9/" });
    expect(launches).toHaveLength(1);
    expect(report.status).toBe("error");
    if (report.status !== "error") return;
    expect(report.error).toContain("sandbox is unavailable on this host");
    expect(report.error).not.toContain("has been closed");
  });

  test("the checkout oracle launches Chromium with its sandbox on", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "faultline-launch-sandbox-"));
    try {
      const run = await executeCheckoutScenario({ baseUrl: "http://127.0.0.1:9", caseId: "test-launch-sandbox", artifactsDir: root });
      expect(launches).toHaveLength(1);
      expectSandboxed(launches[0]);
      expect(run.outcome).toBe("infrastructure_error");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
