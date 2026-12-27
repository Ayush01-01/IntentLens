import { build } from "esbuild";

await build({
  entryPoints: ["scripts/passage-worker.mjs"],
  outfile: "public/passage-worker.js",
  bundle: true,
  minify: true,
  target: "es2022",
  // Keep whitespace tokens escaped so source-formatting tools cannot alter the vocabulary.
  supported: { "template-literal": false },
  charset: "utf8",
  legalComments: "eof",
});
