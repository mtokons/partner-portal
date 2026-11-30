import { test, expect, type Page } from "@playwright/test";

// End-to-end coverage for: direct partner landing (no approval step), partner custom referral
// codes within allocation, admin custom-code activity, SCCG promotion codes, and promo + referral
// stacking at checkout. No orders are submitted; created codes are deleted at the end.

const PASSWORD = "Portal1!";
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || "qa.admin@mysccg.de";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || PASSWORD;
const STAMP = Date.now().toString(36).toUpperCase().slice(-6);
// A fresh partner is self-registered each run (also proves sign-up needs no admin approval).
const PARTNER_EMAIL = process.env.E2E_PARTNER_EMAIL || `qa.e2e.partner.${STAMP.toLowerCase()}@mysccg.de`;
const PARTNER_PASSWORD = process.env.E2E_PARTNER_PASSWORD || `QaE2e!${STAMP}`;
const CUSTOM_CODE = `E2EC${STAMP}`;
const PROMO_CODE = `E2EP${STAMP}`;
const CLIENT_NAME = `E2E Client ${STAMP}`;
let adminAvailable = true;

test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

async function waitForHydration(page: Page, selector: string) {
  // Without hydration, submitting triggers a native form GET that clears the inputs (slow dev builds).
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      return !!el && Object.keys(el).some((k) => k.startsWith("__react"));
    },
    selector,
    { timeout: 90_000 }
  );
}

async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login?switch=1", { waitUntil: "load" });
  await waitForHydration(page, "#email");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: /^Sign In/ }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 90_000 });
}

async function loginAdminOrSkip(page: Page) {
  test.skip(!adminAvailable, "QA admin login unavailable");
  try {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  } catch {
    adminAvailable = false;
    test.skip(true, `QA admin login failed for ${ADMIN_EMAIL} — set E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD`);
  }
}

async function openTab(page: Page, name: RegExp, expectText: string | RegExp) {
  // Clicks before hydration are ignored on slow dev builds, so retry until the tab content shows.
  await expect(async () => {
    await page.getByRole("button", { name }).click({ timeout: 10_000 });
    await expect(page.getByText(expectText).first()).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 120_000 });
}

test("new partner self-registers and lands straight on the dashboard (no approval step)", async ({ page }) => {
  test.skip(!!process.env.E2E_PARTNER_EMAIL, "Using a provided partner account");
  await page.goto("/register", { waitUntil: "load" });
  await waitForHydration(page, 'input[placeholder="John Doe"]');
  await page.getByRole("button", { name: /^Partner/ }).first().click();
  await page.getByPlaceholder("John Doe").fill(`QA E2E Partner ${STAMP}`);
  await page.getByPlaceholder("you@example.com").fill(PARTNER_EMAIL);
  await page.getByPlaceholder("+49 170 xxxxxxx").fill("+4917000000000");
  await page.getByPlaceholder("Your company name").fill("QA E2E Agency");
  await page.getByPlaceholder("Min 6 characters").fill(PARTNER_PASSWORD);
  await page.getByPlaceholder("Repeat password").fill(PARTNER_PASSWORD);
  await page.locator('form button[type="submit"]').click();

  await page.waitForURL((url) => !url.pathname.startsWith("/register") || false, { timeout: 120_000 }).catch(() => {});
  if (page.url().includes("/register")) {
    // Fallback screen: account created → sign in normally.
    await expect(page.getByText("Account Created!")).toBeVisible({ timeout: 30_000 });
    await login(page, PARTNER_EMAIL, PARTNER_PASSWORD);
  }
  await page.waitForURL(/\/partner\/dashboard/, { timeout: 120_000 });
  await expect(page).not.toHaveURL(/partner-pending/);
  await expect(page.getByText("Application Received")).toHaveCount(0);
});

test("partner signs in straight to the dashboard with insights and grouped menu", async ({ page }) => {
  await login(page, PARTNER_EMAIL, PARTNER_PASSWORD);
  await page.waitForURL(/\/partner\/dashboard/, { timeout: 90_000 });
  await expect(page).not.toHaveURL(/partner-pending/);

  await expect(page.getByText("Earnings Trend")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Referral Wallet")).toBeVisible();
  await expect(page.getByText("Candidate Pipeline")).toBeVisible();

  for (const group of ["Clients & Candidates", "Sales & Growth", "Money", "Help & Account"]) {
    await expect(page.getByText(group, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByRole("link", { name: /Referral & Promo Codes/ }).first()).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "test-results/e2e-partner-dashboard.png", fullPage: true });

  // The admin-approval page has been removed entirely.
  const legacy = await page.goto("/partner-pending", { waitUntil: "domcontentloaded" });
  expect(legacy?.status()).toBe(404);
});

test("partner creates a custom client code that splits their allocation", async ({ page }) => {
  await login(page, PARTNER_EMAIL, PARTNER_PASSWORD);
  await page.goto("/referrals", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Create a Custom Code for Your Client")).toBeVisible({ timeout: 90_000 });

  const allocationText = await page.getByText(/% commission allocation/).first().innerText();
  const allocation = Number(allocationText.match(/([\d.]+)% commission allocation/)?.[1] || 0);
  expect(allocation).toBe(20);
  // Partner default code: no upfront client discount, full 20% commission.
  await expect(page.getByText(/Your default code gives the client no upfront discount/)).toBeVisible();
  await expect(page.getByText(/5% instant discount/)).toHaveCount(0);

  // Default slider position is 5% client discount → referrer keeps allocation − 5.
  const keep = Math.round((allocation - 5) * 100) / 100;
  await expect(page.getByText("Client saves 5%", { exact: true })).toBeVisible();
  await expect(page.getByText(`You earn ${keep}%`, { exact: true }).first()).toBeVisible();

  await page.getByPlaceholder("e.g. Rahim").fill(CLIENT_NAME);
  await page.getByPlaceholder("Auto-generate").fill(CUSTOM_CODE);
  await page.getByRole("button", { name: /Create 5% Client Code/ }).click();

  await expect(page.getByText("New code ready to share")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(CUSTOM_CODE).first()).toBeVisible();
  await expect(page.getByText(`For ${CLIENT_NAME}`)).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: "test-results/e2e-partner-referrals.png", fullPage: true });
});

