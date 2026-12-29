// Checks the agent-facing docs. Run: node tools/check-docs.mjs
// Fails when CLAUDE.md is over budget, an "(expires YYYY-MM-DD)" date has
// passed, a file named in backticks is missing, any tracked text file holds
// control or zero-width characters, a page names an old ?v= of a file it
// uses, or commands.html or admin.html is out of
// date with the bot's command guide. Never edits anything, except:
//   --stamp  record the bot guide's current fingerprint in both pages
//            (run after the commands-page-writer agent rebuilds them)
//   --versions  update the ?v= fingerprints of the files a page names
//   --hook   for the SessionStart hook: print problems as a reminder, always exit 0
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
const HOOK = process.argv.includes("--hook");

const WORD_BUDGET = 400; // raise only after pruning
const problems = [];

function mdFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name).replace(/\\/g, "/");
    if (statSync(p).isDirectory()) return mdFiles(p);
    return p.endsWith(".md") ? [p] : [];
  });
}

const docs = ["CLAUDE.md", "README.md", ...mdFiles("docs"), ...mdFiles(".claude")]
  .filter((f) => existsSync(f));

const words = readFileSync("CLAUDE.md", "utf8").split(/\s+/).filter(Boolean).length;
if (words > WORD_BUDGET) problems.push(`CLAUDE.md: ${words} words, budget ${WORD_BUDGET}`);

// Today in UK time, as YYYY-MM-DD (en-CA formats that way).
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());

for (const file of docs) {
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    for (const m of line.matchAll(/\(expires (\d{4}-\d{2}-\d{2})\)/g)) {
      if (m[1] < today) problems.push(`${file}:${i + 1}: expired ${m[1]}`);
    }
    // Only backticked tokens that look like repo paths: no spaces, not
    // absolute, and containing a "/" or a file extension.
    for (const m of line.matchAll(/`([^`\s]+)`/g)) {
      const token = m[1].replace(/^\.\//, "");
      if (/^[!?/~]|:/.test(token)) continue;
      if (!/\/|\.[a-z0-9]+$/i.test(token)) continue;
      if (!existsSync(token)) problems.push(`${file}:${i + 1}: missing file \`${m[1]}\``);
    }
  });
}

// Hidden characters in every tracked text file.
function isHidden(code) {
  if (code === 9 || code === 10 || code === 13) return false;
  return code < 32 || code === 127 ||
    (code >= 0x200b && code <= 0x200f) || (code >= 0x2028 && code <= 0x202e) ||
    (code >= 0x2060 && code <= 0x2064) || code === 0xfeff;
}
const tracked = execSync("git ls-files -co --exclude-standard", { encoding: "utf8" })
  .split("\n").filter((f) => f && existsSync(f) && /\.(md|html|js|mjs|json|css|sh|txt)$|^CNAME$|^\.gitignore$/.test(f));
for (const file of tracked) {
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    for (const ch of line) {
      if (isHidden(ch.charCodeAt(0))) {
        problems.push(`${file}:${i + 1}: hidden character code ${ch.charCodeAt(0).toString(16)}`);
        break;
      }
    }
  });
}

// Browsers keep each file for 10 minutes, so a page can run its new script with
// an old stylesheet. A page that names a file as "assets/x.css?v=<fingerprint>"
// always gets the pair that belongs together.
for (const file of tracked.filter((f) => f.endsWith(".html"))) {
  const page = readFileSync(file, "utf8");
  const fresh = page.replace(/(assets\/[\w-]+\.(?:css|js))\?v=\w*/g, (_, asset) =>
    asset + "?v=" + createHash("sha256").update(readFileSync(asset, "utf8").replace(/\r\n/g, "\n")).digest("hex").slice(0, 8));
  if (fresh === page) continue;
  if (process.argv.includes("--versions")) {
    writeFileSync(file, fresh);
    console.log(`${file}: file versions updated`);
  } else problems.push(`${file}: a stylesheet or script it names has changed. Run node tools/check-docs.mjs --versions`);
}

// Command pages vs the bot's guide. Read only; skipped where the bot repo
// isn't checked out next to this one (such as on GitHub).
const BOT_GUIDE = "../gunsmoke-ts-bot/docs/COMMANDS.md";
const MARK = /<!-- commands-source sha256=([0-9a-f]*) -->/;
const COMMAND_PAGES = ["commands.html", "admin.html"];
if (existsSync(BOT_GUIDE)) {
  const guide = readFileSync(BOT_GUIDE, "utf8").replace(/\r\n/g, "\n");
  const hash = createHash("sha256").update(guide).digest("hex");
  for (const file of COMMAND_PAGES.filter((f) => existsSync(f))) {
    const page = readFileSync(file, "utf8");
    if (process.argv.includes("--stamp")) {
      const tag = `<!-- commands-source sha256=${hash} -->`;
      const anchor = '<div id="commands">';
      writeFileSync(file, MARK.test(page) ? page.replace(MARK, tag) : page.replace(anchor, `${tag}\n  ${anchor}`));
      console.log(`${file} stamped with the bot guide's fingerprint`);
    } else if ((MARK.exec(page) || [])[1] !== hash) {
      problems.push(`${file} is out of date: the bot's docs/COMMANDS.md has changed. ` +
        "Tell the owner, rebuild it with the commands-page-writer agent, then run node tools/check-docs.mjs --stamp");
    }
  }
}

if (problems.length) {
  console.log((HOOK ? "Reminder from tools/check-docs.mjs:\n" : "") + problems.join("\n"));
  process.exit(HOOK ? 0 : 1);
}
if (!HOOK) console.log("check-docs: ok");
