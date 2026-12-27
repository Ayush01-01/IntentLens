# IntentLens

[Open IntentLens](https://ayush01-01.github.io/IntentLens/) and search for any topic. **Standard** searches the words you entered. **By role** compares three ranked lists. Sales prioritizes price and plan pages, Security looks for incident reports and trust resources, and Engineering favors rate limits and API documentation. Select **Load more results** within a list to append another page when available.

## GitHub Pages

The site in `docs/` runs the ranking logic in the browser. It starts with a local Slack example. When you submit a search, the browser sends your query directly to the selected search service. No API key is needed for the default web search. Choose **Local index** before searching if you want your queries to stay on your device.

Agents can fetch a precomputed response from `api/{company}-{role}.json` relative to the site URL, for example [Slack engineering](docs/api/slack-engineering.json). Company names are lowercase. Role options are `sales`, `security`, `engineering`, `all` and `standard`. Use **Copy JSON** for other queries. The dynamic endpoint further below runs with the Next.js server.

To update the Pages site, run `npm ci`, `npm test` and `npm run build:pages`, then commit the updated source and `docs/` on the publishing branch. The Pages publishing source is the `/docs` folder on `main`.

## Run locally

Use Node.js 22.12 or newer. On Windows, extract the folder and double-click **Start IntentLens.cmd**. Open the Local URL printed in the terminal. The first launch downloads the packages.

Alternatively, run these commands in the project folder.

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open [IntentLens](http://127.0.0.1:3000). If port 3000 is busy, use the address in the terminal. For a production build, run `npm run build`, then `npm start -- --hostname 127.0.0.1`. Run `npm test` to check ranking, deduplication, validation and simulated web responses.

## Try a comparison

1. Search for **best gaming laptops**. Scroll down and select **Load more results**. Each new page filters out duplicate links.
2. Search for **OpenAI** and select **By role**. Use the terminal icon to inspect each query. Your selected view stays active for subsequent searches until you change it or reload.
3. Select the grid icon under the search bar for all ten indexed companies. On a phone, switch roles using the three role buttons.
4. Bookmark results or repeat a query from **History**. Saved links and up to 30 recent successful searches are stored in the current browser. **Copy JSON** exports the current response.

## Sources

**Web search** uses [Purili](https://puri.li/developer/documentation) by default. Each role requests a separate page. The app filters generated links, unusable URLs and duplicates. If a first page is unavailable or empty, the app shows local matches for featured companies or tries [Wikipedia](https://en.wikipedia.org/). The list header names the source. The number of results depends on index coverage. The Google link opens your query separately when you click it.

**Local index** searches 120 selected pages from Slack, GitHub, Notion, Stripe, Figma, Linear, Asana, Vercel, Dropbox and Cloudflare. Each record in `lib/index.json` contains a URL, a title and an editorial description. This offline mode and the precomputed JSON files keep the top three results per group. A web search for an exact featured company name puts these picks first and adds web results.

**Custom provider** uses [Tavily](https://docs.tavily.com/documentation/api-reference/endpoint/search) or [Firecrawl](https://docs.firecrawl.dev/features/search). Select **Web search → Custom provider**, pick a provider and enter a key. The key stays in memory until refresh or switching sources. GitHub Pages sends the key directly to the chosen provider. For server configuration, copy `.env.example` to `.env.local`, set one provider key and restart. The app requests up to 15 links per selected role. Keep the server local when using a personal key.

## Next.js agent endpoint

```sh
curl "http://127.0.0.1:3000/api/search?q=best+gaming+laptops&role=standard&source=auto&page=1"
curl "http://127.0.0.1:3000/api/search?q=Slack&role=engineering&source=local"
```

| Parameter | Accepted values |
|---|---|
| `q` | Company or topic, 1–160 characters |
| `role` | `all` (default), `sales`, `security`, `engineering`, `standard` |
| `source` | `auto` (keyless web search), `local` (API default) or `web` (custom provider) |
| `page` | Starts at 1. For `source=auto`, increment when the group's `hasNext` is true. |

The response includes the original query and a `groups` array. Each group contains a role, the actual search query and ranked results with title, URL, snippet and company when recognized. A partial provider failure sets `error` on the affected group. Full provider failure returns HTTP 502. Invalid input returns 400 and missing web credentials return 422.

For `source=web` only, use a server key or send the headers `X-Provider` (tavily or firecrawl) and `X-Provider-Key`. The API dialog generates the corresponding cURL command with a placeholder for session keys.

Built with Next.js and React. Fonts are DM Sans and Instrument Serif via Fontsource. Interface icons come from Lucide. Brand marks use [SVG Logos](https://github.com/gilbarbara/logos) and [Simple Icons](https://simpleicons.org/) via Iconify.
