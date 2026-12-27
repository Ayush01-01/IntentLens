import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, CodeXml, Copy, FileText, Link2, LoaderCircle, TextSearch } from "lucide-react";
import { Dialog } from "./Dialogs";
import { MAX_CHARS, MAX_QUESTION, pageUrl, readPage } from "../lib/page-source.mjs";

const sampleQuestion = "How many uploads are allowed per minute?";
const sampleText = `Example API guide

Create a project before sending files. Each project has its own upload queue, storage limit and access settings. Use the project identifier shown in your dashboard to check which queue a file belongs to.

File formats
The service accepts photos, plain text and PDF files. A single file may be up to 25 MB. Larger files should be split into smaller parts before they are added to the queue.

Rate limits
Each project allows up to 100 uploads per minute. If the queue is full, the service returns a retry time. Wait until that time before sending another request.

Storage
Completed uploads are available in the project library. Files remain there until the owner deletes them. Project owners can download a list of stored files and review the total space used in settings.`;

function suggestedQuestion(item, query) {
  if (!item) return "";
  if (query) return query;
  if (item.url === "https://docs.slack.dev/apis/web-api/rate-limits/")
    return "How many requests per minute does Web API Tier 2 allow?";
  if (item.url.includes("docs.github.com/") && item.url.endsWith("/rate-limits-for-the-rest-api"))
    return "How many unauthenticated requests can I make per hour?";
  return item.title.slice(0, MAX_QUESTION);
}

function analyze(text, question, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker("./passage-worker.js?v=1");
    const abort = () => { worker.terminate(); reject(signal.reason); };
    signal.addEventListener("abort", abort, { once: true });
    function finish({ result, error }) {
      signal.removeEventListener("abort", abort);
      worker.terminate();
      if (error) reject(new Error(error));
      else resolve(result);
    }
    worker.onmessage = event => finish(event.data);
    worker.onerror = () => finish({ error: "Couldn’t load the tokenizer. Refresh the page and try again." });
    worker.postMessage({ text, question });
  });
}

function Match({ result, text, copy }) {
  const [show, setShow] = useState(false);
  const { tokens, passage, start, end } = result;
  const before = text.slice(Math.max(0, start - 360), start);
  const after = text.slice(end, end + 360);
  const percentage = tokens.savedPercent;
  return <div className="match">
    <div className="token-summary">
      <div><strong>{tokens.source.toLocaleString()}</strong> source tokens</div>
      <span aria-hidden="true">→</span>
      <div><strong>{tokens.passage.toLocaleString()}</strong> returned</div>
      <b className={tokens.targetMet ? "met" : ""}>{percentage}% saved</b>
    </div>
    <div className="token-meter" aria-hidden="true"><i style={{ width: (100 - percentage) + "%" }} /></div>
    <small>Source text vs. passage · cl100k_base · {tokens.targetMet ? "70% goal met" : "Below 70% savings"}</small>
    <div className="passage-heading"><strong>Best matching passage</strong>
      {(before || after) && <button type="button" aria-expanded={show}
        onClick={() => setShow(!show)}>{show ? "Hide context" : "Show context"}</button>}
    </div>
    <blockquote>{show && before}<mark>{passage}</mark>{show && after}</blockquote>
    <small>{result.source === "reader" ? "From the page text returned by Jina Reader." :
      result.source === "example" ? "From the fictional example guide." : "From your pasted text."} Verify the match in context.</small>
    <div className="actions">
      <button className="light" onClick={() => copy(JSON.stringify(result, null, 2))}><CodeXml size={16} />Copy JSON</button>
      <button className="primary" onClick={() => copy(passage)}><Copy size={16} />Copy passage</button>
    </div>
  </div>;
}

export default function PassageDialog({ item, query, close, copy, message }) {
  const [mode, setMode] = useState(item ? "url" : "text");
  const [url, setUrl] = useState(item?.url || "");
  const [text, setText] = useState("");
  const [question, setQuestion] = useState(() => suggestedQuestion(item, query));
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [output, setOutput] = useState(null);
  const request = useRef(null);
  const cached = useRef(null);
  const results = useRef(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (output || error) results.current?.scrollIntoView({ block: "nearest" });
  }, [output, error]);

  function clear() {
    request.current?.abort();
    setOutput(null);
    setError("");
    setBusy("");
  }
  async function run(event) {
    event.preventDefault();
    clear();
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    try {
      let document = { text };
      if (mode === "url") {
        setBusy("Reading page…");
        const clean = pageUrl(url.trim());
        if (cached.current?.url !== clean) cached.current = await readPage(clean, signal);
        document = cached.current;
      }
      signal.throwIfAborted();
      setBusy("Finding passage…");
      const passage = await analyze(document.text, question, signal);
      if (signal.aborted) return;
      const source = mode === "url" ? "reader" : text === sampleText ? "example" : "text";
      setOutput({ text: document.text, result: { source, url: document.url, ...passage } });
    } catch (err) {
      if (!signal.aborted) setError(err.message || "Couldn’t process the page. Try pasting the text.");
    } finally {
      if (!signal.aborted) setBusy("");
    }
  }
  return <Dialog title="Passage finder" close={close}>
    <div className="passage-form">
      <p>Ask a question and copy the matching lines. Aim for 70% fewer tokens.</p>
      <div className="passage-modes">
        <div className="switch">
          <button aria-pressed={mode === "url"} onClick={() => { clear(); setMode("url"); }}><Link2 size={16} />Page URL</button>
          <button aria-pressed={mode === "text"} onClick={() => { clear(); setMode("text"); }}><FileText size={16} />Paste text</button>
        </div>
        <button className="sample" onClick={() => {
          clear(); setMode("text"); setText(sampleText); setQuestion(sampleQuestion);
        }}>Try example</button>
      </div>
      <form className="fields" onSubmit={run}>
        {mode === "url" ? <div>
          <label>Public page URL<input type="url" required maxLength={2000} value={url}
            onChange={e => { clear(); setUrl(e.target.value); }} placeholder="https://example.com/docs" /></label>
          <small>Only the URL goes to Jina Reader. Use pasted text for private pages.{" "}
            {item && url === item.url && <a href={item.url} target="_blank" rel="noreferrer">Open source <ArrowUpRight size={12} /></a>}
          </small>
        </div> : <div>
          <label>Source text<textarea required value={text} rows={output ? 3 : 5} placeholder="Paste an article or documentation here…"
            onChange={e => { clear(); setText(e.target.value); }} /></label>
          <small>{text === sampleText ? "Fictional API guide · " : ""}Processed in this browser · {text.length.toLocaleString()} / {MAX_CHARS.toLocaleString()} characters</small>
        </div>}
        <label>Question<input value={question} maxLength={MAX_QUESTION} required placeholder={sampleQuestion}
          onChange={e => { clear(); setQuestion(e.target.value); }} /></label>
        <button className="primary" disabled={!!busy || !question.trim() ||
          (mode === "url" ? !url.trim() : !text.trim() || text.length > MAX_CHARS)}>
          {busy ? <LoaderCircle className="spin" size={17} /> : output?.result.matched ? <Check size={17} /> : <TextSearch size={17} />}
          {busy || "Find passage"}
        </button>
      </form>
      <div ref={results} aria-live="polite">
        {error && <p className="reader-error">{error} {mode === "url" &&
          <button onClick={() => { clear(); setMode("text"); }}>Paste text</button>}</p>}
        {output && (output.result.matched
          ? <Match result={output.result} text={output.text} copy={copy} />
          : <p className="reader-error">No matching passage found. Try words from the page or another source.</p>)}
      </div>
    </div>
    {message}
  </Dialog>;
}
