import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { compareImages, renderReport } from './doc-shot-check.mjs';

function solidPng(red, green, blue, width = 3) {
  const image = new PNG({ width, height: 3 });
  for (let index = 0; index < image.data.length; index += 4) {
    image.data.set([red, green, blue, 255], index);
  }
  return PNG.sync.write(image);
}

test('identical captures produce no pixel diff', () => {
  const screenshot = solidPng(40, 60, 170);
  assert.deepEqual(compareImages(screenshot, screenshot), { changedPixels: 0, totalPixels: 9, diff: null });
});

test('visible changes produce a pixel count and an embedded diff image', () => {
  const before = solidPng(0, 0, 0);
  const after = solidPng(255, 255, 255);
  const result = compareImages(before, after);
  assert.equal(result.changedPixels, 9);
  assert.equal(PNG.sync.read(result.diff).width, 3);

  const report = renderReport({ name: '<Billing>', before, after, ...result });
  assert.match(report, /&lt;Billing&gt;/);
  assert.match(report, /Screenshot changed/);
  assert.equal(report.match(/data:image\/png;base64,/g).length, 3);
});

test('image dimensions must agree', () => {
  assert.throws(
    () => compareImages(solidPng(0, 0, 0, 4), solidPng(0, 0, 0)),
    /same dimensions/
  );
});
