# ScreenNotes

ScreenNotes is a Chrome extension for capturing frames from YouTube lectures and revising them in a visual library. It keeps the screenshot, your annotations, and the link back to the playback timestamp together.

## Install in Chrome

1. Open `chrome://extensions` and enable **Developer mode**.
2. Choose **Load unpacked** and select the [extension](extension/) directory containing `manifest.json`.
3. Pin ScreenNotes from Chrome’s Extensions menu. Reload any YouTube tabs that were open before installation.

If you received the ZIP, extract it first and select the folder containing `manifest.json`. The extension runs directly from its source files.

To update an unpacked installation, replace the files inside the folder Chrome already loads and select **Reload** on the extension card. Keeping that folder preserves the extension’s identity and its data. Existing screenshot titles and notes are preserved. To use a new folder, back up the old library and restore it in the new installation.

## Capture and revise

1. With the YouTube video page focused, press **Shift+S** for the full frame or **Shift+U** to crop a region. ScreenNotes also supports Chrome’s configurable commands, which default to **Alt+Shift+S** and **Alt+Shift+U** (Option on macOS). You can edit those at `chrome://extensions/shortcuts`. If Chrome asks for capture permission, use the ScreenNotes toolbar buttons.
2. Preview the captured moment. To crop, drag a rectangle over the preview or enter its percentages. Type or reuse a **Topic label** and add a **Study note**. **Title, folder & study options** starts open below the preview. Choose preset tags such as **Formula**, **Topic doubt**, or **Worked example**, or type your own tags. Tags saved on captures appear under **Previously used tags**. Select **Save note** or press **Ctrl/⌘ + Enter**.
3. Open **ScreenNotes → Open note library**. **Lecture folders** opens by default. Open a numbered playlist folder, then a numbered video folder to see its screenshots in capture order. Use **Back**, the folder path, or your browser’s Back and Forward controls to navigate. Videos watched outside a playlist have their own folders at the top level. **All notes** shows the flat library. Only lectures with a saved capture appear as folders.
4. Switch between **Grid**, **List**, and **Study**. Grid has three card sizes, List fits more notes on screen, and Study shows larger screenshots with full note text. You can group by playlist or video and sort by date saved, playback timestamp, playlist position, or video title. Timestamp sorting compares positions from the start of each video. Playlist order compares lecture position first and timestamp within each lecture.
5. Open a capture to read or edit it, download its image, or return to its exact playback timestamp. Use **←** and **→** in the viewer to revise the current selection. Press **/** in the library to focus search.

## Dictate while capturing

ScreenNotes pauses the lecture and focuses **Topic label** when the capture editor opens.

**Built-in Whisper:** On first use, choose **Set up microphone** and allow access on the ScreenNotes setup page. After that, the capture shortcut starts recording the topic automatically. Say the topic and press **Tab** to record the study note, then **Tab** to dictate a recall question. Press **Tab** again or save to finish. Wait for the recording status before speaking in each field. A moving meter shows when the microphone is recording. A provisional transcript appears beside the active field as Whisper processes recent audio. During a pause, ScreenNotes applies formatting to that draft. The complete, editable transcript replaces the draft when you move to the next field or save. ScreenNotes matches saved topics regardless of case and formats spoken lists, headings, capitalization, and punctuation. The bundled English model runs offline, with up to one minute per recording.

**Other dictation tools:** Press **Esc** to stop Whisper, speak into the focused field with [Handy](https://github.com/cjpais/Handy) or system dictation, then press **Tab** or save to apply the same study note formatting. The optional **Chrome dictation** control is in **Dictation commands**.

| Say | Result |
| --- | --- |
| Heading one, Dynamics | Main heading |
| Heading two, Examples | Subheading |
| Pointer one, Find net force | Numbered point |
| 0.1 Application layer, 0.2 Presentation layer | Numbered list |
| Pointer inside one, Choose an axis | First nested point |
| Pointer inside inside two, Check the sign | Point two, two levels deep |
| Pointer two, Check units | Return to the main list at point two |
| Bullet point, Practice again | Unnumbered bullet |
| New line or new paragraph | Line or paragraph break |
| Protocols insert colon TCP comma UDP comma and DNS | Protocols: TCP, UDP, and DNS. |

**Esc** stops active dictation and keeps the text already inserted. An unfinished Whisper recording is discarded. Press **Esc** again to cancel the capture. ScreenNotes stores saved text with the capture and discards Whisper audio after processing. Chrome’s optional dictation mode may send audio to its speech recognition service. Commands use English.

## Evolving boards and revision

- Open **Use an earlier screenshot** in the capture editor to inspect previous frames from the same lecture. **Add to a board series** keeps both frames. **Update an existing screenshot** keeps its number and organization, appends any new study note, and archives its previous frame and markup. Open **Frame history** in the viewer to preview or restore a version.
- Every screenshot has a stable number within its video. **Sort by → Capture number** uses those numbers. **Group by → Board series** organizes a view into derivations or other sequences. To link existing captures from the same lecture, use **Edit note → Link to another screenshot**.
- Use the **+** by **Folders** to create a collection across lectures. Choose a folder at capture time or in **Edit note**. Removing the folder keeps its screenshots in the library.
- The viewer scales the complete photo to the full screen, including the area behind the arrows, and keeps its original proportions. Press **Q** or select **Notes & tools** to show or hide notes. Notes open in the free area when it is large enough and use an overlay elsewhere. Use the side chevrons or arrow keys to navigate. **Mark up image** adds pen, highlighter, or text marks with undo.
- Use **Review later** for material to revisit. A **Recall question** can be added at capture time or in **Edit note**. **Start recall** quizzes the captures with questions in your current view and reveals each frame and study note on demand.

Select **Topic labels** in the top navigation to browse labeled captures grouped by topic. The topic chips also work inside a playlist or single video, and **Sort by** and **Group by** both support topic labels. Topics can be reused across lectures. Deleting a label in the capture editor or through **Manage labels** removes it from the picker and unlabels every capture that used it. Their screenshots, study notes, and titles are kept.

**Explore sample notes** opens an example library with original study diagrams. Your captures stay separate from the examples.

## Storage and exports

ScreenNotes stores captures, capture thumbnails, notes, markup, folders, and frame history in IndexedDB in your Chrome profile. Lecture folders request public YouTube thumbnails and read public playlist pages to find their covers. Video folders show local captures behind the official video thumbnail. Playlist folders show other video thumbnails behind the official playlist cover. If YouTube does not return a public cover, ScreenNotes uses a saved video’s thumbnail or a local capture. Captures and annotations stay on your device. **Export & import** downloads a JSON backup with that material or restores missing notes while preserving existing entries. Backups from earlier releases still import. **Print notes** prints the current filtered selection and its markup, including notes beyond the on-screen page, and Chrome’s print dialog can save it as a PDF.

Back up your library before uninstalling the extension or moving to another profile. The extension needs the video to be loaded. It reads playlist details from the current YouTube URL and page. When the playlist name or position is unavailable, it falls back to the playlist ID or video title ordering. If direct frame capture fails, ScreenNotes tries to crop the visible player from the active tab. This fallback can include player controls, and protected videos may prevent usable captures. The snip feature crops the video frame.

## Development

```text
npm run check
```

The check runs ten tests covering timestamps, playlist and capture ordering, the folder hierarchy, playlist cover selection, combined filters, topic labels, annotation normalization, image format validation, and photo-first layout. It also validates the manifest’s file references and checks JavaScript syntax. See [Research and design](RESEARCH.md) for the implementation decisions and sources.

To run the browser smoke test with Node.js 24 and an installed Chromium browser that supports loading unpacked extensions from the command line:

```text
node scripts/browser-smoke.mjs "path/to/chromium"
```

The smoke test uses a temporary browser profile and a synthetic YouTube lecture. Pass a path to the upstream whisper.cpp JFK WAV sample as a second argument to test bundled Whisper inference with network name resolution disabled. It exercises the capture editor, image storage, library, and backup restore through the running extension.

## Lecture map

Open a video folder to see when you began capturing each topic. Each screenshot occupies an equal share of the topic strip, in playback order. Adjacent captures with the same topic share a band. The chapter strip uses video duration. Select a band or use its timestamp menu to filter captures. Each topic shows its total screenshot count. When no chapters were stored at capture time, ScreenNotes checks the public YouTube watch page. The colored chapter bands span their playback intervals. Expand the chapter index for start times, durations and screenshot counts, including chapters with zero captures. You can combine a chapter with a topic. **Clear filters** restores the gallery. Older videos use the last saved timestamp as the end of the map until a new capture supplies the video length. **Filters & layout** opens sorting, grouping, tags and card size. **Folder index** in the top navigation holds custom folders, playlists and keyboard shortcuts.

**Revise video** opens all captures from that video folder in playback order. Enter reveals a question’s screenshot, advances to the next capture, and finishes the session at the last frame. Captures without questions open directly. F toggles browser full screen. Escape leaves full screen. Browser Back closes the viewer and returns to the gallery.
