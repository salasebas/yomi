# Test Playground responsiveness

Run this check in desktop Chrome with the Yomi extension disabled. The Playground at `localhost:4321` must have Chrome's Japanese-to-Spanish language pack ready.

From `apps/web`, start the dev server and print the test URL.

```sh
bunx astro dev --background
printf 'http://localhost:4321/@fs%s/tests/playground-responsiveness.html\n' "$PWD"
```

Open the URL, select **Translate strip**, and keep the tab in the foreground. The test passes when the strip finishes translating and the 100 ms timer never waits two seconds. The image URL changes on each reload so the check runs OCR every time.
