// Bundles src/main.ts into main.js, the one script Obsidian loads.
// `node esbuild.config.mjs` builds once; `--watch` rebuilds on every change.
import { appendFileSync, readdirSync, readFileSync } from "node:fs";
import esbuild from "esbuild";

const watch = process.argv.includes("--watch");

const context = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  // Obsidian supplies these at run time; bundling a second copy of CodeMirror
  // would give the plugin's decorations classes the editor does not recognise.
  // The @lezer packages are bundled: the plugin parses notes with its own copy
  // and never hands the trees to the editor. Node's and Electron's modules are
  // not external, so a dependency that imports one fails the build rather
  // than the plugin on mobile.
  external: ["obsidian", "@codemirror/*"],
  format: "cjs",
  target: "es2021",
  logLevel: "info",
  sourcemap: watch ? "inline" : false,
  outfile: "main.js",
  metafile: true,
});

// The licenses of the bundled packages ask that their notices go with every
// copy, and a release hands out main.js without the repository around it.
function licenseNotices(metafile) {
  const inputs = Object.entries(metafile.outputs["main.js"].inputs);
  const folders = new Set();
  for (const [path, { bytesInOutput }] of inputs) {
    const folder = /^.*node_modules\/(?:@[^/]+\/)?[^/]+/.exec(path)?.[0];
    if (folder && bytesInOutput > 0) folders.add(folder);
  }
  return [...folders].sort().map((folder) => {
    const files = readdirSync(folder).filter((name) => /^(licen[cs]e|.*notices?)\b/i.test(name));
    if (!files.some((name) => /^licen[cs]e/i.test(name))) {
      throw new Error(`${folder} has no license file to put in main.js`);
    }
    const name = folder.slice(folder.lastIndexOf("node_modules/") + "node_modules/".length);
    const text = files.map((file) => readFileSync(`${folder}/${file}`, "utf8").trim()).join("\n\n");
    return `\n/*! Bundled package: ${name}\n\n${text.replaceAll("*/", "* /")}\n*/\n`;
  });
}

if (watch) {
  await context.watch();
} else {
  const { metafile } = await context.rebuild();
  appendFileSync("main.js", licenseNotices(metafile).join(""));
  await context.dispose();
}
