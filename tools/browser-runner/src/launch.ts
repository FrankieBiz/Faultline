/**
 * Launch options for every Chromium this runner starts on its own.
 *
 * The crawler and the checkout oracle load pages a user names. On Linux,
 * Playwright starts Chromium with `--no-sandbox` unless `chromiumSandbox` is
 * set, and the orchestrator spawns this runner directly on the host: its
 * bubblewrap boundary wraps candidate backends, not the trusted runner. So
 * Chromium's own renderer sandbox (user namespaces plus seccomp-bpf) is what
 * stands between a hostile page and the host. This matches the orchestrator's
 * `repro_browser.mjs`.
 *
 * Launch fails closed: a host that cannot start the sandbox gets a launch
 * error, never a silent retry with `--no-sandbox`.
 */
import type { LaunchOptions } from "@playwright/test";
import { browserEnvironment } from "./env.js";

/** Headless, sandboxed, and with the scrubbed browser environment. */
export function browserLaunchOptions(): LaunchOptions {
  return { headless: true, chromiumSandbox: true, env: browserEnvironment() };
}

/**
 * True when a launch failed because Chromium could not start its sandbox,
 * typically a host without unprivileged user namespaces. Playwright's first
 * line ("Target page, context or browser has been closed") hides that cause.
 */
export function isSandboxUnavailable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /No usable sandbox|sandboxing failed/i.test(message);
}
