export const name = 'Billing settings';

export async function run(page) {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Billing' }).click();
  await page.getByRole('heading', { name: 'Plan and billing' }).waitFor();
}
