// Sound icons, drawn as simple outlines in the text's own colour (like the "3D" button), so
// they read well in light, dark and high-contrast colours. Emoji such as 🎵 🗣️ 🔊 come in
// the device's fixed colours (a dark purple on Windows) and get lost on a dark background.
//
//   icon("note")      sounds on (🎵)        icon("music")       game music (🎶)
//   icon("speaker")   read it aloud (🔊)    icon("speaker-off") quiet (🔇)
//   icon("guide")     the guide's voice (🗣️), a head speaking
//   icon("animal-voice") hear the chosen animal (a paw print calling out)
//   icon("mic")       voice commands (🎤)   icon("mic-echo")   the answers to them, said aloud
//   icon("record")    screen recording, a screen with a dot
//   icon("search")    what was heard (🔎)   icon("rest")        taking a break (💤)
//   icon("blocks-solution"), icon("blocks-needed"), icon("blocks-so-far"), icon("blocks-all")  the Blocks bar's filter
//
// The shapes are drawn here (no icon font or files), on a 24 x 24 grid.

const SHAPES = {
  note: `<path d="M9 17.5V5.5l10-2.5v11.5"/><circle cx="6.5" cy="17.5" r="2.5" fill="currentColor"/><circle cx="16.5" cy="14.5" r="2.5" fill="currentColor"/>`,
  music: `<path d="M8 18.5V6l8-2.5V16"/><circle cx="5.5" cy="18.5" r="2.5" fill="currentColor"/><circle cx="13.5" cy="16" r="2.5" fill="currentColor"/><path d="M19 7.5l2.5-1.5M19.5 11h2.5"/>`,
  speaker: `<path d="M3.5 9.5h3.5l4.5-4v13l-4.5-4H3.5z" fill="currentColor"/><path d="M15 9a4 4 0 0 1 0 6M17.5 6.5a7.5 7.5 0 0 1 0 11"/>`,
  "speaker-low": `<path d="M3.5 9.5h3.5l4.5-4v13l-4.5-4H3.5z" fill="currentColor"/><path d="M15 9a4 4 0 0 1 0 6"/>`,
  "speaker-off": `<path d="M3.5 9.5h3.5l4.5-4v13l-4.5-4H3.5z" fill="currentColor"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>`,
  // a head seen from the side, filled (a thin outline is hard to read this small), and its
  // voice as two waves in front of the mouth
  guide: `<path d="M3.5 21v-2.6a7.2 7.2 0 0 1-1.5-4.6C2 9.5 5.3 6 9.3 6c3.9 0 6.9 3 6.9 6.6l1.6 2.6-1.6.7v2a1.6 1.6 0 0 1-1.6 1.6h-2.4V21z" fill="currentColor"/><path d="M19.2 8.6a3.6 3.6 0 0 1 0 4.8M21.4 6.4a6.8 6.8 0 0 1 0 9.2"/>`,
  // the voice commands' menu (the mse-voicekit plugin)
  mic: `<rect x="8.5" y="2.5" width="7" height="12" rx="3.5" fill="currentColor"/><path d="M5 11.5a7 7 0 0 0 14 0M12 18.5v3M8.5 21.5h7"/>`,
  // the same microphone with an echo: what was said comes back as a spoken answer
  "mic-echo": `<rect x="4.8" y="2.5" width="6.4" height="11" rx="3.2" fill="currentColor"/><path d="M2 10.8a6 6 0 0 0 12 0M8 17v4.5M5 21.5h6M16.6 6.2a5.6 5.6 0 0 1 0 7M20 3.6a10 10 0 0 1 0 12.2"/>`,
  // a screen with a record dot; a video camera would look like the webcam
  record: `<rect x="2.5" y="3.5" width="19" height="13.5" rx="2"/><path d="M12 17v3.5M8 20.5h8"/><circle cx="12" cy="10.2" r="3.4" fill="currentColor" stroke="none"/>`,
  search: `<circle cx="10.5" cy="10.5" r="6.8"/><path d="M15.6 15.6l5.4 5.4" stroke-width="3"/>`,
  rest: `<path d="M4 9.5h7.5L4 19h7.5M14.5 3.5h5.5l-5.5 7h5.5"/>`,
  // the stage view (look.js setupStageButton): a flat board of squares seen from above for
  // 2D, a cube with its top lit for 3D
  flat: `<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M12 3.5v17M3.5 12h17"/><rect x="5.5" y="5.5" width="4.5" height="4.5" rx="1" fill="currentColor" stroke="none"/>`,
  cube: `<path d="M12 2.8l8.2 4.6v9.2L12 21.2l-8.2-4.6V7.4z"/><path d="M3.8 7.4L12 12l8.2-4.6M12 12v9.2"/><path d="M12 3.6l7 3.8-7 3.9-7-3.9z" fill="currentColor" stroke="none" opacity="0.35"/>`,
  // how the animals are drawn: a cheerful cartoon face, a film clapperboard (like an
  // animated movie)
  cartoon: `<circle cx="12" cy="12" r="8.8"/><circle cx="9" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="1.2" fill="currentColor" stroke="none"/><path d="M8 13.8a4.6 4.6 0 0 0 8 0"/><path d="M16.8 5.6a5 5 0 0 1 2 2.3" opacity="0.6"/>`,
  // an animal's voice: a paw print calling out, with two sound waves
  "animal-voice": `<ellipse cx="8" cy="16" rx="3.6" ry="3" fill="currentColor" stroke="none"/><ellipse cx="3.6" cy="11.4" rx="1.4" ry="1.8" fill="currentColor" stroke="none"/><ellipse cx="6.4" cy="8" rx="1.4" ry="1.9" fill="currentColor" stroke="none"/><ellipse cx="9.8" cy="8" rx="1.4" ry="1.9" fill="currentColor" stroke="none"/><ellipse cx="12.5" cy="11.4" rx="1.4" ry="1.8" fill="currentColor" stroke="none"/><path d="M16 9.5a4 4 0 0 1 0 5M19 6.8a8 8 0 0 1 0 10.4"/>`,
  // the block colours: a block filled with colour, or a calm one with a coloured edge
  "blocks-bright": `<path d="M3 7.5a2 2 0 0 1 2-2h3l1.5 1.5h5L16 5.5h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="currentColor"/>`,
  "blocks-quiet": `<path d="M3 7.5a2 2 0 0 1 2-2h3l1.5 1.5h5L16 5.5h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M7 12h10" opacity="0.6"/>`,
  "blocks-outline": `<path d="M3 7.5a2 2 0 0 1 2-2h3l1.5 1.5h5L16 5.5h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" stroke-width="2.6"/>`,
  "blocks-words": `<path d="M3 7.5a2 2 0 0 1 2-2h3l1.5 1.5h5L16 5.5h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" stroke-width="1.2" opacity="0.6"/><path d="M7 12h10" stroke-width="2.6"/>`,
  movie: `<rect x="3" y="9.5" width="18" height="11" rx="2"/><path d="M3.4 9.5L2.9 6.8 19.6 3.6l.6 2.8z"/><path d="M7.2 6l2.6 2.6M11.7 5.1l2.6 2.6M16.2 4.3l2.6 2.6"/><path d="M10 13v4.5l4-2.25z" fill="currentColor"/>`,
  // the Blocks bar's filter (app.js): a block with a star (only the ones the solution uses),
  // a block with a tick (the level's own), a block with a clock (every one used till now),
  // a heap of blocks (all of them)
  "blocks-solution": `<path d="M8.0 2.0L14.0 5.4L8.0 8.7L2.0 5.4Z" fill="currentColor" stroke="none" opacity="0.35"/><path d="M8.0 2.0L14.0 5.4L14.0 11.7L8.0 15.0L2.0 11.7L2.0 5.4Z"/><path d="M2.0 5.4L8.0 8.7L14.0 5.4M8.0 8.7L8.0 15.0"/><circle cx="17.6" cy="17.6" r="5.4"/><path d="M17.6 14.3L18.5 16.5L20.8 16.6L19.0 18.1L19.6 20.5L17.6 19.1L15.6 20.5L16.2 18.1L14.4 16.6L16.7 16.5Z" stroke-width="1.1" stroke-linejoin="round"/>`,
  "blocks-needed": `<path d="M8.0 2.0L14.0 5.4L8.0 8.7L2.0 5.4Z" fill="currentColor" stroke="none" opacity="0.35"/><path d="M8.0 2.0L14.0 5.4L14.0 11.7L8.0 15.0L2.0 11.7L2.0 5.4Z"/><path d="M2.0 5.4L8.0 8.7L14.0 5.4M8.0 8.7L8.0 15.0"/><circle cx="17.6" cy="17.6" r="5.4"/><path d="M15.3 17.7l1.6 1.6 3-3.2"/>`,
  "blocks-so-far": `<path d="M8.0 2.0L14.0 5.4L8.0 8.7L2.0 5.4Z" fill="currentColor" stroke="none" opacity="0.35"/><path d="M8.0 2.0L14.0 5.4L14.0 11.7L8.0 15.0L2.0 11.7L2.0 5.4Z"/><path d="M2.0 5.4L8.0 8.7L14.0 5.4M8.0 8.7L8.0 15.0"/><circle cx="17.6" cy="17.6" r="5.4"/><path d="M17.6 15v2.8l1.9 1.2"/>`,
  "blocks-all": `<path d="M12.0 1.5L16.6 4.1L12.0 6.7L7.4 4.1Z" fill="currentColor" stroke="none" opacity="0.35"/><path d="M12.0 1.5L16.6 4.1L16.6 8.9L12.0 11.5L7.4 8.9L7.4 4.1Z"/><path d="M7.4 4.1L12.0 6.7L16.6 4.1M12.0 6.7L12.0 11.5"/><path d="M7.0 10.8L11.6 13.4L7.0 16.0L2.4 13.4Z" fill="currentColor" stroke="none" opacity="0.35"/><path d="M7.0 10.8L11.6 13.4L11.6 18.2L7.0 20.8L2.4 18.2L2.4 13.4Z"/><path d="M2.4 13.4L7.0 16.0L11.6 13.4M7.0 16.0L7.0 20.8"/><path d="M17.0 10.8L21.6 13.4L17.0 16.0L12.4 13.4Z" fill="currentColor" stroke="none" opacity="0.35"/><path d="M17.0 10.8L21.6 13.4L21.6 18.2L17.0 20.8L12.4 18.2L12.4 13.4Z"/><path d="M12.4 13.4L17.0 16.0L21.6 13.4M17.0 16.0L17.0 20.8"/>`,
};

// the icon as an element: <span class="icon"><svg>…</svg></span>, hidden from screen
// readers (the button around it has the words)
export function icon(name) {
  const span = document.createElement("span");
  span.className = `icon icon-${name}`;
  span.setAttribute("aria-hidden", "true");
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SHAPES[name] || ""}</svg>`;
  return span;
}

// pages written in HTML mark the places with <span data-icon="note"></span>
export function fillIcons(root = document) {
  for (const place of root.querySelectorAll("[data-icon]")) {
    place.replaceWith(icon(place.dataset.icon));
  }
}
