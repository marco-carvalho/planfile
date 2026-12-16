import type { Locator, Page } from "@playwright/test";

export const HOUR_HEIGHT = 46;

export const PLAN = `title: Drag test

events:
  - { title: "Breakfast", datetime: "2026-01-05 08:00", duration: 60, color: yellow }
  - { title: "Walk", datetime: "2026-01-05 10:00", color: green }
  - title: Dinner
    datetime: 2026-01-06 19:00 # booked
    color: red
`;

export async function openPlan(page: Page, source: string): Promise<void> {
  await page.addInitScript({
    content: `localStorage.setItem("planfile:source:v4", ${JSON.stringify(source)})`,
  });
  await page.goto("");
}

export function eventBlock(page: Page, title: string): Locator {
  return page.locator('[data-drag-mode="move"]', { hasText: title });
}

export function editor(page: Page): Locator {
  return page.locator(".cm-content");
}

export async function boxOf(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox();
  if (!box) throw new Error("element is not visible");
  return box;
}

export async function dragFrom(page: Page, x: number, y: number, offset: { dx: number; dy: number }): Promise<void> {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + offset.dx, y + offset.dy, { steps: 10 });
  await page.mouse.up();
}
