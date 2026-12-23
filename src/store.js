import fs from "node:fs";
import path from "node:path";

const file = path.join(process.cwd(), "data", "state.json");

function blank() {
  return { sessions: {}, warnings: {} };
}

export function loadState() {
  try {
    return Object.assign(blank(), JSON.parse(fs.readFileSync(file, "utf8")));
  } catch (e) {
    return blank();
  }
}

export function saveState(state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state, null, 2));
}
