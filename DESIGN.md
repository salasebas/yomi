# Yomi design system

Use the luma components in `packages/svelte-ui`. Keep registry files intact. Set variants in `components.json` and tokens in `packages/theme/theme.css`.

## Color and depth

Start in dark mode and mirror it in light mode. Use dense neutral surfaces, thin borders, and one indigo brand color. Reserve shadows for floating layers and image controls.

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

Use `muted` and `accent` for hover and highlights. Both use 8% white in dark mode and 5% black in light mode. Dark ghost and outline buttons use half strength. Keep text at full opacity.

## Type and spacing

- Use Inter Variable. Set body text to `text-base`, controls to `text-sm font-medium`, and headings to `font-semibold tracking-tight`.
- Use `text-muted-foreground` for secondary copy and `tabular-nums` for changing numbers. Give percentage badges `min-w-12`.
- Use the 4px scale and gaps. Base radius is 10px. Use `rounded-4xl` for controls, `rounded-3xl` for popovers, and `rounded-2xl` for menu items.
- Match skeletons to the size and shape of the control they replace.

## Controls

| State               | Treatment                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------- |
| Navigation          | Selected items use `secondary`, others use `ghost`.                                                   |
| Filled hover        | Primary drops to 80%. Secondary mixes in 5% foreground.                                               |
| Destructive         | Use destructive text over 10% destructive fill, 20% in dark mode.                                     |
| Confirmation        | Use AlertDialog with secondary Cancel, destructive action, and a 10% black backdrop with medium blur. |
| Focus               | Use a ring-colored border and 30% ring.                                                               |
| Inputs and switches | Use input fill and primary for checked states.                                                        |
| Enabled buttons     | Use the theme's pointer cursor.                                                                       |

Use `ease-out-strong` for entry and press feedback. Reserve `ease-spring` (575 ms) for playful changes. The mode toggle reveals the new theme in a circle. Animate only under `prefers-reduced-motion: no-preference`.

## Reader

- Keep image controls 8px from the top right, below pinned site bars. Use full opacity and `drop-shadow-md`. Translate is primary. Other actions are secondary.
- Below 400px, keep target sizes and use icons with tooltips and accessible names. Show **Original** plus a menu after translation. Show a lone extra action directly. Omit disabled actions.
- Keep **Translating** stable and show the step in a tooltip. Narrow images show a spinner. Always show download percentages, progress, and errors, even with buttons hidden.
- Fade working and finished controls in over 150 ms without moving. Hover alone never starts the fade.
- In the popup, underline editable words in the muted setup sentence. Use foreground text, chevrons, and a primary underline while open. Expand choices inline. Show the next setup or translation action and name the site on its switch.
- Put forms in Settings. Show one Sidebar section at a time. Use small Cards with SettingRows, labels on the left and controls or progress on the right.

## Lint

Use shared controls, theme tokens, and variants. Avoid raw colors, arbitrary values, and inline styles. Add tokens only for new roles. Use destructive and chart tokens for status.

Allow one default Button per file. Limit button labels to 24 characters and tabs to 20. Give icon buttons an `aria-label`. Fix violations from `bun run lint` without raising limits.
