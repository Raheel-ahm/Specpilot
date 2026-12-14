import { test, expect } from '@playwright/test';

const uniqueSuffix = Date.now();
const engineerEmail = `pw.engineer.${uniqueSuffix}@example.com`;
const engineerPassword = 'SpecPilot@2026';

test.describe('Authentication & Role-Based Access Control (FR1.1, FR1.2, FR1.5)', () => {
  test('ATC-20: Manager login form validates empty and invalid email inputs', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign In to Your Account' })).toBeVisible();

    // Submit empty form
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText('Email address is required.')).toBeVisible();
    await expect(page.getByText('Password is required.')).toBeVisible();

    // Enter invalid email format
    await page.locator('#login-email').fill('abc.gmail.com');
    await page.locator('#login-password').fill('SomePass123!');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText('Please enter a valid email address.')).toBeVisible();
  });

  test('ATC-21: Manager registration validates password rules and redirects to Manager Dashboard', async ({ page }) => {
    await page.goto('/register');

    // Negative check: mismatched / weak password
    await page.locator('input[name="name"]').fill('Playwright Engineer');
    await page.locator('input[name="email"]').fill(engineerEmail);
    await page.locator('input[name="password"]').fill('weak');
    await page.locator('input[name="confirmPassword"]').fill('mismatch');
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page.getByText('Password must satisfy all five requirements below.')).toBeVisible();
    await expect(page.getByText('Passwords do not match.')).toBeVisible();

    // Positive check: valid registration
    await page.locator('input[name="password"]').fill(engineerPassword);
    await page.locator('input[name="confirmPassword"]').fill(engineerPassword);
    await page.getByRole('button', { name: /create account/i }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole('heading', { name: 'Manager Overview' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Manager dashboard navigation' })).toBeVisible();
  });

  test('ATC-22: Manager login rejects invalid credentials with error notification', async ({ page }) => {
    await page.goto('/login');
    await page.locator('#login-email').fill(engineerEmail);
    await page.locator('#login-password').fill('WrongPassword@999');
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText('Sign In Failed')).toBeVisible();
  });

  test('ATC-23: Manager sign out opens confirmation modal and terminates session', async ({ page }) => {
    await page.goto('/login');
    await page.locator('#login-email').fill(engineerEmail);
    await page.locator('#login-password').fill(engineerPassword);
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await expect(page.getByRole('button', { name: 'Logout' })).toBeHidden();
    await page.getByRole('button', { name: 'Profile menu' }).click();
    await expect(page.locator('#manager-profile')).toContainText(engineerEmail);
    await page.getByRole('button', { name: 'Logout' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Sign out of SpecPilot?')).toBeVisible();

    // Confirm sign out
    await dialog.getByRole('button', { name: 'Sign Out', exact: true }).click();
    await expect(page).toHaveURL(/\/login/);

    // Verify protected route is no longer accessible after logout
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });

  test('ATC-24: Unauthenticated and cross-role access to protected portals is blocked', async ({ page }) => {
    // Unauthenticated manager route
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);

    // Unauthenticated client route
    await page.goto('/client/dashboard/overview');
    await expect(page).toHaveURL(/\/client\/login/);

    // Register as engineer and verify client portal still redirects to /client/login
    const rbacEmail = `pw.rbac.${uniqueSuffix}@example.com`;
    await page.goto('/register');
    await page.locator('input[name="name"]').fill('RBAC Engineer');
    await page.locator('input[name="email"]').fill(rbacEmail);
    await page.locator('input[name="password"]').fill(engineerPassword);
    await page.locator('input[name="confirmPassword"]').fill(engineerPassword);
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/client/dashboard/overview');
    await expect(page).toHaveURL(/\/client\/login/);
  });
});
