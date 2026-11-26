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

| Situation | What the learner needs | Implemented workflow |
| --- | --- | --- |
| The board is about to be erased | Capture immediately and keep watching | An in-player shortcut freezes the video frame. The editor keeps the last topic and supports Ctrl/⌘ + Enter to save. |
| A board is filled in incrementally | Compare the current frame with an earlier one before deciding | The capture editor lists earlier screenshots from this video with their numbers and timestamps. Selecting one shows its preview beside the current capture controls. |
| The first screenshot was incomplete | Keep the completed board in its place and retain the earlier evidence | Updating a screenshot keeps its number, topic, and folder. Its previous frame and markup become a restorable version. |
| A derivation only makes sense step by step | Keep several screenshots together in lecture order | A board series links separate captures. Its chip opens the series ordered by playback timestamp. Previously saved captures from the same lecture can also be linked in the viewer. |
| An exam covers topics from several playlists | File relevant screenshots together and cite the exact source later | Custom folders span lectures and playlists. Every frame retains its video, timestamp, and stable number within that video. |
| A diagram is hard to read or has a key detail | Inspect and mark the exact spot | The full-screen viewer fits the frame or shows original pixels. Pen, highlighter, and text marks are editable independently of the saved image. |
| A lecture point was unclear | Flag it now and return without searching the whole library | Review later adds the frame to a dedicated queue. Mark reviewed clears the flag while keeping the capture. |
| Re-reading feels familiar but recall is uncertain | Try a question before seeing the worked answer | A recall question hides the associated image and study note until Reveal. A filtered view can run just the captures that have questions. |
| A browser profile is replaced | Take the organized study material along | The backup includes images, history, markup, labels, folders, and recall questions. Earlier backup formats still import. |

**Product reference points.** Snipo pairs video notes with screenshots and timestamps, which sets an expectation that a capture should return to its source. Apple Photos demonstrates the familiar pattern of putting pen and text tools directly on an image. ScreenNotes keeps annotation geometry normalized to the frame so a marked image can be displayed across sizes and exported alongside the original. [Snipo YouTube workflow](https://snipo.io/youtube-integration) · [Apple Photos Markup](https://support.apple.com/guide/photos/write-or-draw-on-a-photo-phteb52f43ce/mac)

**Retrieval practice.** Roediger and Karpicke tested how retrieval affects later retention. The study design inspired one specific product choice: ask a learner-authored question, give the learner time to answer, and then reveal the actual screenshot and notes. The queue uses an explicit flag, so learners can add a confusing frame without writing a question while the video is playing. [Test-Enhanced Learning](https://doi.org/10.1111/j.1467-9280.2006.01693.x)

**Visual direction.** The library uses warm paper, dark ink, and restrained violet for actions. The viewer uses a charcoal surround so bright boards retain contrast. A serif heading gives library sections a clear entry point, while the capture editor and controls use system sans-serif. Carbon’s layer guidance and Radix’s scale roles informed separate tokens for canvas, surfaces, borders, muted text, and active controls. [Carbon color guidance](https://www.carbondesignsystem.com/building-blocks/foundations/color/guidelines) · [Radix palette roles](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale)

**Viewer interaction.** The previous and next controls use single chevrons in high-contrast circular buttons placed outside the frame. Arrow keys move through the same selection. The incoming and outgoing images move simultaneously, and reduced-motion preference bypasses the slide transition. [W3C carousel controls](https://www.w3.org/WAI/tutorials/carousels/controls/) · [MDN reduced motion](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion)

**Ideas evaluated for a later pass.** OCR could make formulas and slide headings searchable, but accuracy on handwritten boards and mathematical notation would need real-lecture evaluation. Automatic frame detection could catch slides that change quickly, but for an evolving board it would also save the teacher’s movements and many incomplete versions. Cross-site capture would need its own permission and metadata UX. This release keeps intentional YouTube capture as the starting point.

## Lecture folders in 1.3

YouTube uses landscape video thumbnails and layered cards to signal collections. ScreenNotes uses a lavender two-layer cover, a separate number badge, and a text label with the item count. A video folder uses its video’s public thumbnail. A playlist folder uses the first captured video in playback order as its cover. If the thumbnail request fails, the folder uses a local screenshot. The hierarchy comes from existing capture metadata, so it also works for libraries created before 1.3. [YouTube thumbnail sizes](https://developers.google.com/youtube/data/reference/rest/v3/thumbnails) · [YouTube playlist design and customization](https://blog.youtube/news-and-events/youtube-features-and-updates-2024/)

In 1.3.1, playlist cards use the official cover exposed by YouTube’s public playlist page, including custom cover art, with other videos from the playlist supplying the rear layers. Video cards use the official video thumbnail with saved captures behind it. The library only requests metadata from YouTube and retains a fallback for private or unavailable covers. Card titles use 15px type, while counts, tags, and other supporting text use 11–13px. Source names appear at the folder level and in the full-screen viewer. [YouTube playlist covers](https://support.google.com/youtube/answer/15400119) · [Carbon’s productive typography scale](https://www.carbondesignsystem.com/building-blocks/foundations/typography/style-strategies)

## Library and capture redesign

- Scanning lecture titles and typing study notes call for different type sizes. The library uses Cambria display titles and compact system sans controls. [Carbon typography](https://www.carbondesignsystem.com/building-blocks/foundations/typography/style-strategies)
- A persistent folder path lets readers move up the hierarchy after the sidebar is removed. [GOV.UK breadcrumbs](https://design-system.service.gov.uk/components/breadcrumbs/)
- Short transitions acknowledge selection and navigation. The operating system motion preference controls entrance and hover transitions. [Carbon motion](https://v10.carbondesignsystem.com/guidelines/motion/overview/)
- The map pairs color with text, timestamps and native selection menus so even a very short interval is selectable. [W3C use of color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)
- YouTube supports creator-entered timestamps and automatic chapters. Capture reads the chapter list exposed in the watch page or a timestamped description that meets the published ordering and duration requirements. [YouTube chapters](https://support.google.com/youtube/answer/9884579?hl=en)


## Live dictation and note cleanup

- Whisper can produce a draft from overlapping audio windows. ScreenNotes uses a bounded rolling window for drafts and the complete field recording for final text. Drafts yield to final transcription jobs. [Whisper streaming paper](https://aclanthology.org/2023.ijcnlp-demo.3/) [whisper.cpp microphone example](https://github.com/ggml-org/whisper.cpp/tree/master/examples/stream)
- ScreenNotes uses a separate local formatting pass for lecture headings, numbered points, and punctuation. Spoken punctuation, capitalization of new points, and careful handling of technical text follow the same general transcription patterns described in these sources. [Wispr Flow formatting guide](https://docs.wisprflow.ai/articles/5373093536-how-do-i-use-smart-formatting-and-backtrack) [Formatting ASR transcripts for readability](https://aclanthology.org/N10-1023/)


## Formatting natural lecture dictation

ScreenNotes recognizes enumeration cues and counted sublists, uses sentence boundaries to identify named sections, and compares repeated vocabulary across adjacent sentence windows before separating longer paragraphs. The lexical comparison is a conservative adaptation of the cohesion idea in TextTiling. It adds structure without generating summaries or calling an additional model. [TextTiling](https://aclanthology.org/J97-1003/) [Discourse cue research](https://aclanthology.org/2017.dnd-8.13/) [Wispr Flow formatting guide](https://docs.wisprflow.ai/articles/5373093536-how-do-i-use-smart-formatting-and-backtrack)
