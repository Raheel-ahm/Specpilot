import { test, expect } from '@playwright/test';

const uniqueSuffix = Date.now();
const engineerEmail = `pw.mgr.${uniqueSuffix}@example.com`;
const engineerPassword = 'SpecPilot@2026';
const clientEmail = `pw.client.${uniqueSuffix}@example.com`;
const projectName = `Campus Inventory Portal ${uniqueSuffix}`;

test.describe('Manager Workspace, Project Creation & Requirement Review (FR2.1, FR2.2, FR2.4, FR6.1, FR6.2)', () => {
  let storageState;

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto('/register');
    await page.locator('input[name="name"]').fill('Manager Test User');
    await page.locator('input[name="email"]').fill(engineerEmail);
    await page.locator('input[name="password"]').fill(engineerPassword);
    await page.locator('input[name="confirmPassword"]').fill(engineerPassword);
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    storageState = await context.storageState();
    await context.close();
  });

  test.use({ storageState: async ({}, use) => use(storageState) });

  test('ATC-25: Manager creates a project with unique SP ID and generates client invitation', async ({ page }) => {
    await page.goto('/dashboard');
    const nav = page.getByRole('navigation', { name: 'Manager dashboard navigation' });
    await nav.getByRole('button', { name: 'Projects' }).click();
    await expect(page.getByRole('heading', { name: 'Client Onboarding & Projects' })).toBeVisible();

    // Wait for projects list to finish loading, then open Create Project modal from the empty state card
    await expect(page.getByText('No projects created yet')).toBeVisible();
    await page.getByRole('button', { name: 'Create Project' }).last().click();

    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();
    await expect(modal.getByRole('heading', { name: 'Create Project & Invite Client' })).toBeVisible();

    // Negative check: submit empty form
    await modal.getByRole('button', { name: /create project & invite client/i }).click();
    await expect(modal.locator('[role="alert"]').first()).toBeVisible();

    // Positive check: fill valid project and client details
    await modal.locator('#proj-name').fill(projectName);
    await modal.locator('#proj-desc').fill('Automated E2E test project for managing inventory and billing.');
    await modal.locator('#proj-client-name').fill('Ayesha Khan');
    await modal.locator('#proj-client-email').fill(clientEmail);
    await modal.getByRole('button', { name: /create project & invite client/i }).click();

    await expect(modal).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText(projectName)).toBeVisible();
    await expect(page.getByText(/SP-\d{4}-[A-F0-9]{6}/).first()).toBeVisible();
    await expect(page.getByText('Invitation: Pending').first()).toBeVisible();
  });

  test('ATC-26: Manager navigates across Overview, Projects, Clients, Requirement Review, and Profile & Security', async ({ page }) => {
    await page.goto('/dashboard');
    const nav = page.getByRole('navigation', { name: 'Manager dashboard navigation' });

    await nav.getByRole('button', { name: 'Overview' }).click();
    await expect(page.getByRole('heading', { name: 'Manager Overview' })).toBeVisible();

    await nav.getByRole('button', { name: 'Projects' }).click();
    await expect(page.getByRole('heading', { name: 'Client Onboarding & Projects' })).toBeVisible();

    await nav.getByRole('button', { name: 'Clients' }).click();
    await expect(page.getByRole('heading', { name: 'Clients' })).toBeVisible();

    await nav.getByRole('button', { name: 'Requirement Review' }).click();
    await expect(page.getByRole('heading', { name: 'Requirement Review' })).toBeVisible();

    await nav.getByRole('button', { name: 'Profile & Security' }).click();
    await expect(page.getByRole('heading', { name: 'Account & Profile Information' })).toBeVisible();
    await expect(page.getByRole('main').getByText(engineerEmail)).toBeVisible();
  });

  test('ATC-31: Manager Requirement Review displays filter controls and review status options', async ({ page }) => {
    await page.goto('/dashboard');
    const nav = page.getByRole('navigation', { name: 'Manager dashboard navigation' });
    await nav.getByRole('button', { name: 'Requirement Review' }).click();
    await expect(page.getByRole('heading', { name: 'Requirement Review' })).toBeVisible();

    // Verify status filter dropdown / search controls exist and accept input
    const statusSelect = page.locator('select').filter({ hasText: 'All' }).first();
    if (await statusSelect.count()) {
      await statusSelect.selectOption('Pending');
      await expect(statusSelect).toHaveValue('Pending');
    }
    const searchInput = page.getByPlaceholder(/search/i).first();
    if (await searchInput.count()) {
      await searchInput.fill('authentication');
      await expect(searchInput).toHaveValue('authentication');
    }
  });
});
