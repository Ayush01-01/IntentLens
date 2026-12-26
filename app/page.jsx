import { companies, configuredProvider, search } from "../lib/search.mjs";
import Workspace from "./Workspace";

export const dynamic = "force-dynamic";

export default async function Page() {
  const initial = await search({ q: "Slack" });
  return <Workspace initial={initial} companies={companies} provider={configuredProvider()} />;
}
