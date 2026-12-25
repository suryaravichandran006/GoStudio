# FRAME · Product engineering note

## The problem

Imagine making a product photograph for a ceramics shop. You know the mug should be blue, the light soft and the background warm. You might have a reference photo. You probably don’t know which generation model to pick. Once you have a promising result, the next request is much simpler — “Keep this mug and move the light to the left.”

I designed FRAME around that second request. A conversation keeps the original instruction, the output and the next decision together. **Refine** attaches a specific result to the next prompt, which matters when several images look similar. The creator can check the reference before sending.

## V1 and the choices behind it

- **A single composer** accepts natural language, raster images and HTTPS image links. A starter fills the draft so the creator can change it before using credits.
- **A server-side fal Agent integration** delegates model selection and supports structured questions and approvals. The thread displays provider status and elapsed time without estimating a completion percentage.
- **Inline media and history** keep earlier results available for comparison. The interface supports contained image previews, native video controls and refreshing expired links when the provider still has the file.
- **Recovery and cost controls** separate sending from observing. FRAME writes the request, its retry key and a quota reservation to SQLite before contacting fal. After a refresh, the browser can observe a known response ID. If confirmation was lost, recovery uses the saved request and key.

I chose one persistent server and browser-scoped history for the prototype. That kept setup small and made transaction failures testable. Clearing cookies loses access, media can expire, and a limit on starts cannot guarantee a dollar ceiling.

## What testing changed

A browser test interrupted the stream before its closing event. Without an explicit check, the interface could keep showing an active job after updates had stopped. FRAME now checks the existing response up to three times and offers a manual reconnect. Another test exercises the installed SDK with a local transport so I can check its request format and derived media fields.

The live model-list check returned HTTP 403. No paid generation ran. The first release check remains a real browser image request, followed by refinement and video if budget permits.

## V2 in priority order

1. **Editing controls and video inputs** for precise changes.
2. **Asset library and export** for longer projects.
3. **Optional model controls** for speed and quality trade-offs.
4. **Recipes** for repeat campaigns.
5. **Editable plans** for complex approvals.
6. **Accounts and deletion** for cross-device control.
7. **Side-by-side variants** for choosing a final.
8. **Audio and 3D** for broader briefs.
9. **Sharing** for team review.
