import { createRoot } from "react-dom/client";
import { companies, search } from "../lib/search.mjs";
import Workspace from "../app/Workspace";
import "../app/globals.css";

const initial = await search({ q: "Slack" });
createRoot(document.getElementById("root")).render(
  <Workspace initial={initial} companies={companies} browserSearch={search} />
);
