import { expect, test } from "@playwright/test";
import { boxOf, dragFrom, editor, eventBlock, HOUR_HEIGHT, openPlan, PLAN } from "./helpers.ts";

test.describe("with the sample plan", () => {
  test.beforeEach(async ({ page }) => {
    await openPlan(page, PLAN);
  });

  test("resizing the bottom edge stops at the next activity", async ({ page }) => {
    const block = await boxOf(eventBlock(page, "Breakfast"));

    await dragFrom(page, block.x + block.width / 2, block.y + block.height - 2, {
      dx: 0,
      dy: HOUR_HEIGHT * 3,
    });

    await expect(editor(page)).toContainText('datetime: "2026-01-05 08:00", duration: 120,');
  });

  test("resizing the top edge stops at the previous activity", async ({ page }) => {
    const block = await boxOf(eventBlock(page, "Walk"));

    await dragFrom(page, block.x + block.width / 2, block.y + 2, { dx: 0, dy: -HOUR_HEIGHT * 3 });

    await expect(editor(page)).toContainText(
      '{ title: "Walk", datetime: "2026-01-05 09:00", duration: 120, color: green }',
    );
  });

  test("moving onto another activity is blocked and reverted", async ({ page }) => {
    const walk = eventBlock(page, "Walk");
    const block = await boxOf(walk);
    const x = block.x + block.width / 2;
    const y = block.y + block.height / 2;

    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - HOUR_HEIGHT * 2, { steps: 10 });
    await expect(walk).toHaveAttribute("data-drag-status", "blocked");
    await expect(page.getByText("Overlaps another activity · release to cancel")).toBeVisible();
    await page.mouse.up();

    await expect(walk).not.toHaveAttribute("data-drag-status");
    await expect(page.getByText("Overlaps another activity")).toBeHidden();
    await expect(editor(page)).toContainText('{ title: "Walk", datetime: "2026-01-05 10:00", color: green }');
    expect(await boxOf(walk)).toEqual(block);
  });
});

test("an activity that already overlaps another can still be resized", async ({ page }) => {
  await openPlan(
    page,
    `title: Overlap

events:
  - { title: "Museum", datetime: "2026-01-05 08:00", duration: 120 }
  - { title: "Lunch", datetime: "2026-01-05 09:00", duration: 60 }
`,
  );

  const block = await boxOf(eventBlock(page, "Lunch"));
  await dragFrom(page, block.x + block.width / 2, block.y + block.height - 2, { dx: 0, dy: HOUR_HEIGHT });

  await expect(editor(page)).toContainText('{ title: "Lunch", datetime: "2026-01-05 09:00", duration: 120 }');
});