test("partner changes their own password and signs in with the new one", async ({ page }) => {
  const NEW_PASSWORD = `QaNew9${STAMP}`;
  await login(page, PARTNER_EMAIL, PARTNER_PASSWORD);
  await page.goto("/account/password", { waitUntil: "load" });
  await expect(page.getByRole("heading", { name: "Change Password" })).toBeVisible({ timeout: 90_000 });
  await waitForHydration(page, "#current-password");

  // Wrong current password is rejected by the server.
  await page.locator("#current-password").fill("WrongPass123");
  await page.locator("#new-password").fill(NEW_PASSWORD);
  await page.locator("#confirm-password").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Your current password is incorrect.")).toBeVisible({ timeout: 60_000 });

  // Weak new password is rejected before submitting.
  await page.locator("#current-password").fill(PARTNER_PASSWORD);
  await page.locator("#new-password").fill("short");
  await page.locator("#confirm-password").fill("short");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText(/New password must be at least 8 characters/)).toBeVisible();

  // Valid change.
  await page.locator("#new-password").fill(NEW_PASSWORD);
  await page.locator("#confirm-password").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("status")).toContainText("Your password has been changed", { timeout: 60_000 });

  // New password works; old one no longer does.
  await login(page, PARTNER_EMAIL, NEW_PASSWORD);
  await page.waitForURL(/\/partner\/dashboard/, { timeout: 90_000 });

  // Account Settings shows the holographic SCCG partner card.
  await page.goto("/partner/settings", { waitUntil: "load" });
  await expect(page.getByRole("img", { name: /SCCG .*partner digital card for/i })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText("Your SCCG Partner Card")).toBeVisible();
  await page.waitForTimeout(1200);
  await page.locator("section", { hasText: "Your SCCG Partner Card" }).screenshot({ path: "test-results/e2e-partner-card.png" });

  await page.goto("/login?switch=1", { waitUntil: "load" });
  await waitForHydration(page, "#email");
  await page.locator("#email").fill(PARTNER_EMAIL);
  await page.locator("#password").fill(PARTNER_PASSWORD);
  await page.getByRole("button", { name: /^Sign In/ }).click();
  await expect(page.getByText(/Incorrect password|incorrect credentials|Invalid/i).first()).toBeVisible({ timeout: 60_000 });
});

test("admin sees custom code activity and creates an SCCG promotion code", async ({ page }) => {
  await loginAdminOrSkip(page);
  await page.goto("/sccg/referrals", { waitUntil: "domcontentloaded" });

  await openTab(page, /Custom Code Activity/, "Custom Client Codes Created by Partners");
  const row = page.locator("tr", { hasText: CUSTOM_CODE });
  await expect(row).toBeVisible({ timeout: 30_000 });
  await expect(row).toContainText(CLIENT_NAME);
  await expect(row).toContainText("5%");

  await openTab(page, /Promo & Referral Codes/, "Promoter Referral & Discount Codes");
  await page.getByRole("button", { name: /Create Promo Code/ }).click();
  await page.getByRole("button", { name: /Promotion code/ }).click();
  await page.getByPlaceholder("e.g. TANVIR15").fill(PROMO_CODE);
  await page.getByRole("button", { name: "Create Promotion Code" }).click();

  await expect(page.getByText(`Promotion code ${PROMO_CODE} is live.`)).toBeVisible({ timeout: 60_000 });
  const promoRow = page.locator("tr", { hasText: PROMO_CODE });
  await expect(promoRow).toContainText("Promo");
  await expect(promoRow).toContainText("10% OFF");
});

