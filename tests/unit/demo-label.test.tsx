// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Layout from "../../app/layout";

afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

it.each([
  ["1", "http://127.0.0.1:3288/v1", true],
  ["", "http://127.0.0.1:3288/v1", false],
  ["1", "https://provider.example/v1", false],
])("labels only the explicitly enabled loopback rehearsal (%s, %s)", (flag, endpoint, visible) => {
  vi.stubEnv("NOTEWISE_DEMO_FIXTURE", flag);
  vi.stubEnv("AI_BASE_URL", endpoint);
  const body = Layout({children: <main>Workspace</main>}).props.children;
  render(<>{body.props.children}</>);
  expect(Boolean(screen.queryByText(/Deterministic AI fixture/))).toBe(visible);
});
