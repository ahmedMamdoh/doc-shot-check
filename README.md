# Doc Shot Check

Check whether a product change makes a documentation screenshot stale. Run the same Playwright steps against two versions of your app and open one report with the before and after screenshots, the number of changed pixels, and a visual diff.

## Try the demo

With Node.js 22 or newer, run the following from a clone of this repository and open `report.html`.

```sh
npm ci
npx playwright install --only-shell chromium
npm run demo
```

The demo opens **Settings**, goes to **Billing**, and compares two versions of the billing panel.

## Check your own page

Create a `flow.mjs` file that exports a Playwright flow. Wait for the screen you want to capture in the final step.

```js
export const name = 'Billing settings';

export async function run(page) {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Billing' }).click();
  await page.getByRole('heading', { name: 'Plan and billing' }).waitFor();
}
```

Start both app versions or use two preview URLs. Then run the checker from the clone.

```sh
node doc-shot-check.mjs \
  --before http://localhost:4173 \
  --after http://localhost:4174 \
  --flow /path/to/flow.mjs \
  --output report.html
```

Both captures run with fresh browser sessions at the same viewport size. The report opens offline and embeds the screenshots. Keep your flow's test data consistent across both versions.

The command returns `0` when it writes the report and `2` on errors. Add `--fail-on-change` to return `1` when a visual change is detected. Add `--channel chrome` to use an installed Chrome instead of Playwright's bundled Chromium.

## GitHub Actions

The included screenshot workflow runs the demo against the base and updated page on pull requests. It uploads the standalone report as the **screenshot-comparison** artifact. Download it from the workflow run and open `report.html`. To use it in your own project, start both app versions in the job and replace the demo command with the CLI command above.

Run `npm test` for the image comparison and report tests. The project is available under the [MIT License](LICENSE).
