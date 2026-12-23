export async function dismissKeyboard(page) {
  // Android can cover a visible form button without resizing the layout viewport.
  await page.addLocatorHandler(page.locator("input:focus, textarea:focus"), async input => {
    await input.blur()
    await page.waitForFunction(() => visualViewport.height >= innerHeight - 1)
  })
}
