import { expect, test, type Locator, type Page } from "@playwright/test";

const PLAN = `title: Drag test

events:
  - { title: "Breakfast", datetime: "2026-01-05 08:00", duration: 60, color: yellow }
  - { title: "Walk", datetime: "2026-01-05 10:00", color: green }
  - title: Dinner
    datetime: 2026-01-06 19:00 # booked
    color: red
`;

const HOUR_HEIGHT = 46;

test.beforeEach(async ({ page }) => {
  await page.addInitScript({
    content: `localStorage.setItem("planfile:source:v4", ${JSON.stringify(PLAN)})`,
  });
  await page.goto("");
});

function eventBlock(page: Page, title: string): Locator {
  return page.locator('[data-drag-mode="move"]', { hasText: title });
}

async function boxOf(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox();
  if (!box) throw new Error("element is not visible");
  return box;
}

async function dragFrom(page: Page, x: number, y: number, offset: { dx: number; dy: number }): Promise<void> {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + offset.dx, y + offset.dy, { steps: 10 });
  await page.mouse.up();
}

test("moves an event to another day and time", async ({ page }) => {
  const block = await boxOf(eventBlock(page, "Breakfast"));
  const day = await boxOf(page.getByText("Mon, Jan 5"));

  await dragFrom(page, block.x + block.width / 2, block.y + block.height / 2, {
    dx: day.width,
    dy: HOUR_HEIGHT,
  });

  await expect(page.locator(".cm-content")).toContainText(
    '{ title: "Breakfast", datetime: "2026-01-06 09:00", duration: 60, color: yellow }',
  );
});

test("resizes an event from its bottom edge", async ({ page }) => {
  const block = await boxOf(eventBlock(page, "Breakfast"));

  await dragFrom(page, block.x + block.width / 2, block.y + block.height - 2, {
    dx: 0,
    dy: HOUR_HEIGHT / 2,
  });

  await expect(page.locator(".cm-content")).toContainText('datetime: "2026-01-05 08:00", duration: 90,');
});

test("does not flash the previous size when a resize ends", async ({ page }) => {
  const block = await boxOf(eventBlock(page, "Breakfast"));
  const original = await page.evaluate<string>(`(() => {
    const block = [...document.querySelectorAll('[data-drag-mode="move"]')].find((element) =>
      element.textContent.includes("Breakfast"),
    );
    window.recordedHeights = [];
    new MutationObserver(() => window.recordedHeights.push(block.style.height)).observe(block, {
      attributes: true,
      attributeFilter: ["style"],
    });
    return block.style.height;
  })()`);

  await dragFrom(page, block.x + block.width / 2, block.y + block.height - 2, {
    dx: 0,
    dy: HOUR_HEIGHT,
  });
  await expect(page.locator(".cm-content")).toContainText('datetime: "2026-01-05 08:00", duration: 120,');

  const heights = await page.evaluate<string[]>("window.recordedHeights");
  expect(heights.length).toBeGreaterThan(0);
  expect(heights).not.toContain(original);
});

test("clears the drag highlight when a resize changes nothing", async ({ page }) => {
  const breakfast = eventBlock(page, "Breakfast");

  for (const expected of ["duration: 15,", "duration: 15,"]) {
    const block = await boxOf(breakfast);
    await dragFrom(page, block.x + block.width / 2, block.y + block.height - 2, {
      dx: 0,
      dy: -HOUR_HEIGHT * 2,
    });
    await expect(page.locator(".cm-content")).toContainText(expected);
  }

  await expect(breakfast).not.toHaveClass(/ring-2/);
});

test("adds a duration to a flow map event that had none", async ({ page }) => {
  const block = await boxOf(eventBlock(page, "Walk"));

  await dragFrom(page, block.x + block.width / 2, block.y + block.height - 2, {
    dx: 0,
    dy: HOUR_HEIGHT,
  });

  await expect(page.locator(".cm-content")).toContainText(
    '{ title: "Walk", datetime: "2026-01-05 10:00", duration: 120, color: green }',
  );
});

test("resizes a block map event from its top edge and keeps its comment", async ({ page }) => {
  const block = await boxOf(eventBlock(page, "Dinner"));

  await dragFrom(page, block.x + block.width / 2, block.y + 2, { dx: 0, dy: -HOUR_HEIGHT });

  const editor = page.locator(".cm-content");
  await expect(editor).toContainText("datetime: 2026-01-06 18:00 # booked");
  await expect(editor).toContainText("duration: 120");
});
