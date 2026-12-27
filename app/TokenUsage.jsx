import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChartNoAxesColumn, ChevronDown, Download, Info, LoaderCircle,
  RotateCcw, ScanText, TextSearch } from "lucide-react";
import { Dialog } from "./Dialogs";
import { runWorker } from "./worker-client.mjs";
import { readPage } from "../lib/page-source.mjs";
import { addUsage, emptyUsage, savings, summarize } from "../lib/metrics.mjs";
import snapshot from "../lib/benchmark.json";

const fmt = value => value.toLocaleString("en-US");
const storageKey = "intentlens-passage-totals";

export function usePassageUsage() {
  const [usage, setUsage] = useState(null);
  useEffect(() => {
    let initial = emptyUsage;
    try {
      const stored = JSON.parse(sessionStorage.getItem(storageKey));
      if (stored && Object.keys(emptyUsage).every(key => Number.isSafeInteger(stored[key]) && stored[key] >= 0))
        initial = stored;
    } catch { /* A private tab can keep the totals in memory. */ }
    setUsage(initial);
  }, []);
  useEffect(() => {
    if (!usage) return;
    try { sessionStorage.setItem(storageKey, JSON.stringify(usage)); } catch { /* Storage is optional. */ }
  }, [usage]);
  return {
    ...(usage || emptyUsage),
    record: tokens => setUsage(previous => addUsage(previous || emptyUsage, tokens)),
    reset: () => setUsage(emptyUsage),
  };
}

function SearchCounts({ data }) {
  const [measured, setMeasured] = useState(null);
  useEffect(() => {
    if (!data) return;
    const request = new AbortController();
    runWorker({ mode: "search", query: data.q, json: JSON.stringify(data, null, 2) }, request.signal)
      .then(result => { if (!request.signal.aborted) setMeasured({ data, result }); })
      .catch(() => { if (!request.signal.aborted) setMeasured({ data, error: true }); });
    return () => request.abort();
  }, [data]);
  if (!data) return "—";
  if (measured?.data !== data) return "Counting…";
  if (measured.error) return "Count unavailable";
  return <>Query <b>{fmt(measured.result.query)}</b> · Results JSON <b>{fmt(measured.result.results)}</b></>;
}

export function TokenUsage({ data, usage, openPassage }) {
  const [expanded, setExpanded] = useState(false);
  const session = savings(usage.source, usage.passage);
  const sample = snapshot.totals;
  return <section className="usage" aria-label="Token usage">
    <div className="usage-strip">
      <div>
        <div className="usage-label"><ScanText size={16} />Search tokens
          <button aria-label="How tokens are counted" title="How tokens are counted" aria-expanded={expanded}
            aria-controls="usage-help" onClick={() => setExpanded(!expanded)}><Info size={15} /></button>
        </div>
        <div aria-live="polite" className="search-counts"><SearchCounts data={data} /></div>
      </div>
      <div>
        <div className="usage-label"><TextSearch size={16} />Passage tokens · this tab
          {usage.matches > 0 && <button onClick={usage.reset} title="Reset passage totals" aria-label="Reset passage totals">
            <RotateCcw size={14} /></button>}
        </div>
        <div aria-live="polite" className="session-counts">
          <b>{fmt(session.passage)}</b> used · <b>{fmt(session.saved)}</b> saved{" "}
          {usage.matches ? <span className="saving-pct">({session.savedPercent}%)</span> :
            <button className="start-passage" onClick={() => openPassage()}>Find a passage</button>}
        </div>
      </div>
      <a className="open-benchmark" href="#benchmark">
        <div className="usage-label"><ChartNoAxesColumn size={16} />Passage benchmark <ArrowUpRight size={15} /></div>
        <div><b>{sample.retained}/{sample.questions}</b> phrases kept · <b>{sample.savedPercent}%</b> fewer tokens</div>
      </a>
    </div>
    <div className="usage-help" hidden={!expanded} id="usage-help">
      <p><strong>Search</strong> measures the submitted query and the full response from Copy JSON separately.
        We use LF line breaks before copying. Counts update when you load more results.</p>
      <p><strong>{usage.matches} {usage.matches === 1 ? "passage" : "passages"}</strong> used {fmt(session.passage)} of {fmt(session.source)} source tokens.
        Each successful match compares the extracted text with its whole source. Repeated requests count separately.
        The benchmark runs independently.</p>
      <p>IntentLens counts text locally with cl100k_base. Your model or provider may tokenize and bill differently.</p>
    </div>
  </section>;
}

