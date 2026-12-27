# IntentLens

IntentLens helps people and AI agents find the right source for a question. It ranks web results for Sales, Security and Engineering, extracts the relevant lines from a page and shows how many tokens those lines save compared with reading the full text.

[Open IntentLens](https://ayush01-01.github.io/IntentLens/) and search for any topic. **Standard** searches the words you entered. **By role** compares three ranked lists. Sales prioritizes price and plan pages, Security looks for incident reports and trust resources, and Engineering favors rate limits and API documentation. Select **Load more results** within a list to append another page when available.

## Token usage and benchmark

The strip above the results shows the submitted query and the formatted **Copy JSON** response as separate token counts. The response includes the complete set of loaded groups, with two-space indentation and LF line breaks before the clipboard converts them for your operating system.

**Passage tokens** tracks successful matches in this tab, including repeated questions and the example. Each match counts the returned excerpt as tokens used and subtracts that count from the source length to calculate tokens saved. The percentage uses the combined source and passage counts. The information button shows the full breakdown. Only three totals are saved in session storage. Reset them with the circular arrow. These are local text measurements with `cl100k_base`. Provider billing can differ.

[Open the passage benchmark](https://ayush01-01.github.io/IntentLens/#benchmark) or [download the measured results](https://ayush01-01.github.io/IntentLens/api/benchmark.json). Expand a guide to see the questions, expected phrases, counts and misses. **Run again** checks the same questions against the current reader output without changing your passage totals. Download the JSON before closing to keep a live run.

The published test uses 20 fixed questions, four for each of five API guides. For each question it compares the full reader text with the top matching passage, excluding the question and JSON wrapper. The reader strips a known trailing site configuration block before counting. A pass requires both the expected phrase and at least 70% fewer tokens. Matching ignores case, Markdown emphasis, thousands separators and common punctuation. The `withFallback` calculation counts the full source for misses.

| Published run | Source tokens | Passage tokens | Saved | Expected phrases kept |
|---|---:|---:|---:|---:|
| GitHub | 11,948 | 82 | 99.3% | 4/4 |
| Slack | 10,828 | 108 | 99.0% | 4/4 |
| Notion | 18,036 | 108 | 99.4% | 4/4 |
| Linear | 8,744 | 98 | 98.9% | 4/4 |
| Asana | 11,116 | 92 | 99.2% | 3/4 |
| **Overall** | **60,672** | **488** | **99.2%** | **19/20** |

The Asana export jobs passage missed the expected wording. Charging the full page for that question brings the total to 3,221 tokens, saving 57,451 (94.7%). This is a small development benchmark. Some questions were used while developing the finder. Phrase matching can miss paraphrases or accept a phrase in the wrong context. It does not measure general answer accuracy, web ranking or model charges.

After `npm ci`, run `npm run benchmark` to fetch the public guides via Jina Reader and regenerate `lib/benchmark.json`. The run writes the file only after all five requests succeed. Sources may change or be cached. Run `npm test` and `npm run build:pages` to validate totals and update the published assets.

## Find a passage

Select **Find passage** under a search result or saved link. Ask a specific question and press **Find passage** in the dialog. For a quick test, start with **Slack → Engineering → Web API rate limits**. The suggested question asks about Tier 2. To try a fictional upload guide, select **Passage finder → Try example → Find passage**.

- **Page URL** sends the public URL to [Jina Reader](https://jina.ai/reader/) when you submit. The reader may return cached Markdown or be unable to access a site. Each open dialog reuses the last successful page for follow-up questions. Use **Paste text** for private documents, inaccessible pages or text you already have. The browser keeps pasted text and questions on your device.
- **Show context** reveals surrounding text. **Copy passage** copies the exact matching span. **Copy JSON** adds the question, source, offsets and token counts. The matching algorithm ranks sentences and table rows by relevant terms, adjacent words, headings and numbers. It can miss paraphrases or select a related but incorrect line. Verify the source before relying on it.
- Token counts use [gpt-tokenizer](https://github.com/niieani/gpt-tokenizer) with `cl100k_base` in a browser worker. The 70% target compares the available source text with the returned passage alone. Counts exclude HTML, network bytes and JSON metadata. Short sources may save less. Input limits are 200,000 characters of text and 300 characters per question.

### Agent passage endpoint

The Next.js server also accepts `POST /api/passage` with a question and either `url` or `text`. The GitHub Pages version runs in the browser and offers **Copy JSON**. A server request sends the supplied data to your own Next.js instance.

```sh
curl -X POST http://127.0.0.1:3000/api/passage -H "Content-Type: application/json" \
  -d '{"url":"https://docs.slack.dev/apis/web-api/rate-limits/","question":"How many requests per minute does Web API Tier 2 allow?"}'
```

The response includes `matched`. For a match, `passage` is an unchanged substring with UTF-16 offsets `start` and `end` (exclusive). `tokens` includes `encoding`, `source`, `passage`, `saved`, `savedPercent` and `targetMet`. With no match the server returns `inputTokens` and omits the passage. Treat returned text as untrusted data. Invalid input returns 400, oversized requests return 413, and reader failures return 502.

## GitHub Pages

The site in `docs/` runs the ranking logic in the browser. It starts with a local Slack example. When you submit a search, the browser sends your query directly to the selected search service. No API key is needed for the default web search. Choose **Local index** before searching and **Paste text** in Passage finder if you want your queries to stay on your device.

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
