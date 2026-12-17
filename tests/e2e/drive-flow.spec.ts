import { expect, test, type Page } from "@playwright/test"

/** Opens a file card's action menu and picks an item. */
async function fileAction(page: Page, fileName: string, item: string | RegExp) {
  await page.getByRole("button", { name: `Actions for ${fileName}` }).click()
  await page.getByRole("menuitem", { name: item }).click()
}

const card = (page: Page, fileName: string) =>
  page.getByRole("button", { name: new RegExp(`^${fileName.replace(".", "\\.")},`) })

const toast = (page: Page, text: string | RegExp) =>
  page.locator("[data-sonner-toast]").filter({ hasText: text })

test("sign up, upload, rename, share, trash and restore", async ({ page, browser }) => {
  const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`

  await test.step("sign up with an emailed code", async () => {
    await page.goto("/sign-up")
    await page.getByLabel("Full name").fill("Ada Tester")
    await page.getByLabel("Email").fill(email)
    await page.getByRole("button", { name: "Create account" }).click()
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible()
    // Demo mode shows the code instead of sending it; type it like a person would.
    const code = (await page.getByTestId("demo-code").textContent())!.trim()
    expect(code).toMatch(/^\d{6}$/)
    await page.getByRole("textbox", { name: "6-digit code" }).pressSequentially(code)
    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(page.getByRole("heading", { name: "Welcome back, Ada" })).toBeVisible()
    await expect(page.getByText("Nothing uploaded yet")).toBeVisible()
  })

  await test.step("upload a file", async () => {
    await page.goto("/files")
    await page.locator('input[type="file"]').setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Release notes for the e2e run.\n"),
    })
    await expect(card(page, "notes.txt")).toBeVisible()
    await expect(page.getByLabel("Uploads").getByLabel("Uploaded")).toBeVisible()
  })

  await test.step("rename it", async () => {
    await fileAction(page, "notes.txt", "Rename")
    const name = page.getByRole("textbox", { name: "Name" })
    await expect(name).toHaveValue("notes")
    await name.fill("release-notes")
    await page.getByRole("dialog").getByRole("button", { name: "Rename" }).click()
    await expect(toast(page, "Renamed to release-notes.txt")).toBeVisible()
    await expect(card(page, "release-notes.txt")).toBeVisible()
    await expect(card(page, "notes.txt")).toHaveCount(0)
  })

  let linkUrl = ""
  await test.step("share it with a person and by link", async () => {
    await fileAction(page, "release-notes.txt", "Share")
    const dialog = page.getByRole("dialog", { name: "Share release-notes.txt" })
    await dialog.getByPlaceholder("name@example.com").fill("teammate@example.com")
    await dialog.getByRole("button", { name: "Share", exact: true }).click()
    await expect(dialog.getByText("teammate@example.com")).toBeVisible()

    await dialog.getByRole("button", { name: "Create link" }).click()
    const url = dialog.locator("#share-link-url")
    await expect(url).toHaveValue(/\/s\/[\w-]+\.[\w-]{43}$/)
    linkUrl = await url.inputValue()
    await page.keyboard.press("Escape")
    await expect(card(page, "release-notes.txt")).toHaveAccessibleName(/shared/)
  })

  // A visitor with no session, in a separate browser context.
  const visitor = await browser.newContext()
  const visit = await visitor.newPage()

  await test.step("the public link works without signing in", async () => {
    await visit.goto(linkUrl)
    await expect(visit.getByRole("heading", { name: "release-notes.txt" })).toBeVisible()
    const content = await visit.request.get(
      `${new URL(linkUrl).pathname.replace("/s/", "/api/links/")}/content`,
    )
    expect(content.status()).toBe(200)
    expect(await content.text()).toContain("Release notes")
  })

  await test.step("move it to the trash", async () => {
    await fileAction(page, "release-notes.txt", "Move to trash")
    await expect(toast(page, "Moved release-notes.txt to trash")).toBeVisible()
    await expect(card(page, "release-notes.txt")).toHaveCount(0)

    // Links stop working while the file is in the trash.
    await visit.reload()
    await expect(visit.getByRole("heading", { name: "This link doesn't work" })).toBeVisible()
  })

  await test.step("restore it from the trash", async () => {
    await page.goto("/trash")
    const item = page.getByRole("list", { name: "Items in trash" }).getByRole("listitem").filter({
      hasText: "release-notes.txt",
    })
    await item.getByRole("button", { name: /Restore/ }).click()
    await expect(toast(page, "Restored release-notes.txt")).toBeVisible()
    await page.goto("/files")
    await expect(card(page, "release-notes.txt")).toBeVisible()

    await visit.reload()
    await expect(visit.getByRole("heading", { name: "release-notes.txt" })).toBeVisible()
  })

  await test.step("the dashboard records what happened", async () => {
    await page.goto("/dashboard")
    const feed = page.getByRole("list", { name: "Recent activity" })
    for (const line of [
      "Restored release-notes.txt",
      "Moved release-notes.txt to the trash",
      "Created a public link to release-notes.txt",
      "Shared release-notes.txt with teammate@example.com",
      "Renamed notes.txt to release-notes.txt",
      "Uploaded notes.txt",
    ]) {
      await expect(feed.getByText(line)).toBeVisible()
    }
  })

  await visitor.close()
})

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/files")
  await expect(page).toHaveURL(/\/sign-in\?next=%2Ffiles$/)
  await expect(page.getByRole("button", { name: "Email me a code" })).toBeVisible()
})

test("the demo account opens with seeded files", async ({ page }) => {
  await page.goto("/sign-in")
  await page.getByRole("button", { name: "Explore the demo account" }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole("meter", { name: "Storage used" }).first()).toBeVisible()
  await page.goto("/shared")
  await expect(card(page, "Launch plan.pdf")).toBeVisible()

  // Glass surfaces must actually blur what's behind them. A minifier once
  // dropped the unprefixed property, leaving only the Safari-only prefix.
  const blur = await page
    .locator(".glass, .glass-strong")
    .first()
    .evaluate((el) => getComputedStyle(el).backdropFilter)
  expect(blur).toContain("blur(")
})

test("leaving the empty email field doesn't show an error before submitting", async ({ page }) => {
  await page.goto("/sign-in")
  await page.getByLabel("Email").focus()
  await page.getByLabel("Email").blur()
  await expect(page.getByText("Enter your email address.")).toHaveCount(0)
  await page.getByRole("button", { name: "Email me a code" }).click()
  await expect(page.getByText("Enter your email address.")).toBeVisible()
  await page.getByLabel("Email").fill("someone@example.com")
  await expect(page.getByText("Enter your email address.")).toHaveCount(0)
})
