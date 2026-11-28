import { expect, test } from "@playwright/test";

const SCCG_EMAIL = process.env.E2E_SCCG_ADMIN_EMAIL || "jfridoy@mysccg.de";
const SCCG_PASSWORD = process.env.E2E_SCCG_ADMIN_PASSWORD || "Portal1!";

test("Assign Session loads session header + agenda from the SessionTemplates list", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/login", { waitUntil: "networkidle" });
  const email = page.locator('input[type="email"]').first();
  const password = page.locator('input[type="password"]').first();
  // Late hydration can reset controlled inputs, so re-fill until both values stick
  await expect(async () => {
    await email.fill(SCCG_EMAIL);
    await password.fill(SCCG_PASSWORD);
    await expect(email).toHaveValue(SCCG_EMAIL, { timeout: 1_000 });
    await expect(password).toHaveValue(SCCG_PASSWORD, { timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 60_000 });

  await page.goto("/sccg/assign-expert", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: /Assign Expert/i }).first()).toBeVisible({ timeout: 60_000 });

  // Pick the first candidate in the searchable combobox (options render as buttons below the search box)
  await page.getByRole("button", { name: /Select Candidate/i }).first().click();
  const search = page.getByPlaceholder("Search candidate name...");
  await expect(search).toBeVisible();
  await search.locator("xpath=ancestor::div[1]/following-sibling::div[1]//button").first().click();

  const typeSelect = page.locator("select").filter({ has: page.locator('option[value="Student Visa"]') }).first();
  const sessionSelect = page.locator("select").filter({ has: page.locator('option[value="0"]') }).first();
  const title = page.getByPlaceholder(/Profile Assessment & Vocational/i);
  const agenda = page.getByPlaceholder(/Auto-populated session agenda/i);

  await expect(typeSelect.locator("option")).toHaveText(["Ausbildung / Opportunity Card", "Student Visa"]);

  await typeSelect.selectOption("Student Visa");
  await sessionSelect.selectOption("4");
  await expect(title).toHaveValue("3rd Academic Session on Advance Application Support");
  await expect(agenda).toHaveValue(/• Tailor applications to specific university programs\.\n• Review application documents for completeness and quality\./);

  await sessionSelect.selectOption("1");
  await expect(title).toHaveValue("Profile Assessment");
  await expect(agenda).toHaveValue("• Academic profile evaluation\n• Eligibility checking\n• Career pathway consultation\n• University & course suggestion");

  // Switching candidate type re-applies the template for the selected session
  await typeSelect.selectOption("Ausbildung / Opportunity Card");
  await expect(title).toHaveValue("Profile Assessment");
  await expect(agenda).toHaveValue(/• Job sector consultation$/);

  await sessionSelect.selectOption("4");
  await expect(title).toHaveValue("3rd Professional Session on Interview Preparation & LinkedIn Optimization");
  await expect(agenda).toHaveValue(/• Enhance LinkedIn profile to boost visibility to recruiters\.$/);

  await sessionSelect.selectOption("5");
  await expect(title).toHaveValue("4th Professional Session on Final Review & Career Strategy");
  await expect(agenda).toHaveValue(/Assess the list of target companies compiled during Session 1\./);
});
