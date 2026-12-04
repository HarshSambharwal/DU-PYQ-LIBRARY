import { test, expect } from "@playwright/test";

const categories = ["SEC", "VAC", "AEC", "GE"];
const scopes = ["", "&course=1", "&semester=3", "&course=1&semester=1", "&course=999&semester=999"];
const representative = { SEC: "Life Skill Education", VAC: "Ayurveda & Nutrition", AEC: "HINDI A sem 4", GE: "Programming using C++" };

async function publishedPapers(category) {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !key) throw new Error("Set the public Supabase URL and anonymous key before running the browse tests.");
  const endpoint = new URL("/rest/v1/papers", url);
  endpoint.search = new URLSearchParams({ select: "id,title", category: `eq.${category}` }).toString();
  const response = await fetch(endpoint, { headers: { apikey: key }, signal: AbortSignal.timeout(20_000) });
  expect(response.status).toBe(200);
  return response.json();
}

function paperIds(html) {
  return [...new Set([...html.matchAll(/href="\/papers\/(\d+)"/g)].map(([, id]) => id))].sort();
}

for (const category of categories) {
  test(`${category} URLs list every published paper regardless of course or semester`, async ({ request }) => {
    const rows = await publishedPapers(category);
    const ids = rows.map(({ id }) => String(id)).sort();
    expect(ids.length).toBeGreaterThan(0);
    for (const scope of scopes) {
      const response = await request.get(`/browse?filter=${category.toLowerCase()}${scope}`);
      expect(response.status()).toBe(200);
      const html = await response.text();
      expect(paperIds(html)).toEqual(ids);
      expect(html.replaceAll("<!-- -->", "")).toContain(`${ids.length} matching papers`);
      expect(html.replaceAll("<!-- -->", "")).toContain(`Showing all ${category} papers across courses and semesters.`);
    }
    const name = representative[category];
    const toTitle = (title) => title.replace(/ PYQ \d+$/i, "").toLowerCase();
    const expected = rows.filter(({ title }) => toTitle(title) === name.toLowerCase()).map(({ id }) => String(id)).sort();
    expect(expected.length).toBeGreaterThan(1);
    const filter = category.toLowerCase();
    const selected = await request.get(`/browse?filter=${filter}&course=999&semester=999&paper=${encodeURIComponent(name.toLowerCase())}`);
    const html = await selected.text();
    expect(paperIds(html)).toEqual(expected);
    expect(html.replaceAll("<!-- -->", "")).toContain(`${expected.length} matching papers`);
    const picker = html.match(/<details[^>]*data-browse-paper-names[^>]*>[\s\S]*?<\/details>/)?.[0] ?? "";
    const optionNames = [...picker.matchAll(/<button[^>]*aria-pressed="(?:true|false)"[^>]*>([^<]+)<\/button>/g)]
      .map(([, label]) => label.replaceAll("&amp;", "&").replaceAll("&#x27;", "'").toLowerCase());
    const uniqueNames = [...new Set(rows.map(({ title }) => toTitle(title)))].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
    expect(optionNames).toEqual([`all ${filter} papers`, ...uniqueNames]);
    for (const paper of ["missing-title", "missing&paper=also-missing"]) {
      const stale = await request.get(`/browse?filter=${filter}&paper=${paper}`);
      expect(paperIds(await stale.text())).toEqual(ids);
    }
    console.log(`${category}: ${ids.length} published papers in all ${scopes.length} URL combinations`);
  });
}

