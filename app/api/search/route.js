import { handleSearch } from "../../../lib/search.mjs";

export function GET(request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const key = request.headers.get("x-provider-key")?.trim();
  const provider = key ? request.headers.get("x-provider") : null;
  if (key && !["tavily", "firecrawl"].includes(provider)) {
    return Response.json({ error: "Specify tavily or firecrawl in X-Provider." }, { status: 400 });
  }
  return handleSearch(params, { key, provider });
}
