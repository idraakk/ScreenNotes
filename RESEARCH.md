# Research and design decisions

## Existing workflows

| Product | Documented workflow | How ScreenNotes applies it |
| --- | --- | --- |
| Snipo | Timestamped notes, screenshots, shortcuts, and playlist sync into Notion. [Snipo](https://snipo.io/) | Pair fast capture with automatic playlist context and provide a built-in image library. |
| YiNote | Timestamped video notes, screenshot PDFs, and JSON export. [YiNote source repository](https://github.com/byteyilabs/yi-note) | Include a printable study view and a restorable backup that carries the image data. |
| ReClipped | Snapshots from video frames that can be attached to notes. [ReClipped product update](https://blog.reclipped.com/reclipped-now-supports-screenshots-on-all-video-platforms-1df63fcc941f) | Give every frame its own searchable note and support cropping before save. |
| YouNotes | Notes stored in the browser, with video timestamps and a screenshot command. [YouNotes listing](https://chromewebstore.google.com/detail/younotes/gehcckelgmjikeplalgonkhdojacadmg) | Retain local storage and give cross-video revision its own interface. |

The product decision was to build around the path from an in-lecture capture to a study session. A photo grid supports scanning for a familiar board. List view shows more labels at once. Study view makes formulas and diagrams larger. Scope, grouping, and sorting are independent so a learner can move between a full playlist, a single lecture, and cross-course revision.

## Browser and data choices

- **Capture.** The content script draws the video’s decoded frame to a canvas and shows it immediately, without capturing YouTube’s surrounding interface. Cross-origin canvas rules may block exporting a frame. In that case, the extension service worker uses Chrome’s visible-tab capture and clips it to the visible video element. The keyboard command or extension action grants temporary access to the active tab. [MDN canvas origin rules](https://developer.mozilla.org/en-US/docs/Web/HTML/How_to/CORS_enabled_image) · [Chrome activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) · [Chrome tab capture](https://developer.chrome.com/docs/extensions/reference/api/tabs#method-captureVisibleTab)
- **Shortcuts.** Manifest V3 declares two browser commands. Chrome manages assignment and conflicts. Both the popup and library display the actual assignment. [Chrome Commands API](https://developer.chrome.com/docs/extensions/reference/api/commands)
- **Playlist metadata.** YouTube’s Data API provides playlist position, but using it would introduce a credential and an extra request. The extension reads the current watch URL and the visible playlist panel. It uses video and playlist IDs as collection keys, displays the available names, and retains the original position on each capture. [YouTube playlist item reference](https://developers.google.com/youtube/data/reference/rest/v3/playlistItems) · [YouTube Data API overview](https://developers.google.com/youtube/data/getting-started)
- **Image persistence.** IndexedDB stores metadata, full images, and thumbnails in separate stores so opening the library reads metadata first. A single transaction writes or deletes the related records together. The extension requests persistent storage capacity through Chrome’s `unlimitedStorage` permission and keeps its database in the extension origin. [Chrome extension storage guidance](https://developer.chrome.com/docs/extensions/develop/concepts/storage-and-cookies)
- **Readability.** Saved images are displayed with their original proportions. The grid and list load thumbnails around the viewport. The full-screen-style viewer and Study layout use the stored full image, capped at 1920 pixels on the longest side at capture time.
- **Portability.** The versioned backup embeds raster images and validates source fields and image decoding before import. A restore merges on capture IDs so importing the same backup twice does not create duplicates.

## Topic labels and capture editor

- **Recognition and defaults.** The capture editor pairs a standard text field for creating a label with a native, keyboard-operable picker for saved labels. The last topic used when saving is filled in and explained beside the field. Choosing **Clear** leaves this capture unlabeled. The picker shows names directly so learners can recognize a topic without remembering its spelling. [Nielsen Norman Group usability heuristics](https://media.nngroup.com/media/articles/attachments/Heuristic_Evaluation_Workbook_-_Nielsen_Norman_Group.pdf) · [W3C combobox pattern](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/)
- **Visual hierarchy.** On wide windows the frame and annotation fields sit side by side. Narrow windows stack them, and the Save action stays visible when the editor scrolls. Persistent field names, a highlighted topic section, and a larger study-note field make the main tasks visible. Screenshot titles and tags sit behind a disclosure. Topic chips in the library show capture counts and work alongside the existing scope and layout controls. [Nielsen Norman Group form and touch UX research](https://media.nngroup.com/media/reports/free/Tablet_Website_and_Application_UX.pdf)
- **Data model.** Topic names are shared across lectures and normalized for capitalization and spacing. Screenshot titles from older installations remain as titles. Deleting a label updates its captures and resets the remembered default when applicable, all in one transaction. Version 2 backups carry topic labels and the remembered default and accept imports from version 1.

## Study workflows in 1.2

I treated a 45-minute lecture as a sequence of decisions. The learner alternates between listening, deciding whether to save a frame, and recovering context later. A screenshot has different value depending on whether it shows a complete board, a step in a derivation, or a confusing moment they should revisit.

