# Design System: Yomi

Token values live in `packages/theme/theme.css`; this file defines what each token is for and the rules that keep the interface consistent. Components come from `packages/svelte-ui` (shadcn-svelte, style `luma`, solid menus with a subtle accent) and stay as the registry generates them: the look changes through tokens and `components.json`, never by editing a component.

## 1. Visual Theme & Atmosphere

Quiet, dense and tool-like, in the spirit of Linear: neutral gray surfaces, one indigo brand color, thin borders, and interaction shown by small shifts in lightness rather than by color. Dark mode is the reference; light mode mirrors it.

## 2. Color Palette & Roles

| Token                                | Role                                                                        |
| ------------------------------------ | --------------------------------------------------------------------------- |
| `background` / `foreground`          | Page surface and its primary text.                                          |
| `card`                               | Raised panel on the page, one step lighter than `background`.               |
| `popover`                            | Menus, selects and dialogs; one step lighter than `card`.                   |
| `primary` / `primary-foreground`     | Indigo brand color: the main action, checked controls, links.               |
| `secondary` / `secondary-foreground` | Filled neutral action next to a primary one.                                |
| `muted`                              | Neutral fill: tab lists, code, skeletons, and button and navigation hovers. |
| `muted-foreground`                   | Secondary text: descriptions, inactive navigation, placeholders.            |
| `accent` / `accent-foreground`       | Interaction overlay in menus, selects and other highlighted items.          |
| `destructive`                        | Irreversible actions and errors.                                            |
| `border` / `input` / `ring`          | Dividers, control fills and outlines, and the focus ring.                   |
| `sidebar-*`                          | The same roles for navigation sidebars.                                     |
| `chart-1` … `chart-5`                | Data series: indigo, green, yellow, red, teal.                              |

`muted` and `accent` are the same translucent overlay (white at 8% in dark, black at 5% in light), so every hover lifts the surface it sits on by a similar amount, on the page, a card or a menu. `accent-foreground` equals `foreground`, so text keeps its color on hover.

## 3. Typography Rules

- Inter Variable for everything (`font-sans`).
- `text-sm` with `font-medium` for controls, menus and navigation; `text-base` for body copy.
- Headings use `font-semibold` and `tracking-tight`. Two weights carry the hierarchy: 500 and 600.
- Secondary text uses `text-muted-foreground`, never a lowered opacity.

## 4. Component Stylings

