const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const PDFDocument = require('pdfkit');
const { processDocumentLocally } = require('../src/services/localDocumentExtractor');

test('PDF extraction reads only the requested byte range of a shared buffer', async () => {
  const doc = new PDFDocument();
  const chunks = [];
  doc.on('data', chunk => chunks.push(chunk));
  const done = once(doc, 'end');
  doc.text('The system shall support appointment booking.');
  doc.end();
  await done;
  const pdf = Buffer.concat(chunks);
  const storage = Buffer.alloc(pdf.length + 8192, 65);
  pdf.copy(storage, 4096);
  const buffer = storage.subarray(4096, 4096 + pdf.length);
  const result = await processDocumentLocally({ filename: 'booking.pdf', buffer });
  assert.match(result.cleanedText, /appointment booking/);
  assert.equal(result.pageCount, 1);
});
