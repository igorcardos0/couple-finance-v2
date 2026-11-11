import { PDFDocument, StandardFonts } from 'pdf-lib';
import { expect, test } from 'vitest';
import { anonymizePdfItems, extractPdfTextItems } from '../../../scripts/anonymize/pdf-text';
import { OPTS } from './fixtures';

async function samplePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 200]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('AGATHA SILVA 123.456.789-09 R$ 10,00', { x: 20, y: 100, size: 12, font });
  return doc.save();
}

test('extrai o texto com posição e anonimiza', async () => {
  const items = await extractPdfTextItems(await samplePdf());
  expect(items.length).toBeGreaterThan(0);
  expect(items[0]).toMatchObject({ page: 1 });
  expect(items.map((i) => i.str).join(' ')).toContain('AGATHA');

  const { items: anon } = anonymizePdfItems(items, OPTS);
  const text = anon.map((i) => i.str).join(' ');
  expect(text).not.toMatch(/agatha|silva|123\.456\.789-09/i);
  expect(text).toContain('10,00');
});