- **Hover, focus and highlighted** states come from the `muted` and `accent` overlays. In light mode they are identical everywhere; in dark mode ghost and outline buttons use half strength, which reads as the same subtle lift.
- **Selected navigation** uses the `secondary` button variant; everything else in a list is `ghost`.
- **Filled buttons** shift their own fill on hover: `primary` drops to 80% opacity, `secondary` mixes in 5% `foreground`.
- **Destructive** is text in `destructive` on a `destructive/10` fill (`/20` in dark), in buttons and menu items alike.
- **Focus** shows `ring` at 30% with a `ring`-colored border.
- **Confirmations** use `AlertDialog`: `secondary` for Cancel, `destructive` for the action. Its backdrop is black at 10% with a medium blur, the one change made in `alert-dialog-overlay.svelte`, so the page stays recognizable behind the question.
- **Changing numbers**, such as download sizes and percentages, sit in a `tabular-nums` span, and a badge that shows a percentage has `min-w-12`, so its width stays the same from 0% to 100%.
- **Inputs, checkboxes and switches** fill with `input`; checked states switch to `primary`.
- **Skeletons** take the size and corner shape of the control they stand in for, such as a pill for a select or a round track for a switch, so the page keeps its shape when the control loads. Lint allows shape classes on `Skeleton` for this.
- **Cursor**: enabled buttons and `role="button"` elements show the pointer, set once in the theme's base layer.
- **Motion**: `ease-out-strong` for what enters or answers a press; `ease-spring` (575 ms, a slight overshoot) for playful state changes such as the theme toggle. Motion runs only under `prefers-reduced-motion: no-preference`.
- **Theme toggle**: `@yomi/svelte-ui/mode-toggle` switches light and dark, and the new theme spreads in a circle from the button.
- **Buttons over a manga image** appear while the pointer is on the image, 8px inside its top-right corner. They use the `primary` fill for Translate and `secondary` for the rest, at full opacity, with `drop-shadow-md`, so they stay legible on white pages, black pages and screentone in both modes. A lowered opacity at rest made the labels unreadable over screentone, and a translucent surface lost its edge on white pages. On an image shown narrower than 400px, the buttons show only their icons and keep the label for screen readers and as a tooltip, so they cover less of a small page. Once translated, that image shows **Original** and a menu with the other actions; an action hidden in Settings is not in the menu, and when only one is left its button takes the menu's place. The buttons do not scale with the image, because a smaller target is harder to press. They keep that corner while the page scrolls, and any bar the page pins over the image covers them. A job in progress keeps one label, **Translating**, so the button holds its width instead of changing at every step; the exact step is its tooltip. On a narrow image it is a spinner of the same size as the icon it replaces, except for a download, which keeps its percentage because it can take minutes. The working and finished buttons fade in over 150 ms without moving, so they can be pressed at once, and only when the state changes, not on hover. A setting turns them off, since right-clicking the image offers the same actions; the progress and the error of a job still show.
- **The popup** is one sentence, one button and one switch, from what holds everywhere to what holds here. The sentence states the current setup in muted text; each word the reader can change is `foreground` with an underline and a chevron, so it reads as a choice and not as a link, turns the underline `primary` while open, and expands its choices below it, because Chrome clips anything drawn outside the popup's window. The button is the next thing to do: translate the page or, while the translator is not ready, the download or key it needs. The switch covers only the open site and names it. **Read a file** sits last as a `ghost` button, because it does not depend on the open page, and stays while Yomi is paused. A setting that needs a form goes in Settings.
- **The files page** gives the screen to the manga: one bar with every control, then the pages. Its controls are icon buttons and toggles in their small size, so the bar stays one line on a desktop window and wraps on a phone-sized one. Pages turn the way the manga reads, so in right to left the button on the left goes forward, and the reading direction is a button that names the current one, because two bare arrows read as page buttons. The page number opens the pages as a grid of pictures, with a `primary` ring on the ones being read.
- **Settings** is a `Sidebar` with one section on screen at a time. Every panel is a small `Card`, and a list of settings is `SettingRows` inside one: the title and its description on the left, the control on the right. A row shows the state of what it controls, such as **Ready**, **Download** or a progress bar, in the place of that control.

## 5. Layout Principles

- Spacing follows the Tailwind 4px scale; use gap utilities between siblings.
- Corner radius is the luma default: `--radius` is 10px and controls use `rounded-4xl` (pill), popovers `rounded-3xl`, menu items `rounded-2xl`, so every corner scales together.

## 6. Depth & Elevation

Elevation is lightness: `background` → `card` → `popover`, each a step lighter in dark mode. Borders separate surfaces; shadows appear only on floating layers (popovers, dialogs).

## 7. Do's and Don'ts

- Do style through tokens and component variants; add a token to `theme.css` when a new role appears.
- Do use the component from `svelte-ui` instead of a plain `<button>`, `<input>`, `<select>` or `<textarea>`.
- Don't use raw colors (`text-white`, `bg-pink-500`, `bg-[#21201c]`), arbitrary values (`p-[13px]`) or inline styles; `bun run lint` reports them.
- Don't add a second brand color; status colors come from `destructive` and the chart tokens.
- Use one `default` (primary) `Button` per file, `Button` labels of up to 24 characters and tab labels of up to 20. Give every icon `Button` an `aria-label`. `bun run lint` reports each break through the `recommended` config of `@salasebas/shadcn-lint-extra`; shorten the copy or pick another variant instead of raising a limit.
