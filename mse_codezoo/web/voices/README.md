# Recorded voices

Read aloud uses the device's own speech voice. A recorded voice can replace it, sentence by
sentence: a sentence that has a recording plays it, every other one is still spoken by the
device.

## Adding recordings

1. Record the sentence exactly as the page says it (a goal, a hint, a block's meaning, a
   feeling after a run). Short files: mono, 48 kHz or less, MP3 or OGG, quiet room, no music.
2. Put the file in the language's folder, for example `voices/sk/goal-bananas.mp3` (file
   names: letters, digits, `-`, `_`, `.`).
3. Add it to that folder's `manifest.json`: the sentence as the page shows it, mapped to the
   file name:

   ```json
   {
     "Pomôž opičke pozbierať všetky banány.": "goal-bananas.mp3"
   }
   ```

Emoji and stars are left out of what is spoken, so leave them out of the sentence too. The
offline build (`codezoo build-web`) copies the recordings with everything else.

Recordings are made by people: ask a child-friendly native speaker, get written consent for
using their voice, and note it in `voices/<lang>/CREDITS.md`.

## Natural voices with Piper

Without recordings, read aloud and the animals' `say("...")` use the device's own voice.
With a Piper voice in the CodeZoo folder, they use a more natural one instead, on every
system: the computer running `codezoo serve` (or the classroom hub) hands the voice to the
page, and the browser speaks with it itself (`neural-voice.js`, `tts-worker.js`, with the
vendored ONNX Runtime Web and Piper phonemizer). Nothing is installed on the children's
devices and nothing is sent outside the classroom.

1. Nothing to set up. The first time `codezoo serve`, `codezoo class serve` or
   `codezoo teacher` starts, it fetches the Slovak `sk_SK-lili-medium` and the English
   `en_US-ljspeech-medium` (about 126 MB, once) from
   https://huggingface.co/rhasspy/piper-voices, at a fixed revision, and checks every file's
   size and MD5. It does this in the background: CodeZoo is ready at once, the devices use
   their own voice until the files are there, and pages already open switch to the natural
   voice by themselves. `codezoo voices download` fetches them ahead of time (for example
   before a class, on a good connection), `codezoo voices list` shows what is there, and
   `--no-voice-download` on the three commands skips the fetch (offline or metered).

   The voices go into the `voices` folder of the CodeZoo folder (on Windows
   `%APPDATA%\CodeZoo\voices`, on macOS `~/Library/Application Support/CodeZoo/voices`, on
   Linux `~/.local/share/CodeZoo/voices`, or `$CODEZOO_HOME/voices`). Another voice can go
   there too: its `.onnx` and `.onnx.json` files from the same site. A voice serves the
   language its name starts with (`sk_`, `en_`, ...); a language that already has one is
   not fetched again.

2. In a classroom, the teacher's computer is the server: the tablets get the voice from it
   over the classroom network, never from the internet. The first sentence on each device loads
   the voice (the model, about 60 MB, plus the 34 MB engine once) and is said by the
   device's voice meanwhile; after that the natural voice speaks, and the browser keeps it
   for the next visit (Cache Storage, on this computer or over https; elsewhere the browser's
   own cache, and the server answers "not modified" when the device asks again).

To read aloud with each device's own voice anyway, start CodeZoo with `--device-voice`
(`codezoo serve --device-voice`, `codezoo class serve ... --device-voice` or
`codezoo teacher --device-voice`): the voice files stay in the folder, they just aren't
offered.

What a device needs: a browser with WebAssembly SIMD (Chrome and Edge 91, Firefox 89, Safari
and iPad 16.4, or newer). Older browsers and languages without a voice keep the device's
own voice.

The offline site (`codezoo build-web`) carries the voices of this computer's voices folder
and their engine (about 160 MB; `--no-voices` leaves them out). It has no server: the page
reads the list from `voice-models/index.json`, and a device loads a voice the first time it
speaks, then keeps it, offline too.

Licenses: the phonemizer contains espeak-ng (GPL-3.0-or-later): CodeZoo together with it is
used under the GNU GPL 3 (see NOTICE and `vendor/piper-phonemize/`). Every voice has its own license in its MODEL_CARD (the voice's training data, and the voice it was
fine-tuned from, if any): read it before you use a voice, especially outside the home or a
school. Some voices are for research and non-commercial use only (for example
`en_US-lessac`, trained on the Blizzard 2013 data): avoid those.

Voices we suggest (checked against their model cards):

| Language | Voice | Training data |
|---|---|---|
| Slovak | `sk_SK-lili-medium` (the only Slovak Piper voice) | Recordings CC0 ([OHF-Voice voice-datasets](https://github.com/OHF-Voice/voice-datasets)); fine-tuned from the `hifi_tts_92` base voice, trained on the [Hi-Fi TTS dataset](https://www.openslr.org/109/) (CC BY 4.0), see the attribution below |
| English | `en_US-ljspeech-medium` | [LJ Speech](https://keithito.com/LJ-Speech-Dataset/), public domain, trained from scratch |
| English | `en_US-kristin-medium` | LibriVox recordings, public domain, trained from scratch |
| English | `en_US-joe-medium` | CC0, fine-tuned from a CC0 base voice |

### Attribution

The Slovak voice `sk_SK-lili-medium` was fine-tuned from a base voice trained on the Hi-Fi
Multi-Speaker English TTS dataset (Hi-Fi TTS, reader 92, the voice of Cori Samuel) by
Evelina Bakhturina, Vitaly Lavrukhin, Boris Ginsburg and Yang Zhang (NVIDIA, 2021),
https://www.openslr.org/109/, licensed under CC BY 4.0
(https://creativecommons.org/licenses/by/4.0/). The voice files are not part of CodeZoo;
they are downloaded separately into the CodeZoo folder.
