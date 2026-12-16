import { expect, test } from "@playwright/test";
import { boxOf, dragFrom, editor, eventBlock, HOUR_HEIGHT, openPlan, PLAN } from "./helpers.ts";

const hint = "selected · Delete to remove · Esc to deselect";

test.describe("with the sample plan", () => {
  test.beforeEach(async ({ page }) => {
    await openPlan(page, PLAN);
  });

  test("clicking an event toggles its selection", async ({ page }) => {
    const breakfast = eventBlock(page, "Breakfast");

    await breakfast.click();
    await expect(breakfast).toHaveAttribute("data-selected", "true");
    await expect(page.getByText(`“Breakfast” ${hint}`)).toBeVisible();

    await breakfast.click();
    await expect(breakfast).not.toHaveAttribute("data-selected");
    await expect(page.getByText(hint)).toBeHidden();
  });

  test("Escape and a click on the background clear the selection", async ({ page }) => {
    const breakfast = eventBlock(page, "Breakfast");

    await breakfast.click();
    await page.keyboard.press("Escape");
    await expect(breakfast).not.toHaveAttribute("data-selected");

    await breakfast.click();
    await page.getByText("Mon, Jan 5").click();
    await expect(breakfast).not.toHaveAttribute("data-selected");
  });

  test("dragging an event does not select it", async ({ page }) => {
    const breakfast = eventBlock(page, "Breakfast");
    const block = await boxOf(breakfast);

    await dragFrom(page, block.x + block.width / 2, block.y + block.height / 2, { dx: 0, dy: HOUR_HEIGHT });

    await expect(editor(page)).toContainText('datetime: "2026-01-05 09:00"');
    await expect(breakfast).not.toHaveAttribute("data-selected");
  });

  test("Delete removes a one-line event from the YAML", async ({ page }) => {
    await eventBlock(page, "Walk").click();
    await page.keyboard.press("Delete");

    await expect(eventBlock(page, "Walk")).toHaveCount(0);
    await expect(editor(page)).not.toContainText("Walk");
    await expect(editor(page)).toContainText('{ title: "Breakfast", datetime: "2026-01-05 08:00", duration: 60, color: yellow }');
    await expect(editor(page)).toContainText("datetime: 2026-01-06 19:00 # booked");
    await expect(page.getByText(hint)).toBeHidden();
  });

  test("Backspace removes a multi-line event with its comment", async ({ page }) => {
    await eventBlock(page, "Dinner").click();
    await page.keyboard.press("Backspace");

    await expect(eventBlock(page, "Dinner")).toHaveCount(0);
    await expect(editor(page)).not.toContainText("Dinner");
    await expect(editor(page)).not.toContainText("# booked");
    await expect(editor(page)).not.toContainText("color: red");
    await expect(editor(page)).toContainText('{ title: "Walk", datetime: "2026-01-05 10:00", color: green }');
  });

  test("Backspace in the editor edits text instead of deleting the selected event", async ({ page }) => {
    await eventBlock(page, "Breakfast").click();
    await page.locator(".cm-line").first().click();
    await page.keyboard.press("End");
    await page.keyboard.press("Backspace");

    await expect(editor(page)).toContainText("title: Drag tes");
    await expect(eventBlock(page, "Breakfast")).toHaveCount(1);
  });
});

test("deleting the only event leaves an empty list", async ({ page }) => {
  await openPlan(page, 'title: Solo\n\nevents:\n  - { title: "Lunch", datetime: "2026-01-05 12:00" }\n');

  await eventBlock(page, "Lunch").click();
  await page.keyboard.press("Delete");

  await expect(editor(page)).toContainText("events:  []");
  await expect(page.getByText("No events with a valid date yet.")).toBeVisible();
});