test("admin manages partners: sees commission %, edits category/tier/allocation", async ({ page }) => {
  await loginAdminOrSkip(page);
  await page.goto("/admin/partners", { waitUntil: "load" });
  await expect(page.getByRole("heading", { name: "Manage Partners" })).toBeVisible({ timeout: 90_000 });

  await page.getByPlaceholder(/Search name, email, company/).fill(PARTNER_EMAIL);
  const row = page.locator("tr", { hasText: PARTNER_EMAIL });
  await expect(row).toBeVisible({ timeout: 60_000 });
  await expect(row).toContainText("20%"); // default referral allocation

  await expect(async () => {
    await row.getByRole("button", { name: /Edit/ }).click({ timeout: 10_000 });
    await expect(page.getByRole("dialog", { name: "Edit partner" })).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 90_000 });
  const dialog = page.getByRole("dialog", { name: "Edit partner" });
  await dialog.locator("select").nth(0).selectOption("institutional");
  await dialog.locator("select").nth(1).selectOption("Gold");
  await dialog.locator("select").nth(2).selectOption("20");
  await dialog.getByPlaceholder(/Default 20%/).fill("18");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/^Saved /)).toBeVisible({ timeout: 90_000 });

  await expect(row).toContainText("institutional");
  await expect(row).toContainText("Gold");
  await expect(row).toContainText("18%");

  // Persisted: reload and confirm.
  await page.reload({ waitUntil: "load" });
  await page.getByPlaceholder(/Search name, email, company/).fill(PARTNER_EMAIL);
  await expect(row).toContainText("18%", { timeout: 60_000 });
  await expect(row).toContainText("custom");
});

test("checkout applies the promo first, then the referral code on the discounted price", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem("sccg_referral_code");
    localStorage.setItem(
      "marketplace_cart",
      JSON.stringify([
        {
          product: {
            id: "e2e-german-a1",
            sku: "SCCG-LAN-A1",
            name: "German A1",
            description: "E2E",
            unit: "Course",
            sessionsCount: 1,
            retailPriceEur: 140,
            retailPriceBdt: 19800,
            price: 140,
            stock: 99,
            category: "Training & Language",
          },
          quantity: 1,
          effectivePrice: 140,
        },
      ])
    );
  });
  await page.goto("/marketplace/checkout", { waitUntil: "domcontentloaded" });

  const promoInput = page.getByPlaceholder("SCCG promotion code");
  const referralInput = page.getByPlaceholder("Code from your partner / referrer");
  await expect(promoInput).toBeVisible({ timeout: 90_000 });

  // A referral code typed into the promo field is rejected with guidance.
  await promoInput.fill(CUSTOM_CODE);
  await promoInput.locator("xpath=following-sibling::button").click();
  await expect(page.getByText(/is a referral code — please enter it in the Referral code field/)).toBeVisible({ timeout: 60_000 });
  await promoInput.fill("");

  if (!adminAvailable) {
    // Referral only: 5% of €140 = €7 → €133
    await referralInput.fill(CUSTOM_CODE);
    await referralInput.locator("xpath=following-sibling::button").click();
    await expect(page.getByText(/Referred by/)).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText("€133", { exact: true })).toBeVisible();
    return;
  }

  // A promo code typed into the referral field is rejected with guidance.
  await referralInput.fill(PROMO_CODE);
  await referralInput.locator("xpath=following-sibling::button").click();
  await expect(page.getByText(/is a promo code — please enter it in the Promo code field/)).toBeVisible({ timeout: 60_000 });
  await referralInput.fill("");

  // Promo 10% on €140 = €14
  await promoInput.fill(PROMO_CODE);
  await promoInput.locator("xpath=following-sibling::button").click();
  await expect(page.getByText("-€14 off the original price")).toBeVisible({ timeout: 60_000 });

  // Referral 5% on the promo-discounted €126 = €6.30 → €119.70
  await referralInput.fill(CUSTOM_CODE);
  await referralInput.locator("xpath=following-sibling::button").click();
  await expect(page.getByText(/-€6\.3 after promo/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Price after codes")).toBeVisible();
  // Shown in the code breakdown and carried into the payable totals.
  await expect(page.getByText("€119.7", { exact: true }).first()).toBeVisible();
  expect(await page.getByText("€119.7", { exact: true }).count()).toBeGreaterThanOrEqual(2);
});

test("cleanup: admin deletes the E2E codes", async ({ page }) => {
  await loginAdminOrSkip(page);
  await page.goto("/sccg/referrals", { waitUntil: "domcontentloaded" });
  await openTab(page, /Promo & Referral Codes/, "Promoter Referral & Discount Codes");
  page.on("dialog", (d) => d.accept());

  // Remove this run's codes plus any leftovers from interrupted runs.
  await page.getByPlaceholder(/Search promoter name/).fill("E2E");
  const e2eRows = page.locator("tr").filter({ hasText: /E2E[CP][A-Z0-9]{6}/ });
  await expect(page.locator("tr", { hasText: PROMO_CODE })).toBeVisible({ timeout: 30_000 });
  for (let i = 0; i < 20 && (await e2eRows.count()) > 0; i++) {
    const before = await e2eRows.count();
    await e2eRows.first().getByRole("button", { name: /Delete/ }).click();
    await expect.poll(() => e2eRows.count(), { timeout: 60_000 }).toBeLessThan(before);
  }
  await expect(page.locator("tr", { hasText: PROMO_CODE })).toHaveCount(0);
  await expect(page.locator("tr", { hasText: CUSTOM_CODE })).toHaveCount(0);
});