test("DSC and DSE retain their semester restrictions and PDF responses", async ({ request }) => {
  const dsc = await request.get("/browse?filter=botany&course=1&semester=1");
  const dscHtml = await dsc.text();
  expect(paperIds(dscHtml)).toEqual(["167", "172", "177"]);
  expect(dscHtml).not.toContain("data-browse-paper-names");
  const dse = await request.get("/browse?filter=dse-botany&course=1&semester=3");
  expect(paperIds(await dse.text())).toEqual(["370", "372"]);
  const wrongSemester = await request.get("/browse?filter=dse-botany&course=1&semester=1");
  expect(paperIds(await wrongSemester.text())).toEqual([]);
  for (const suffix of ["", "?download=1"]) {
    const response = await request.get(`/api/papers/172/pdf${suffix}`, { headers: { Range: "bytes=0-4" } });
    expect([200, 206]).toContain(response.status());
    expect((await response.body()).subarray(0, 5).toString()).toBe("%PDF-");
    if (suffix) expect(response.headers()["content-disposition"]).toContain("LS_Sem1_Botany_DSC_2024_DUPYQHUB.pdf");
  }
});

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test(`global dropdowns hide and restore academic scope at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/browse?course=1&semester=3&filter=botany");
    const course = page.getByLabel("Filter by course", { exact: true });
    const semester = page.getByLabel("Filter by semester", { exact: true });
    const filter = page.getByLabel("Filter by subject or category", { exact: true });
    await expect(course).toHaveValue("1");
    await expect(semester).toHaveValue("3");
    for (const category of categories) {
      await filter.selectOption(category.toLowerCase());
      await expect(page.getByText(`Showing all ${category} papers across courses and semesters.`, { exact: true })).toBeVisible();
      await expect(course).toBeDisabled();
      await expect(semester).toBeDisabled();
      await expect(course.locator("option:checked")).toHaveText("All Courses");
      await expect(semester.locator("option:checked")).toHaveText("All Semesters");
      const picker = page.locator("[data-browse-paper-names]");
      const summary = picker.locator("summary");
      await expect(summary).toContainText(`All ${category} Papers`);
      await summary.press("Enter");
      await picker.getByLabel("Search paper names").fill(representative[category].slice(1));
      const option = picker.locator("li button").filter({ hasText: new RegExp(`^${representative[category].replace(/[.*+?^$\{\}()|[\]\\]/g, "\\$&")}$`, "i") });
      await expect(option).toBeVisible();
      await expect(picker.locator('li button:visible')).toHaveCount(2);
      const selectedLabel = await option.innerText();
      await option.press("Enter");
      await expect(summary).toContainText(selectedLabel);
      await page.reload();
      await expect(summary).toContainText(selectedLabel);
      expect(new URL(page.url()).searchParams.get("course")).toBe("1");
      expect(new URL(page.url()).searchParams.get("semester")).toBe("3");
    }
    await filter.selectOption("dse-botany");
    await expect(course).toBeEnabled();
    await expect(semester).toBeEnabled();
    await expect(course).toHaveValue("1");
    await expect(semester).toHaveValue("3");
    await expect(page.locator("[data-browse-paper-names]")).toHaveCount(0);
    await expect(page.locator('main a[href="/papers/370"]').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
}

for (const nativeShare of [true, false]) {
  test(`Share uses the public paper page via ${nativeShare ? "the native share API" : "clipboard fallback"}`, async ({ page, baseURL }) => {
    // Replace the external OS handoff only. The PDF viewer and click handler run normally.
    await page.addInitScript(({ nativeShare }) => {
      Object.defineProperty(navigator, "share", {
        value: nativeShare ? async (data) => { window.shareTestResult = data; } : undefined,
      });
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (url) => { window.shareTestResult = { url }; } },
      });
    }, { nativeShare });
    await page.goto("/papers/172");
    await expect(page.getByText("Page 1 of 4", { exact: true })).toBeVisible({ timeout: 25_000 });
    await page.getByRole("button", { name: "Next page", exact: true }).click();
    await expect(page.getByText("Page 2 of 4", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Share LS sem1 bot 2024", exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.shareTestResult?.url)).toBe(`${baseURL}/papers/172`);
    if (nativeShare) {
      expect(await page.evaluate(() => window.shareTestResult.title)).toBe("LS sem1 bot 2024");
    } else {
      await expect(page.getByText("Link copied!", { exact: true })).toBeVisible();
    }
  });
}
