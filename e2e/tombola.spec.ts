import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function createCardViaMiniPicker(
  page: Page,
  label: string,
  entries: Array<{ row: number; col: number; num: number }>,
  withPhoto = false,
) {
  await page.getByRole('button', { name: '+ Aggiungi Cartella' }).click();
  const editorDialog = page.locator('dialog[open]').last();
  await editorDialog.getByLabel('Nome cartella').fill(label);

  if (withPhoto) {
    // 1x1 PNG buffer uploaded to file input -> downscaled to JPEG by media/photo.ts
    const png1x1 = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    );
    await editorDialog.locator('input[type="file"]').setInputFiles({
      name: 'cartella.png',
      mimeType: 'image/png',
      buffer: png1x1,
    });
    await expect(editorDialog.getByAltText(`Anteprima foto ${label}`)).toBeVisible();
  }

  for (const { row, col, num } of entries) {
    await editorDialog.getByRole('button', { name: new RegExp(`^Riga ${row + 1} colonna ${col + 1}:`) }).click();
    const picker = page.locator('dialog[open]').last();
    if (col === 8) {
      await expect(picker.getByText('Decina colonna: 11 numeri')).toBeVisible();
    }
    await picker.getByRole('button', { name: String(num), exact: true }).click();
  }

  await editorDialog.getByRole('button', { name: 'Salva Cartella' }).click();
  await expect(page.getByRole('heading', { name: label })).toBeVisible();
}