function download(report) {
  const blob = new Blob([JSON.stringify(report, null, 2) + "\n"], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "IntentLens-benchmark-" + report.measuredAt.slice(0, 10) + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function BenchmarkPage({ page }) {
  const t = page.totals;
  return <details className="bench-page">
    <summary>
      <span><ChevronDown size={15} />{page.name}</span>
      <span>{fmt(t.source)} → {fmt(t.passage)}</span>
      <span>{t.savedPercent}%</span>
      <span className={t.retained !== t.questions ? "miss" : ""}>{t.retained}/{t.questions}</span>
    </summary>
    <div className="bench-cases">
      <a target="_blank" rel="noreferrer" href={page.url}>Open {page.name} guide <ArrowUpRight size={13} /></a>
      {page.cases.map(c => <div key={c.question}>
        <strong>{c.question}</strong>
        <small>Expected “{c.expected}”</small>
        <small><b className={c.retained ? "saving-pct" : "miss"}>
          {!c.present ? "Missing from source" : c.retained ? "Phrase kept" : "Phrase missed"}</b>
          {" · "}{fmt(c.source)} → {fmt(c.returned)} tokens · {c.targetMet ? "70% goal met" : "Goal missed"}</small>
      </div>)}
    </div>
  </details>;
}

export function BenchmarkDialog({ close }) {
  const [report, setReport] = useState(snapshot);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);
  async function rerun() {
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setError("");
    const pages = [];
    try {
      for (const page of snapshot.pages) {
        setProgress((pages.length + 1) + "/" + snapshot.pages.length + " · " + page.name);
        const { text } = await readPage(page.url, signal);
        const result = await runWorker({ mode: "benchmark", page, text }, signal);
        signal.throwIfAborted();
        pages.push(result);
      }
      setReport({
        measuredAt: new Date().toISOString(), method: snapshot.method, pages,
        totals: summarize(pages.flatMap(page => page.cases)),
      });
    } catch {
      if (!signal.aborted) setError("Couldn’t finish the " + snapshot.pages[pages.length]?.name +
        " test. The previous complete report is still shown. Try again later.");
    } finally {
      if (!signal.aborted) setProgress("");
    }
  }
  const t = report.totals;
  return <Dialog title="Passage benchmark" close={close}>
    <section className="benchmark">
      <p>{report === snapshot ? "Published run" : "Your live run"} · {report.measuredAt.slice(0, 16).replace("T", " ")} UTC</p>
      <div className="bench-totals">
        <div><span>Source tokens</span><b>{fmt(t.source)}</b></div>
        <div><span>Passage tokens</span><b>{fmt(t.passage)}</b></div>
        <div><span>Tokens saved</span><b>{fmt(t.saved)} <em>{t.savedPercent}%</em></b></div>
      </div>
      <p>For <strong>{t.passed} of {t.questions} questions</strong>, the top passage contained the expected phrase
        and used at least 70% fewer tokens. Counting the full page for every miss gives{" "}
        <strong>{t.withFallback.savedPercent}% savings</strong> ({fmt(t.withFallback.passage)} tokens used).</p>
      <div className="bench-grid">
        <div className="bench-labels"><span>Guide</span><span>Source → Used</span><span>Saved</span><span>Kept</span></div>
        {report.pages.map(page => <BenchmarkPage key={page.name} page={page} />)}
      </div>
      <small>Expand a guide to see its questions. Each test counts the reader text once and compares it with
        the top passage using cl100k_base. Questions and JSON are excluded. Matching ignores case and formatting.
        This small phrase test cannot establish overall answer accuracy or API costs.</small>
      <div className="bench-actions">
        <button className="light" onClick={() => download(report)}><Download size={16} />Download JSON</button>
        <button className="primary" disabled={!!progress} onClick={rerun}>
          {progress ? <LoaderCircle className="spin" size={16} /> : <RotateCcw size={16} />}
          {progress || "Run again"}</button>
      </div>
      <small role="status">{error || (progress ? "Reading the latest guides. Previous results remain visible." :
        "A new run reads " + report.pages.length + " public guides via Jina Reader. Download live results before closing.")}</small>
    </section>
  </Dialog>;
}
