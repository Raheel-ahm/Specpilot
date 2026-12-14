import { test, expect } from '@playwright/test';

test.describe('Client Portal Authentication, Documents & Consultation (FR1.2, FR3.1, FR4.1)', () => {
  test('ATC-27: Client login page validates email/password and rejects invalid credentials', async ({ page }) => {
    await page.goto('/client/login');

    // Empty submission validation
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText('Email address is required.')).toBeVisible();
    await expect(page.getByText('Password is required.')).toBeVisible();

    // Invalid email validation
    await page.locator('input[type="email"]').fill('invalid-client-email');
    await page.locator('input[type="password"]').fill('TestPass123!');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText('Please enter a valid email address.')).toBeVisible();

    // Valid format but wrong credentials
    await page.locator('input[type="email"]').fill('nonexistent.client@example.com');
    await page.locator('input[type="password"]').fill('WrongPass123!');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/client\/login/);
    await expect(page.getByText('Sign In Failed')).toBeVisible();
  });

  test('ATC-28: Client invitation page handles invalid token and displays invite activation UI in preview', async ({ page }) => {
    // Invalid token check on live route
    await page.goto('/client/invite/invalid-test-token-12345');
    await expect(page.locator('body')).toContainText(/invalid|expired|unable/i);

    // Valid invite preview state check
    await page.goto('/dev/client-preview/invite');
    await expect(page.locator('body')).toContainText(/accept|activate|password/i);
  });

  test('ATC-29: Client Documents & Images workspace renders upload dropzone and supported file types', async ({ page }) => {
    await page.goto('/dev/client-preview/dashboard/documents');
    await expect(page.getByText('Drag and drop files here, or click to browse')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Browse Files' })).toBeVisible();
    await expect(page.getByText(/Supported: PDF/i)).toBeVisible();
  });

  test('ATC-30: Client AI Consultation workspace renders chat composer, project context, and history', async ({ page }) => {
    await page.goto('/dev/client-preview/dashboard/consultation');
    await expect(page.getByRole('textbox', { name: 'Consultation message' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Project Context' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Conversation History' })).toBeVisible();
  });
});
