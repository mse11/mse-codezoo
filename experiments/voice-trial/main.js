// The first trial page: shows a command, records it while the button (or Space) is held, lets
// the model write it as text, and counts how often the right command is understood.
import { match, prompts } from "./commands.js";
import { $, RATE, WORDS, cells, codezooVoice, copyButton, createEngine, decode, padded, pushToTalk, totalsText } from "./shared.js";

const NAMES = new Intl.DisplayNames(["en"], { type: "language" });
const MODEL_LANGUAGES = ["en", "pl", "de", "es", "fr", "it", "pt", "nl", "el", "ar", "ja", "ko", "vi", "zh"];

const state = { list: [], at: 0, rows: [], busy: false };
const engine = createEngine((text) => ($("status").textContent = text));
const note = (text, name = "") => {
  $("heard").textContent = text;
  $("heard").className = name;
};

function buttons() {
  const ready = Boolean(engine.running) && !state.busy;
  if (!$("talk").classList.contains("on")) $("talk").disabled = !(ready && state.at < state.list.length);
  $("robot").disabled = !ready;
  $("load").disabled = state.busy;
  for (const id of ["lang", "hears", "device", "skip", "again"]) $(id).disabled = state.busy;
}

// --- the trial ------------------------------------------------------------------------------
async function one(getSound, who) {
  const prompt = state.list[state.at];
  state.busy = true;
  buttons();
  let failed = null;
  try {
    const audio = padded(await decode(await getSound()));
    const got = await engine.ask({ type: "hear", audio, language: $("hears").value || null });
    const found = match(got.text, $("lang").value);
    const result = found.status === "match" ? (found.key === prompt.key ? "match" : "wrong") : found.status;
    state.rows.push({
      said: prompt.says, want: prompt.key, wrote: got.text, command: found.key, next: found.next?.key, result,
      score: found.score, ms: got.ms, seconds: audio.length / RATE, who, on: engine.running, lang: $("lang").value, hears: $("hears").value || "any",
    });
    state.at++;
  } catch (error) {
    failed = error;
  }
  state.busy = false;
  show();
  if (failed) {
    console.error(failed);
    note(`That didn't work, try it again: ${failed.message}`, "wrong");
  }
  return !failed;
}
// the command that would be carried out; when none would, what came nearest
function commandOf(row) {
  if (row.result === "unsure") return `${row.command} or ${row.next}?`;
  if (row.result === "none") return row.command ? `none (nearest: ${row.command})` : "none";
  return row.command;
}
function show() {
  const prompt = state.list[state.at];
  $("count").textContent = prompt ? `Say (${state.at + 1} of ${state.list.length}):` : "";
  $("say").textContent = prompt ? prompt.says : "All done. Thank you!";
  const last = state.rows.at(-1);
  note(last ? `${last.said}: ${WORDS[last.result]} (the model wrote “${last.wrote}”)` : "", last?.result);
  $("rows").replaceChildren(
    ...state.rows.map((row) =>
      cells([row.said], [row.wrote], [commandOf(row)], [WORDS[row.result], row.result], [row.score.toFixed(2), "num"], [`${(row.ms / 1000).toFixed(2)} s`, "num"]),
    ).reverse(),
  );
  $("totals").textContent = totalsText(state.rows);
  buttons();
}
function restart() {
  state.list = prompts($("lang").value);
  state.at = 0;
  state.rows = [];
  show();
}

// CodeZoo's own voice says every command
async function robot() {
  if (state.at >= state.list.length) restart(); // all said: once more from the start
  try {
    note("Loading CodeZoo's voice…");
    const voice = await codezooVoice($("lang").value);
    let fails = 0;
    while (state.at < state.list.length && fails < 3) {
      fails = (await one(() => voice(state.list[state.at].says, 1.1, $("aloud").checked), "CodeZoo's voice")) ? 0 : fails + 1;
    }
  } catch (error) {
    note(error.message, "wrong");
  }
}

$("hears").append(...MODEL_LANGUAGES.map((code) => new Option(NAMES.of(code), code)), new Option("any language (guess)", ""));
$("lang").addEventListener("change", () => {
  $("hears").value = $("lang").value === "sk" ? "pl" : "en"; // Slovak isn't there; Polish is the nearest
  restart();
});
$("hears").addEventListener("change", restart);
$("device").addEventListener("change", () => {
  engine.stop();
  $("status").textContent = "Press “Load the model” to change where it runs.";
  restart();
});
$("load").addEventListener("click", async () => {
  const loading = engine.load($("device").value);
  buttons();
  await loading;
  buttons();
});
$("skip").addEventListener("click", () => { if (state.at < state.list.length) { state.at++; show(); } });
$("again").addEventListener("click", restart);
$("robot").addEventListener("click", robot);
copyButton($("copy"), () => {
  const lines = state.rows.map((r) => [r.lang, r.hears, r.on, r.who, r.said, r.wrote, r.want, r.command, r.result, r.score.toFixed(2), Math.round(r.ms)].join("\t"));
  return [$("totals").textContent, "commands\tmodel language\truns on\twho\tsaid\twrote\twanted\tcommand\tresult\talike\tms", ...lines].join("\n");
});
pushToTalk($("talk"), { heard: (sound) => one(() => sound, "you"), note });
window.codezooTrial = state; // for the browser console
$("lang").dispatchEvent(new Event("change"));
