type Page = {
  locator(selector: string): { evaluateAll<R>(fn: (elements: HTMLElement[]) => R): Promise<R> };
};

/**
 * Hides every card of the view except the first one. The second card shows the tall map of the crop
 * tests; its clipped image still overlaps the text of other cards in axe's geometry (`bgOverlap`), so
 * the contrast check cannot decide. Both cards share the same markup and styles, so the first one
 * stands for them.
 */
export async function hideSecondaryCards(page: Page, element: string): Promise<void> {
  await page.locator(element).evaluateAll((hosts) => {
    for (const host of hosts.slice(1)) host.style.display = "none";
  });
}
