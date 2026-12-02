---
inclusion: manual
---

# /e2e: mobile end-to-end run

Run `npm run e2e` from the repository root (it takes about a minute; for the deployed site use
`node tools/e2e.ts --url <https://user.github.io/repo/>`). Then read `out/e2e/report.md` and
report to the user, without adding anything:

- PASS or FAIL per step, with its detail line, and the overall result;
- console errors, tap targets under 44×44 CSS px and horizontal overflow, as listed;
- the "Not proven by this run" list, verbatim.

Do not edit code during this command. Do not commit or share anything under `out/e2e/`: the
PDFs contain the official forms. If the run fails, show the failing steps and stop.
