import { extractPassage } from "../../../lib/passages.mjs";
import { MAX_QUESTION, pageUrl, readPage } from "../../../lib/page-source.mjs";

export async function POST(request) {
  const reply = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  const fail = (error, status) => reply({ error }, status || 400);
  const payloadLimit = 1250000;
  if (Number(request.headers.get("content-length")) > payloadLimit) return fail("Input too large.", 413);
  let body;
  try {
    const stream = request.body.pipeThrough(new TextDecoderStream());
    let json = "";
    for await (const part of stream) {
      json += part;
      if (json.length > payloadLimit) return fail("Input too large.", 413);
    }
    body = JSON.parse(json);
  } catch {
    return fail("Send a JSON object with question and either text or url.");
  }
  const { text, question, url } = body ?? {};
  if (typeof question !== "string" || !question.trim() || question.length > MAX_QUESTION)
    return fail("Enter a question of up to 300 characters.");
  if ((url === undefined) === (text === undefined)) return fail("Supply either text or url.");
  let source = { text };
  if (url !== undefined) {
    try { pageUrl(url); } catch (error) { return fail(error.message); }
    try { source = await readPage(url, request.signal); }
    catch { return fail("Couldn’t retrieve the page. Supply the text instead.", 502); }
  }
  try {
    return reply({ source: source.url ? "reader" : "text", url: source.url,
      ...extractPassage(source.text, question) });
  } catch (error) {
    return fail(error.message);
  }
}
