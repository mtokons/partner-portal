import { test, expect, Page } from "@playwright/test";

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || "https://portal.mysccg.de";
const ADMIN_EMAIL = "qa.admin@mysccg.de";
const PASSWORD = "Portal1!";

// Minimal 1x1 transparent PNG — just needs to be a valid image file for upload.
const TINY_PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAA=";

async function loginAdmin(page: Page) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
  await page.locator('input[type="email"]').first().fill(ADMIN_EMAIL);
  await page.locator('input[type="password"]').first().fill(PASSWORD);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL(/\/admin/, { timeout: 30_000 });
}

test("Admin sees Job & Ausbildung menu group with scanner + directory links", async ({ page }) => {
  await loginAdmin(page);
  await page.goto(`${BASE_URL}/admin/dashboard`, { waitUntil: "domcontentloaded" });
  await expect(page.locator('a[href="/admin/job-fair-scan"]').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('a[href="/admin/job-partners"]').first()).toBeVisible();
  await expect(page.locator('a[href="/admin/ausbildung-partners"]').first()).toBeVisible();
});

test("Scanner page loads with capture buttons", async ({ page }) => {
  await loginAdmin(page);
  await page.goto(`${BASE_URL}/admin/job-fair-scan`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("text=Job Fair Scanner").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("text=Take Photo").first()).toBeVisible();
  await expect(page.locator("text=Upload from Gallery").first()).toBeVisible();
});

test("Scan, save a job-segment stakeholder, and find it in Job Partners directory", async ({ page }) => {
  test.setTimeout(120_000);
  await loginAdmin(page);
  await page.goto(`${BASE_URL}/admin/job-fair-scan`, { waitUntil: "domcontentloaded" });

  const uniqueCompany = `E2E Job Fair Co ${Date.now()}`;

  // Upload a photo via the gallery (no-camera) input.
  await page.locator('input[type="file"]').nth(1).setInputFiles({
    name: "card.png",
    mimeType: "image/png",
    buffer: Buffer.from(TINY_PNG_BASE64, "base64"),
  });

  // Fill the form manually (segment defaults to "job"); skip AI extraction for determinism.
  const fieldInput = (labelText: string) => page.getByText(labelText, { exact: false }).locator("..").locator("input").first();
  await fieldInput("Company Name").fill(uniqueCompany);
  await fieldInput("Contact Person").fill("E2E Contact Person");
  await page.locator('input[type="email"]').first().fill(`e2e.jobfair.${Date.now()}@example.com`);
  await fieldInput("Phone").fill("+49 151 1234567");

  await page.locator('button:has-text("Save to SharePoint")').click();
  await expect(page.getByText("Saved", { exact: false }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(uniqueCompany, { exact: false }).first()).toBeVisible();

  // Verify it shows up in the Job Partners directory.
  await page.goto(`${BASE_URL}/admin/job-partners`, { waitUntil: "domcontentloaded" });
  await page.locator('input[placeholder*="Search company"]').fill(uniqueCompany);
  await expect(page.locator(`text=${uniqueCompany}`).first()).toBeVisible({ timeout: 20_000 });

  // Open the detail drawer and check contact info rendered.
  await page.locator(`text=${uniqueCompany}`).first().click();
  await expect(page.locator("text=E2E Contact Person").first()).toBeVisible();
});
