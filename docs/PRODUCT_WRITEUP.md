# FRAME · Product engineering

## The first useful decision

A creator who wants a campaign image can usually describe the light, subject and mood before they know which model to use. I built FRAME around that first decision. Pick a photograph or illustration from the contact sheet, edit the draft and send it when ready. The examples cost nothing to explore. The bookmark saves the words and intent for another day.

The harder problem comes after the first result. “Make it warmer” can refer to any of several images. Refine puts a thumbnail beside the draft and links the next request to that exact work in its original conversation. The Library provides a visual way back to the thread. The warm paper, serif headlines and numbered captions borrow from photography contact sheets. The media keeps its proportions and the composer leaves room for the work.

## What I chose to build

I used Next.js and TypeScript with the server-side fal Agent SDK. The studio supports image and motion briefs, still-image references, clarifications, approvals and cancellation. Auto, Image and Video express intent in the brief. The agent chooses how to carry it out.

I treated a lost connection as a product problem. Sending the same brief twice can cost money. FRAME records the request and its idempotency key in SQLite before contacting fal. It can observe an accepted task again or recover an uncertain submission with the same key. Closing a tab simply disconnects the viewer. Stop requests cancellation.

## Trade-offs and lessons

SQLite keeps setup small and lets a single server recover after a restart. It needs persistent disk. A browser cookie links the user to saved work for up to 30 days. Losing it can mean losing access, and provider links can expire. The Library stores references, so creators should download important originals.

The alpha SDK taught me to inspect installed types and exercise the actual client. Its derived fields need explicit serialization. Browser testing also caught a subtle retry bug when a new thread acquired its ID. A second issue only showed up after the photograph decoded and pushed the action bar out of view. FRAME now follows layout changes while the reader is at the end of the thread.

## What remains

The read-only fal check returned HTTP 403 with a locked account. The local workflows and fixture tests are reproducible at $0. The assignment’s live prompt-to-media requirement remains open. After access and budget approval, I would verify one image, one refinement and a short video before recording the demo. Video references and model controls come next, followed by durable exports, accounts and richer project workflows.
