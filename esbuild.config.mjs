// Bundles src/main.ts into main.js, the one script Obsidian loads.
// `node esbuild.config.mjs` builds once; `--watch` rebuilds on every change.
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
});

if (watch) {
  await context.watch();
} else {
  await context.rebuild();
  await context.dispose();
}
