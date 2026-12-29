// Reads what the other MONO apps keep. Read only: nothing here creates, changes or repairs a file of another app.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const PROFILE_RE = /^[a-z0-9][a-z0-9-]{0,30}$/;
export const isProfile = (name) => typeof name === "string" && PROFILE_RE.test(name);

const json = async (file) => {
  try { return JSON.parse((await readFile(file, "utf8")).replace(/^\uFEFF/, "")); }
  catch (e) { if (e.code === "ENOENT") return null; throw e; }
};

/** Profile folders below an app's data folder. */
export const profileDirs = async (dir) => (await readdir(join(dir, "profiles"), { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory() && isProfile(d.name)).map((d) => d.name);

/** The planner's tasks for a profile; "main" means the profile the planner is set to. */
export async function plannerTasks(dir, profile) {
  const id = profile === "main" ? (await json(join(dir, "profiles.json")))?.active : profile;
  return isProfile(id) ? (await json(join(dir, "profiles", id, "tasks.json")))?.tasks ?? [] : [];
}

/** The resume app's file of a profile (the studio profile in this suite), or null. */
export const studioFile = (dir, profile) => json(profile === "main" ? join(dir, "cv.json") : join(dir, "profiles", profile, "cv.json"));
