import { act, screen } from "@testing-library/react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("react-dom/client", { spy: true });

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

afterEach(async () => {
  const root = vi.mocked(createRoot).mock.results[0];
  if (root?.type === "return") {
    await act(() => root.value.unmount());
  }
  document.body.replaceChildren();
});

it("renders the Luna heading above its decorative stick figure in the root", async () => {
  const container = document.createElement("div");
  container.id = "root";
  document.body.append(container);

  await act(async () => {
    await import("./main");
  });

  const heading = screen.getByRole("heading", { name: "Luna", level: 1 });
  expect(container.contains(heading)).toBe(true);
  const figure = heading.nextElementSibling;
  expect(figure).toBeInstanceOf(SVGSVGElement);
  expect(figure?.getAttribute("aria-hidden")).toBe("true");
  expect(figure?.querySelector("circle")).not.toBeNull();
  expect(figure?.querySelector("path")).not.toBeNull();
});

it("fails clearly when the mount point is missing", async () => {
  await expect(import("./main")).rejects.toThrow("Missing renderer root.");
  expect(createRoot).not.toHaveBeenCalled();
});
