export const MAX_CHARS = 200000;
export const MAX_QUESTION = 300;

export function pageUrl(value) {
  const error = "Enter a public HTTP or HTTPS page URL without credentials.";
  let url;
  try { url = new URL(value); } catch { throw new Error(error); }
  const host = url.hostname.replace(/\.$/, "");
  if (url.href.length > 2000 || !/^https?:$/.test(url.protocol) || url.username || url.password ||
      url.port || !host.includes(".") || /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
      /\.(?:localhost|internal|local|home|lan)$/.test(host)) throw new Error(error);
  url.hash = "";
  return url.href;
}

export async function readPage(value, signal) {
  const url = pageUrl(value);
  const limit = AbortSignal.timeout(18000);
  const fail = "Couldn’t read this public page. Open the source and paste its text instead.";
  // Only the page URL goes to Reader. Never forward auth, cookies, search keys or questions.
  let response;
  try {
    response = await fetch("https://r.jina.ai/" + url, {
      credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    });
  } catch {
    signal?.throwIfAborted();
    throw new Error(fail);
  }
  if (response.status === 429) throw new Error("The page reader is busy. Paste the text or try again later.");
  if (!response.ok || !response.body) throw new Error(fail);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let content = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      content += chunk.value;
      if (content.length > MAX_CHARS + 4096) {
        await reader.cancel();
        throw new Error("This page is too long. Paste a section of up to 200,000 characters.");
      }
    }
  } finally {
    reader.releaseLock();
  }
  const marker = /^Markdown Content:\s*$/m.exec(content);
  if (!marker || /^Warning: Target URL returned error/im.test(content.slice(0, marker.index))) throw new Error(fail);
  let text = content.slice(marker.index + marker[0].length).trim();
  // Mintlify sometimes appends its entire site navigation/configuration as JSON.
  // Do not count that payload as article text, including in the benchmark.
  const tail = text.lastIndexOf('\n{"docsConfig":');
  if (tail > 0) {
    try {
      const payload = text.slice(tail).replace('}{"page":', '},{"page":');
      const configs = JSON.parse("[" + payload + "]");
      const build = configs.at(-1);
      if (configs[0].docsConfig && build.deploymentId && build.buildId) text = text.slice(0, tail).trimEnd();
    } catch { /* Preserve ordinary text and incomplete JSON. */ }
  }
  if (!text || /^(?:access denied|just a moment|verify you are human|sign in to continue)\b/i.test(text)) throw new Error(fail);
  return { url, text };
}
