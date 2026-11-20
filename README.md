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

## Evolving boards and revision

- Open **Use an earlier screenshot** in the capture editor to inspect previous frames from the same lecture. **Add to a board series** keeps both frames. **Update an existing screenshot** keeps its number and organization, appends any new study note, and archives its previous frame and markup. Open **Frame history** in the viewer to preview or restore a version.
- Every screenshot has a stable number within its video. **Sort by → Capture number** uses those numbers. **Group by → Board series** organizes a view into derivations or other sequences. To link existing captures from the same lecture, use **Edit note → Link to another screenshot**.
- Use the **+** by **Folders** to create a collection across lectures. Choose a folder at capture time or in **Edit note**. Removing the folder keeps its screenshots in the library.
- The viewer scales the complete photo to the full screen, including the area behind the arrows, and keeps its original proportions. Press **Q** or select **Notes & tools** to show or hide notes. Notes open in the free area when it is large enough and use an overlay elsewhere. Use the side chevrons or arrow keys to navigate. **Mark up image** adds pen, highlighter, or text marks with undo.
- Use **Review later** for material to revisit. A **Recall question** can be added at capture time or in **Edit note**. **Start recall** quizzes the captures with questions in your current view and reveals each frame and study note on demand.

