// What kind of practice a level is (levels.py TASKS): shown on the level for children
// and beside it in the teacher's list, so a teacher can pick e.g. "fix the bug" practice.
import { t } from "./i18n.js";

export const TASKS = ["build", "fix", "finish", "predict"];

const ICONS = { build: "✏️", fix: "🐞", finish: "🧩", predict: "🔮" };

export const taskIcon = (task) => ICONS[task] || ICONS.build;

// the kind's short name: "Fix the bug"
export function taskName(task) {
  switch (task) {
    case "fix":
      return t("Fix the bug");
    case "finish":
      return t("Finish the code");
    case "predict":
      return t("Predict first");
    default:
      return t("Build it yourself");
  }
}

// what to do, for the child on the level
export function taskHow(task) {
  switch (task) {
    case "fix":
      return t("This program has a bug. Run it, watch, then fix it!");
    case "finish":
      return t("This program is started. Run it, then add what is missing.");
    case "predict":
      return t("Read the program first: what will it do?");
    default:
      return t("Build the program yourself, block by block.");
  }
}
