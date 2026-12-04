import { test, expect } from "@playwright/test";

const globalPapers = [
  { id: 170, title: "Forensic Chemistry PYQ 1", filename: "SEC_Forensic_Chemistry_1_DUPYQHUB.pdf" },
  { id: 400, title: "Financial Literacy PYQ 2", filename: "VAC_Financial_Literacy_2_DUPYQHUB.pdf" },
  { id: 171, title: "EVS sem 1 PYQ 1", filename: "AEC_EVS_sem_1_1_DUPYQHUB.pdf" },
  { id: 186, title: "EVS sem 2 PYQ 1", filename: "AEC_EVS_sem_2_1_DUPYQHUB.pdf" },
  { id: 255, title: "Programming using C++ PYQ 1", filename: "GE_Programming_using_C++_1_DUPYQHUB.pdf" },
];

for (const { id, filename } of [
  ...globalPapers,
  { id: 172, filename: "LS_Sem1_Botany_DSC_2024_DUPYQHUB.pdf" },
  { id: 370, filename: "LS_Sem3_DSE_Botany_DSE_2025_DUPYQHUB.pdf" },
]) {
  test(`paper ${id} downloads as ${filename}`, async ({ request }) => {
    const response = await request.get(`/api/papers/${id}/pdf?download=1`, { headers: { Range: "bytes=0-4" } });
    expect([200, 206]).toContain(response.status());
    expect(response.headers()["content-disposition"]).toBe(`attachment; filename="${filename}"`);
    expect((await response.body()).subarray(0, 5).toString()).toBe("%PDF-");
  });
}

for (const { id, title, filename } of globalPapers) {
  test(`paper ${id} shares a PDF named ${filename}`, async ({ page }) => {
    // Simulate the OS target while retaining the real viewer and PDF bytes.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "canShare", { value: ({ files }) => files?.[0]?.type === "application/pdf" });
      Object.defineProperty(navigator, "share", { value: ({ title, files }) => {
        const file = files?.[0];
        window.sharedPaper = { title, filename: file?.name, mime: file?.type };
        window.sharedPdfHeader = file?.slice(0, 5).text();
      } });
    });
    await page.goto(`/papers/${id}`);
    await page.getByRole("button", { name: `Share ${title}`, exact: true }).click();
    expect(await page.evaluate(() => window.sharedPaper)).toEqual({ title: filename, filename, mime: "application/pdf" });
    expect(await page.evaluate(() => window.sharedPdfHeader)).toBe("%PDF-");
  });
}

test("global papers keep public page sharing when native file sharing is unavailable", async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "canShare", { value: () => false });
    Object.defineProperty(navigator, "share", { value: (payload) => { window.sharedPaper = payload; } });
  });
  await page.goto("/papers/170");
  await page.getByRole("button", { name: "Share Forensic Chemistry PYQ 1", exact: true }).click();
  expect(await page.evaluate(() => window.sharedPaper)).toMatchObject({
    title: "Forensic Chemistry PYQ 1",
    url: `${baseURL}/papers/170`,
  });
  expect(await page.evaluate(() => window.sharedPaper)).not.toHaveProperty("files");
});
