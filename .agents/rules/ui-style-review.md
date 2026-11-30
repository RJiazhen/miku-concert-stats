# Style changes: hand off to the user for acceptance

Style outcomes (size, spacing, color, type size, breakpoints, alignment, wrapping, overflow, hover/selected states) have no objective assert. The user makes every visual judgment: no screenshots, no screenshot comparisons, no browser runs purely to eyeball layout.

## Do not

- Take screenshots or screenshot comparisons for style or bug-fix acceptance: no `take_screenshot`, `screencapture`, or opening a browser only to look at layout.
- Run a production build to check UI. Verify on the worktree dev server (`vp run task -- dev-url <branch>`, `vp run dev`).
- Restart the dev server, resize viewports, or pixel-compare renders just to “confirm it looks fine.”
- Replace the user’s eye with browser automation for final visual sign-off.
- After the user manually tunes style values, do not revert them or “unify” back to your previous numbers.

## Do

After style edits, stop and report:

1. Which component/file, element, class, or CSS variable changed.
2. The concrete values used (e.g. `max-w-[220px]`, `w-[236px]`, `gap-x-2`, `text-sm`, `px-3 py-2.5`, breakpoints `sm:`/`md:`).
3. What those values control and how to tweak them (larger/smaller, which Tailwind step or CSS variable).
4. Where to look (route or component name).

When the user then edits those parameters, their values win: later work only builds on them — do not overwrite or roll back.

## Exceptions

- A browser or DOM probe is fine when a **behaviour** needs confirming (a click opens the right element, a class toggles, a menu is on top); assert behaviour, never appearance, and never screenshot it.
- For logic or data correctness, use tests or CLI output.
- Production builds (`vp run build` / `nuxt build` / `wrangler dev --cwd .output`) are for deployment only, never for verification.
