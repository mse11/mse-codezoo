# mse-mediakit

A web page's picture and sound, for any app:

- **Recording:** the page with its sounds as a video, saved on the person's computer and never sent anywhere.
- **Showing the page to somebody else:** still copies of the page, made without asking to share the screen, also on tablets and over plain HTTP.

Live video streaming is planned.

It was made for [CodeZoo](../../README.md), but only `web/codezoo.js` and `codezoo_plugin.py` know about it: any web app can use the rest. It has no dependencies, and is independent of [mse-voicekit](../mse-voicekit/README.md), which understands speech.

## In CodeZoo

CodeZoo needs it, so it is always there. On a classroom hub, the teacher's "Look" shows copies of a child's page. Everywhere else, it can record:

1. Open the voice and recording menu beside the sounds button (a screen with a dot, with a microphone before it when voice commands are allowed) and turn on **Screen recording**. A small tab, **● REC**, appears at the top in the middle, on the Learn page, and on the Games page where that is switched on.
2. Point at the tab (or tap it) to open the menu, and press **● Record the page**. The browser asks what to share: pick this tab and leave its sound on. A page can't skip this question.
3. The tab says "Getting ready…" for up to a few seconds the first time. Begin when it turns red: from then on everything is in the video.
4. While it records, the tab is red and shows the time. Open it for **⏸** (then **▶** to continue) and **■** to stop. The browser's own "Stop sharing" also stops it; the video is kept.
5. Press **💾 Save the video** and choose where. Without a Save dialog the video goes to the Downloads folder.

The voice from the microphone is in the video only for the players a grown-up allows it for (**Settings → 🔒 Advanced**), and for nobody at first. The menu then has a 🎤 switch, off for each new video. If another player without it is picked during a recording, the microphone goes off.

A classroom hub loads no plugins, so there is no recording there.

## In your own app

Serve the package's `web/` folder (`mse_mediakit.WEB_DIR`), here at `/media/`:

```js
import { ScreenRecorder, canRecordScreen } from "/media/recorder.js";
import { createMenu } from "/media/menu.js";

if (canRecordScreen()) createMenu(new ScreenRecorder({ prefix: "my-app" }));
```

`createMenu(recorder, {lang, wanted})` is optional: `ScreenRecorder` has `start()`, `pause()`, `resume()`, `stop()`, `save()`, `discard()`, `status`, `seconds` and `onChange(call)` for a menu of your own. `start()` and `save()` must be called from a click. `start({ microphone: true })` records the voice too; with the menu, give `createMenu` a `microphone()` that says whether it may be offered: the menu then has a 🎤 switch, off for each new video. Without a microphone the page is recorded all the same.

## Showing the page to somebody else

```js
import { pageSnapshot } from "/media/snapshot.js";
const copy = pageSnapshot(); // {html, width, height}: send it through your own server
```

```js
import { createViewer } from "/media/viewer.js";
const viewer = createViewer(document.getElementById("screen")); // a box with a size of its own
await viewer.show(copy); // again for each new copy; viewer.clear() when done
```

Sending the copies, and deciding who may see them, is your app's job: a copy shows everything on the page except what is typed into password fields. The viewer runs no scripts from it. Its styles and pictures are loaded from their usual addresses, so the viewer's page must be on the same server. A WebGL canvas usually needs its own picture: `pageSnapshot(new Map([[canvas, dataUrl]]))`.

## Good to know about recording

- **Browsers:** Chrome and Edge on a computer. Firefox and Safari record without the sound. On phones, tablets and pages over plain HTTP from another computer, `canRecordScreen()` is false.
- **Sounds:** what the tab plays is in the video. The computer's own speech voice plays outside the tab and usually isn't. The microphone is recorded only when the app asks for it; the tab then shows 🎤. The menu shows 🔇 when the tab's sound wasn't shared.
- **Length:** a recording stops by itself after 15 minutes (`maxSeconds`). It is kept in memory until it is saved, roughly 20-40 MB a minute at most.
- **Leaving the page** ends the recording; the browser asks first.
- **An open dialog** (`showModal`) covers the menu, as it covers the rest of the page. Close it to pause or stop.
- **The file** is MP4 where the browser can write it, otherwise WebM. Some players can't jump around in a WebM made this way.
- **Privacy:** the video shows whatever is on the page, such as a player's name.
