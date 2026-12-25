# Visual acceptance is user-owned

Visual-effect acceptance (whether the rendered UI looks and behaves as intended) belongs to the user. Agents must not run it on their own initiative.

## Required

- After UI work or a UI bug fix, finish implementation and report what changed; leave visual verification to the user.
- Do not launch browsers, screenshots, device/emulator previews, or other visual inspection flows to check visual effects unless the user explicitly asks for that in the current request.
- When the user explicitly asks for a visual check, follow `.agents/rules/no-chrome-dev-for-debugging.md`.

## Not restricted

- Automated unit/integration tests, type checks, lint, and builds still run as part of normal verification.