test.describe('Tombola Segnaposto Offline — Critical Flows', () => {
  test('1) Creates card with mini-picker (incl. col 8, Tutti 1-90, Vuota/Cancella) + photo and persists across offline reload', async ({
    page,
    context,
  }) => {
    await page.goto('/');

    // Wait for SW registration ready before testing offline reload
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });

    await createCardViaMiniPicker(
      page,
      'Cartella Foto',
      [
        { row: 0, col: 0, num: 5 },
        { row: 0, col: 8, num: 90 },
      ],
      true,
    );

    // Open edit to verify "Tutti 1-90" & "Vuota / Cancella"
    await page.getByRole('button', { name: 'Modifica celle' }).click();
    const editor = page.locator('dialog[open]').last();
    await editor.getByRole('button', { name: /^Riga 1 colonna 2:/ }).click();
    let picker = page.locator('dialog[open]').last();
    await picker.getByRole('button', { name: /Tutti 1-90/ }).click();
    await picker.getByRole('button', { name: '77', exact: true }).click();
    await expect(editor.getByRole('button', { name: /^Riga 1 colonna 2: 77$/ })).toBeVisible();

    await editor.getByRole('button', { name: /^Riga 1 colonna 2: 77$/ }).click();
    picker = page.locator('dialog[open]').last();
    await picker.getByRole('button', { name: 'Vuota / Cancella' }).click();
    await expect(editor.getByRole('button', { name: /^Riga 1 colonna 2: vuota$/ })).toBeVisible();
    await editor.getByRole('button', { name: 'Salva Cartella' }).click();

    // Go offline & reload from Service Worker + IndexedDB
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Cartella Foto' })).toBeVisible();
    await expect(page.getByText('Foto OK')).toBeVisible();
    await context.setOffline(false);
  });

  test('2) Keypad validation (07->7, 0/00/91 disabled, duplicate toast), direct tap, Undo, and Radar', async ({
    page,
  }) => {
    await page.goto('/');

    await createCardViaMiniPicker(page, 'Cartella Radar', [
      { row: 0, col: 0, num: 7 },
      { row: 0, col: 1, num: 14 },
    ]);

    const segnaBtn = page.getByRole('button', { name: 'Segna', exact: true });
    await expect(segnaBtn).toBeDisabled();

    // "0" and "00" keep Segna disabled
    await page.locator('footer').getByRole('button', { name: '0', exact: true }).click();
    await expect(segnaBtn).toBeDisabled();
    await page.locator('footer').getByRole('button', { name: '0', exact: true }).click();
    await expect(segnaBtn).toBeDisabled();

    // "91" keeps Segna disabled
    await page.locator('footer').getByRole('button', { name: '9', exact: true }).click();
    await page.locator('footer').getByRole('button', { name: '1', exact: true }).click();
    await expect(segnaBtn).toBeDisabled();

    // "07" normalizes to 7 and enables Segna
    await page.locator('footer').getByRole('button', { name: '0', exact: true }).click();
    await page.locator('footer').getByRole('button', { name: '7', exact: true }).click();
    await expect(segnaBtn).toBeEnabled();
    await segnaBtn.click();

    // Radar should show 14 at -1 for Ambo
    await expect(page.getByText(/Ti serve il 14 su Cartella Radar per Ambo/)).toBeVisible();

    // Re-entering 7 shows duplicate toast
    await page.locator('footer').getByRole('button', { name: '7', exact: true }).click();
    await segnaBtn.click();
    await expect(page.getByText('Numero 7 già uscito')).toBeVisible();

    // Undo removes 7
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.getByText(/0\/90 estratti/)).toBeVisible();

    // Direct tap marks 7, second tap asks confirmation and removes it
    await page.getByRole('button', { name: 'Cartella Radar numero 7' }).click();
    await expect(page.getByText(/Ti serve il 14 su Cartella Radar per Ambo/)).toBeVisible();
    await page.getByRole('button', { name: 'Cartella Radar numero 7 segnato' }).click();
    const confirmDialog = page.locator('dialog[open]').last();
    await confirmDialog.getByRole('button', { name: 'Rimuovi numero' }).click();
    await expect(page.getByText(/0\/90 estratti/)).toBeVisible();
  });

  test('3) Simultaneous prize queue, Tabelloniere view with digital 3x9 fallback (no photo), and photo view', async ({
    page,
  }) => {
    await page.goto('/');

    // Card without photo: 1 row of 2 numbers -> drawing 1, 12 completes Ambo AND Tombola simultaneously!
    await createCardViaMiniPicker(
      page,
      'Cartella Senza Foto',
      [
        { row: 0, col: 0, num: 1 },
        { row: 0, col: 1, num: 12 },
      ],
      false,
    );

    // Mark Terna/Quaterna/Cinquina as already won by others
    await page.getByRole('button', { name: 'Terna', exact: true }).click();
    await page.getByRole('button', { name: 'Quaterna', exact: true }).click();
    await page.getByRole('button', { name: 'Cinquina', exact: true }).click();

    await page.getByRole('button', { name: 'Cartella Senza Foto numero 1', exact: true }).click();
    await page.getByRole('button', { name: 'Cartella Senza Foto numero 12', exact: true }).click();

    // Prize queue: 1 of 2 (Tombola first, then Ambo)
    const modal = page.locator('dialog[open]').last();
    await expect(modal.getByText('Premio 1 di 2')).toBeVisible();
    await expect(modal.getByRole('heading', { name: 'TOMBOLA!' })).toBeVisible();

    // Open Tabelloniere without photo -> shows digital 3x9 fallback + "Nessuna foto salvata"
    await modal.getByRole('button', { name: 'Mostra al Tabelloniere' }).click();
    await expect(modal.getByText('Nessuna foto salvata')).toBeVisible();
    await expect(modal.getByRole('region', { name: 'Griglia verifica Cartella Senza Foto' })).toBeVisible();

    await modal.getByRole('button', { name: 'Segna premio vinto' }).click();

    // Second item in queue: Ambo -> mark as already won by others
    await expect(modal.getByRole('heading', { name: 'AMBO!' })).toBeVisible();
    await modal.getByRole('button', { name: 'Già vinto da altri' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);

    // Now test Tabelloniere WITH photo
    await page.getByRole('button', { name: 'Nuova Partita' }).click();
    await page.locator('dialog[open]').last().getByRole('button', { name: 'Azzera partita' }).click();

    await createCardViaMiniPicker(
      page,
      'Cartella Con Foto',
      [
        { row: 0, col: 2, num: 22 },
        { row: 0, col: 3, num: 33 },
      ],
      true,
    );
    await page.getByRole('button', { name: 'Cartella Con Foto numero 22' }).click();
    await page.getByRole('button', { name: 'Cartella Con Foto numero 33' }).click();
    const photoModal = page.locator('dialog[open]').last();
    await photoModal.getByRole('button', { name: 'Mostra al Tabelloniere' }).click();
    await expect(photoModal.getByAltText('Foto originale Cartella Con Foto')).toBeVisible();
    await photoModal.getByRole('button', { name: 'Segna premio vinto' }).click();
  });

  test('4) Nuova Partita resets draws/prizes keeping cards, and allowSameRowUpgrade toggle updates Radar', async ({
    page,
  }) => {
    await page.goto('/');

    await createCardViaMiniPicker(page, 'Cartella Regole', [
      { row: 0, col: 0, num: 1 },
      { row: 0, col: 1, num: 12 },
      { row: 0, col: 2, num: 23 },
      { row: 1, col: 0, num: 2 },
    ]);

    // Win Ambo on row 0
    await page.getByRole('button', { name: 'Cartella Regole numero 1', exact: true }).click();
    await page.getByRole('button', { name: 'Cartella Regole numero 12', exact: true }).click();
    await page.locator('dialog[open]').last().getByRole('button', { name: 'Segna premio vinto' }).click();

    // With allowSameRowUpgrade ON (default), 23 is hot for Terna
    await expect(page.getByText(/Ti serve il 23 su Cartella Regole per Terna/)).toBeVisible();

    // Toggle allowSameRowUpgrade OFF -> row 0 is locked, 23 is no longer hot for Terna
    await page.getByRole('button', { name: 'Regole', exact: true }).click();
    const rulesDialog = page.locator('dialog[open]').last();
    await rulesDialog.getByLabel(/Stessa riga può vincere premi superiori/).click();
    await rulesDialog.getByRole('button', { name: 'Chiudi' }).click();
    await expect(page.getByText(/Ti serve il 23 su Cartella Regole per Terna/)).toHaveCount(0);

    // Nuova Partita clears draws/prizes while keeping Cartella Regole
    await page.getByRole('button', { name: 'Nuova Partita' }).click();
    await page.locator('dialog[open]').last().getByRole('button', { name: 'Azzera partita' }).click();
    await expect(page.getByText(/0\/90 estratti/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Cartella Regole' })).toBeVisible();
  });

  test('5) Prepares offline OCR assets, scans real card photo offline in Web Worker, and shows cell crop in DecadePicker', async ({
    page,
    context,
  }) => {
    await page.goto('/');

    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });

    // Prepare offline OCR cache (~10 MB)
    await page.getByRole('button', { name: 'Regole', exact: true }).click();
    const rulesDialog = page.locator('dialog[open]').last();
    await rulesDialog.getByRole('button', { name: 'Prepara scanner offline' }).click();
    await expect(
      rulesDialog.getByText('Pronto offline', { exact: true }),
    ).toBeVisible({ timeout: 25_000 });
    await rulesDialog.getByRole('button', { name: 'Chiudi' }).click();

    // Go offline and scan a real Tombola card via Web Worker
    await context.setOffline(true);

    await page.getByRole('button', { name: '+ Aggiungi Cartella' }).click();
    const editor = page.locator('dialog[open]').last();
    await editor.getByLabel('Nome cartella').fill('Cartella N35 OCR');
    await editor.getByRole('button', { name: 'Scansiona con OCR' }).click();

    const scannerDialog = page.locator('dialog[open]').last();
    const fixturePath = path.join(__dirname, 'fixtures', 'card-04-grid.jpg');
    await scannerDialog.getByTestId('scanner-file-input').setInputFiles(fixturePath);

    for (let i = 0; i < 4; i++) {
      await expect(scannerDialog.getByTestId(`corner-handle-${i}`)).toBeVisible();
    }

    await scannerDialog.getByRole('button', { name: 'Scansiona griglia (OCR)' }).click();

    await expect(editor.getByText(/Scansione completata/)).toBeVisible({ timeout: 25_000 });

    const gridRegion = editor.getByRole('region', { name: 'Griglia cartella 3 per 9' });
    const filledCount = await gridRegion.locator('button:not(:has-text("·"))').count();
    expect(filledCount).toBeGreaterThanOrEqual(12);

    // Check iconic numbers from card N° 35
    for (const num of ['21', '36', '53', '62', '80', '84']) {
      await expect(gridRegion.getByRole('button', { name: new RegExp(`: ${num}(?: |$)`) })).toBeVisible();
    }

    // Open DecadePicker on cell (0,2) = 21 and verify original cell crop preview
    await gridRegion.getByRole('button', { name: /^Riga 1 colonna 3: 21/ }).click();
    const picker = page.locator('dialog[open]').last();
    await expect(picker.getByText('Ritaglio foto originale')).toBeVisible();
    await expect(picker.getByAltText('Ritaglio cella R1 C3')).toBeVisible();
    await picker.getByRole('button', { name: 'Chiudi' }).click();

    await editor.getByRole('button', { name: 'Salva Cartella' }).click();
    await expect(page.getByRole('heading', { name: 'Cartella N35 OCR' })).toBeVisible();

    await context.setOffline(false);
  });
});
