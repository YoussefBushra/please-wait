---
inclusion: fileMatch
fileMatchPattern: "apps/**"
---

# Privacy Rules for Browser Apps

These rules apply to all code under `apps/`.

## No Network Calls

The browser app makes zero network requests after the initial page load. No fetch, no XHR, no WebSocket, no beacon, no image pixel. The interaction model is bundled at build time. The PDF write-back runs entirely in the browser using the original file the applicant provides locally.

## No Analytics or Tracking

No analytics library, session recorder, A/B testing script, or error reporting service is loaded or referenced. No `<script src="...">` pointing to a third-party origin. No tracking pixels. No fingerprinting (canvas, font, battery, etc.).

## No Third-Party Scripts or Styles

All JavaScript and CSS is self-hosted and bundled by Vite at build time. CDN imports (`unpkg`, `cdnjs`, `fonts.googleapis.com`, etc.) are not permitted. The Content Security Policy must reflect this: `script-src 'self'`, `connect-src 'none'`.

## No Retention of Applicant Answers

Field values typed by the applicant are held in memory for the duration of the session and nowhere else. The app must not write answers to `localStorage`, `sessionStorage`, `IndexedDB`, cookies, or any other persistent storage. When the user closes the tab, the data is gone.

## No Server-Side Processing

The export step — writing values into the official PDF — runs in the browser using `fillXfa`. The resulting bytes are handed to the browser's download mechanism (`URL.createObjectURL` / `a.click()`). No bytes are uploaded to any server.

## Explicit User Action for Download

The filled PDF is only downloaded when the applicant explicitly clicks the download button on the review screen, after seeing all answers and any unsupported-rule notices. The app never triggers a download automatically.

## Interaction Model Is Static, Verified Data

The bundled interaction model (`interaction_model.json`) is produced at developer time and committed after verification. The app loads it as a static asset. It is not fetched from an API, generated at runtime, or modified by user input.
