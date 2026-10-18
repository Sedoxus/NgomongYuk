import { test, expect } from '@playwright/test';

test.describe('NgomongYuk E2E Voice Ordering Workflow', () => {
  test('Skenario 1: Primary Order Flow (Pesan -> Ringkasan -> Konfirmasi Suara -> Kitchen Live SSE & Bump Transitions)', async ({
    context,
  }) => {
    // 1. Buka tab Kitchen terlebih dahulu untuk memastikan koneksi SSE aktif
    const kitchenPage = await context.newPage();
    await kitchenPage.goto('/kitchen');
    await expect(kitchenPage.getByRole('heading', { name: 'DAPUR' })).toBeVisible();

    // 2. Buka tab Order
    const orderPage = await context.newPage();
    await orderPage.goto('/order');

    // Pastikan session sudah siap (banner phase 'collecting' muncul)
    await expect(orderPage.getByText('Pesanan sedang dikumpulkan')).toBeVisible({
      timeout: 15_000,
    });
    const debugInput = orderPage.locator('#debug-order-text');
    await expect(debugInput).toBeEnabled();

    // 3. Tambahkan 2 Ayam Crispy via debug text input
    await debugInput.fill('saya mau dua ayam crispy');
    await orderPage.getByRole('button', { name: 'Kirim teks uji' }).click();

    // Verifikasi item masuk ke struk
    const receipt = orderPage.locator('aside');
    await expect(receipt.getByText('Ayam Crispy', { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(receipt.getByText('2×', { exact: true })).toBeVisible();
    await expect(receipt.getByText('Rp36.000').first()).toBeVisible();

    // 4. Minta ringkasan pesanan ("itu aja")
    await debugInput.fill('itu aja');
    await orderPage.getByRole('button', { name: 'Kirim teks uji' }).click();

    // Verifikasi phase berpindah ke awaiting_confirmation
    await expect(orderPage.getByText('Periksa pesanan Anda')).toBeVisible({ timeout: 15_000 });

    // 5. Konfirmasi pesanan dengan suara ("iya, kirim")
    await debugInput.fill('iya, kirim');
    await orderPage.getByRole('button', { name: 'Kirim teks uji' }).click();

    // Verifikasi phase berpindah ke submitted
    await expect(orderPage.getByText('Pesanan sudah dikirim ke dapur')).toBeVisible({
      timeout: 15_000,
    });

    // Ambil nomor pesanan dari summary card
    const orderNumberEl = orderPage.locator('#order-summary-title ~ p span');
    await expect(orderNumberEl).toBeVisible();
    const orderNumber = (await orderNumberEl.innerText()).trim();
    expect(orderNumber).toBeTruthy();

    // 6. Verifikasi di tab Kitchen: order baru muncul secara live via SSE tanpa refresh!
    await kitchenPage.bringToFront();
    const kitchenTile = kitchenPage.locator('button', { hasText: orderNumber });
    await expect(kitchenTile).toBeVisible({ timeout: 15_000 });
    await expect(kitchenTile).toContainText('Ayam Crispy');
    await expect(kitchenTile).toContainText('Pesanan Masuk');

    // 7. Bump transisi 1: submitted -> preparing (Mulai Masak)
    await kitchenTile.click();
    await expect(kitchenTile).toContainText('Sedang Dimasak', { timeout: 10_000 });

    // 8. Bump transisi 2: preparing -> ready (Siap Saji)
    await kitchenTile.click();
    await expect(kitchenTile).toContainText('Siap Disajikan', { timeout: 10_000 });

    // 9. Bump transisi 3: ready -> completed (Selesaikan)
    await kitchenTile.click();
    // Setelah selesai, order harus hilang dari active board
    await expect(kitchenTile).not.toBeVisible({ timeout: 10_000 });
  });

  test('Skenario 2: Rekomendasi Menu & Follow-Up menu_ref', async ({ page }) => {
    await page.goto('/order');
    await expect(page.getByText('Pesanan sedang dikumpulkan')).toBeVisible({ timeout: 15_000 });

    const debugInput = page.locator('#debug-order-text');
    await expect(debugInput).toBeEnabled();

    // Tanya rekomendasi menu manis
    await debugInput.fill('yang manis apa');
    await page.getByRole('button', { name: 'Kirim teks uji' }).click();

    // Respons asisten muncul dengan rekomendasi
    const assistantResponse = page.locator('section[aria-label="Respons asisten"]');
    await expect(assistantResponse).toBeVisible({ timeout: 15_000 });
    const responseText = await assistantResponse.innerText();
    expect(responseText.length).toBeGreaterThan(0);

    // Follow-up dengan referensi nomor urut: "yang pertama satu"
    await debugInput.fill('yang pertama satu');
    await page.getByRole('button', { name: 'Kirim teks uji' }).click();

    // Verifikasi struk terisi 1 item dari rekomendasi
    await expect(page.locator('aside ul > li')).toHaveCount(1, { timeout: 15_000 });
  });

  test('Skenario 3: Edge Case / Kalimat Ambigu Meminta Klarifikasi', async ({ page }) => {
    await page.goto('/order');
    await expect(page.getByText('Pesanan sedang dikumpulkan')).toBeVisible({ timeout: 15_000 });

    const debugInput = page.locator('#debug-order-text');

    // Kirim ucapan di luar menu yang memicu low confidence / clarification
    await debugInput.fill('saya mau beli helm');
    await page.getByRole('button', { name: 'Kirim teks uji' }).click();

    // Asisten merespons meminta klarifikasi dan keranjang tidak kemasukan menu random
    const assistantResponse = page.locator('section[aria-label="Respons asisten"]');
    await expect(assistantResponse).toBeVisible({ timeout: 15_000 });
    await expect(assistantResponse).toContainText('Maaf, aku belum yakin');
    await expect(page.getByText('Belum ada pesanan')).toBeVisible();
  });

  test('Skenario 4: Pembatalan Pesanan (Cancellation Flow)', async ({ page }) => {
    await page.goto('/order');
    await expect(page.getByText('Pesanan sedang dikumpulkan')).toBeVisible({ timeout: 15_000 });

    const debugInput = page.locator('#debug-order-text');

    // Pesan 1 Air Mineral
    await debugInput.fill('saya mau satu air mineral');
    await page.getByRole('button', { name: 'Kirim teks uji' }).click();
    const receipt = page.locator('aside');
    await expect(receipt.getByText('Air Mineral', { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(receipt.getByText('1×', { exact: true })).toBeVisible();

    // Batalkan pesanan
    await debugInput.fill('batalin pesanannya');
    await page.getByRole('button', { name: 'Kirim teks uji' }).click();

    // Verifikasi banner menunjukkan cancelled dan tombol Mulai Pesanan Baru aktif
    await expect(page.getByText('Pesanan dibatalkan')).toBeVisible({ timeout: 15_000 });
    const newOrderBtn = page.getByRole('button', { name: 'Mulai Pesanan Baru' });
    await expect(newOrderBtn).toBeEnabled();

    // Klik Mulai Pesanan Baru
    await newOrderBtn.click();
    await expect(page.getByText('Pesanan sedang dikumpulkan')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Belum ada pesanan')).toBeVisible();
  });

  test('Skenario 5: Voice Controls & UI Preferences (Mute Toggle & Mic Button)', async ({
    page,
  }) => {
    await page.goto('/order');
    await expect(page.getByText('Pesanan sedang dikumpulkan')).toBeVisible({ timeout: 15_000 });

    // Verifikasi tombol Mute/Unmute jika TTS didukung browser
    const muteBtn = page.locator('button[aria-label*="suara asisten"]');
    if (await muteBtn.isVisible()) {
      await expect(muteBtn).toContainText('Suara Aktif');
      await muteBtn.click();
      await expect(muteBtn).toContainText('Bisu');
      await muteBtn.click();
      await expect(muteBtn).toContainText('Suara Aktif');
    }

    // Verifikasi tombol mikrofon render dengan benar
    const micBtn = page.getByRole('button', { name: 'Mulai mendengarkan' });
    await expect(micBtn).toBeVisible();
    await expect(micBtn).toBeEnabled();
  });
});
