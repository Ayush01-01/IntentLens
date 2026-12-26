"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowRight, Bookmark, Check, ChevronDown, Clock3, CodeXml, Columns3,
  Copy, Database, Globe2, Grid2X2, History, List, LoaderCircle, Search, X,
} from "lucide-react";
import { profiles, roles } from "../lib/roles.mjs";
import Waves from "./Waves";
import { Brand, Result, ResultGroup } from "./Result";
import { ApiDialog, CompanyDialog, SourceDialog } from "./Dialogs";

const local = { source: "local" };
const tabs = [["Search", Search], ["Saved", Bookmark], ["History", History]];

function readList(name) {
  try {
    const items = JSON.parse(localStorage.getItem("intentlens-" + name));
    if (!Array.isArray(items)) return [];
    return items.filter(item => name === "saved" ? typeof item?.title === "string" &&
      typeof item.url === "string" && URL.canParse(item.url) && /^https?:/.test(item.url) : typeof item === "string");
  } catch {
    return [];
  }
}

function persist(name, items) {
  try {
    localStorage.setItem("intentlens-" + name, JSON.stringify(items));
  } catch {
    // Private browsing may limit storage. The current tab still holds the list.
  }
}

export default function Workspace({ initial, companies, provider, browserSearch }) {
  const [tab, setTab] = useState("Search");
  const [data, setData] = useState(initial);
  const [draft, setDraft] = useState(initial.q);
  const [mode, setMode] = useState("all");
  const [mobileRole, setMobileRole] = useState("sales");
  const [saved, setSaved] = useState([]);
  const [history, setHistory] = useState([]);
  const [connection, setConnection] = useState(local);
  const [dialog, setDialog] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [submitted, setSubmitted] = useState(initial.q);
  const request = useRef(null);
  const input = useRef(null);
  const timer = useRef(null);
  const close = () => setDialog(null);
  const openApi = role => setDialog({ name: "api", role });
  const openSource = web => setDialog({ name: "source", web });
  const savedUrls = new Set(saved.map(item => item.url));
  const isLocal = connection.source === "local";
  const count = data.groups.reduce((n, g) => n + g.results.length, 0);
  const matched = companies.find(name => name.toLowerCase() === submitted.toLowerCase());
  const examples = companies.filter(name => name !== matched).slice(0, 4);

  useEffect(() => {
    const sync = () => { setSaved(readList("saved")); setHistory(readList("history")); };
    sync();
    window.addEventListener("storage", sync);
    return () => {
      request.current?.abort();
      clearTimeout(timer.current);
      window.removeEventListener("storage", sync);
    };
  }, []);

  function notify(text) {
    clearTimeout(timer.current);
    setNotice(text);
    timer.current = setTimeout(() => setNotice(""), 1900);
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      notify("Copied to clipboard");
    } catch {
      window.prompt("Copy this text", text);
    }
  }

  function toggle(item) {
    const next = savedUrls.has(item.url) ? saved.filter(row => row.url !== item.url) : [item, ...saved];
    setSaved(next);
    persist("saved", next);
    notify(savedUrls.has(item.url) ? "Removed from saved" : "Result saved");
  }

  async function run(text, role = mode, config = connection, record = true) {
    const q = text.trim().replace(/\s+/g, " ");
    if (!q) { input.current?.focus(); return; }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    close();
    setLoading(true);
    setError("");
    setTab("Search");
    setDraft(q);
    setSubmitted(q);
    setMode(role);
    setConnection(config);
    const params = new URLSearchParams({ q, role, source: config.source });
    const headers = config.key ? { "X-Provider": config.provider, "X-Provider-Key": config.key } : {};
    try {
      let result;
      if (browserSearch) {
        result = await browserSearch({ q, role, ...config, signal: controller.signal });
      } else {
        const res = await fetch("/api/search?" + params, { headers, signal: controller.signal });
        result = await res.json();
      }
      if (controller.signal.aborted) return;
      if (result.error || result.groups.every(group => group.error)) {
        setError(result.error || result.groups?.[0]?.error || "Search failed. Try again.");
        return;
      }
      setData(result);
      if (record && result.groups.some(group => group.results.length)) {
        const recent = [q, ...history.filter(item => item.toLowerCase() !== q.toLowerCase())].slice(0, 30);
        setHistory(recent);
        persist("history", recent);
      }
    } catch {
      if (!controller.signal.aborted) setError("Could not complete the search. Check the server and try again.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  const message = notice && <output className="toast"><Check size={16} />{notice}</output>;
  const activeQuery = error || loading ? { q: submitted, source: connection.source, role: mode, groups: [] } : data;

  return <>
    <header className="topbar">
      <div className="wrap nav">
        <button className="wordmark" onClick={() => setTab("Search")} aria-label="IntentLens home">
          <span className="mark"><i /><i /><i /></span>IntentLens
        </button>
        <nav aria-label="Workspace">
          {tabs.map(([name, Icon]) => <button key={name} onClick={() => setTab(name)}
            aria-current={tab === name ? "page" : undefined}>
            <Icon size={17} />{name}{name === "Saved" && saved.length > 0 && <span>{saved.length}</span>}
          </button>)}
        </nav>
        <div className="tools">
          <button className="source" title="Change search source" onClick={() => openSource(false)}>
            {isLocal ? <Database size={16} /> : <Globe2 size={16} />}
            {isLocal ? "Local index" : "Web search"}<ChevronDown size={14} />
          </button>
          <button className="light api" onClick={() => openApi()}><CodeXml size={17} />API</button>
        </div>
      </div>
    </header>
    <main>
      {tab === "Search" ? <>
        <section className="hero">
          <Waves />
          <div className="search-area">
            <h1>One search, <em>three perspectives.</em></h1>
            <form className="search" role="search" onSubmit={e => { e.preventDefault(); run(draft); }}>
              <Search className="search-icon" size={22} strokeWidth={1.9} />
              <input ref={input} type="text" aria-label="Search a company or topic" autoComplete="off"
                placeholder="Search a company or topic…" value={draft} maxLength={160}
                onChange={e => setDraft(e.target.value)} />
              {draft && <button type="button" className="icon clear" aria-label="Clear search"
                onClick={() => { setDraft(""); input.current.focus(); }}><X size={18} /></button>}
              <button className="primary submit" aria-label="Search" disabled={!draft.trim()}>
                <span>Search</span>{loading ? <LoaderCircle className="spin" size={19} /> : <ArrowRight size={19} />}
              </button>
            </form>
            <div className="examples"><span>Try</span>
              {examples.map(name => <button key={name} onClick={() => run(name)}><Brand company={name} size={15} />{name}</button>)}
              <button className="browse" onClick={() => setDialog({ name: "companies" })} title="Browse companies"
                aria-label="Browse companies"><Grid2X2 size={15} /></button>
            </div>
          </div>
        </section>
        <div className="wrap content">
          <div className="toolbar">
            <div className="query-title">
              {matched && <Brand company={matched} size={26} />}
              <h2 title={submitted}>{matched || submitted}</h2>
              <span aria-live="polite">{loading ? "Searching…" : error ? "Search failed" : count + (count === 1 ? " result" : " results")}</span>
            </div>
            <div className="view-tools">
              <div className="switch" aria-label="Result view">
                <button aria-pressed={mode === "all"} onClick={() => mode !== "all" && run(submitted, "all", connection, false)}>
                  <Columns3 size={16} />By role</button>
                <button aria-pressed={mode === "standard"} onClick={() => mode !== "standard" && run(submitted, "standard", connection, false)}>
                  <List size={17} />Standard</button>
              </div>
              <button className="light json" title="Copy JSON" aria-label="Copy JSON" disabled={loading || Boolean(error)}
                onClick={() => copy(JSON.stringify(data, null, 2))}><Copy size={16} /><span>Copy JSON</span></button>
            </div>
          </div>
          {loading ? <div className="columns" aria-busy="true">
            {(mode === "all" ? roles : ["standard"]).map(role => <div key={role} className="skeleton" />)}
          </div> : error || (!count && !data.groups.some(g => g.error)) ?
            <div className="empty" role="status">
              <Search size={28} /><h2>{error ? "Search unavailable" : "No matching pages"}</h2>
              <p>{error || (isLocal ? "Try a company in the local index or connect web search for other topics." : "Try another company or a broader query.")}</p>
              <div className="actions">{error && <button className="light" onClick={() => run(submitted)}>Retry</button>}
                {isLocal && <button className="light" onClick={() => setDialog({ name: "companies" })}>Browse companies</button>}
                <button className="primary" onClick={() => openSource(true)}>{isLocal ? "Connect web search" : "Search source"}</button>
              </div>
            </div> :
            <>
              {mode === "all" && <div className="mobile-roles" aria-label="Choose a role">
                {roles.map(role => <button key={role} className={role} aria-pressed={mobileRole === role}
                  onClick={() => setMobileRole(role)}>{profiles[role].name}</button>)}
              </div>}
              <div className={"columns " + (mode === "standard" ? "single" : "show-" + mobileRole)}>
                {data.groups.map(group => <ResultGroup key={group.role} group={group} saved={savedUrls}
                  toggle={toggle} inspect={() => openApi(group.role)} retry={() => run(submitted)} />)}
              </div>
            </>}
        </div>
      </> : <section className="wrap content library">
        <div className="toolbar"><h1>{tab === "Saved" ? "Saved results" : "Search history"}</h1>
          {tab === "History" && history.length > 0 && <button className="light" onClick={() => {
            setHistory([]); persist("history", []);
          }}>Clear history</button>}
        </div>
        {tab === "Saved" && saved.length ? <div className="saved-list">
          {saved.map(item => <Result key={item.url} item={item} saved toggle={toggle} />)}
        </div> : tab === "History" && history.length ? <div className="history">
          {history.map(q => <button key={q} onClick={() => run(q)}><Clock3 size={18} />{q}<ArrowRight size={17} /></button>)}
        </div> : <div className="empty">
          {tab === "Saved" ? <Bookmark size={30} /> : <History size={30} />}
          <h2>{tab === "Saved" ? "No saved results yet" : "No searches yet"}</h2>
          <p>{tab === "Saved" ? "Use the bookmark on a result to keep it here." : "Your recent searches will appear here."}</p>
          <button className="light" onClick={() => setTab("Search")}>Go to search</button>
        </div>}
      </section>}
    </main>
    {dialog?.name === "api" && <ApiDialog data={activeQuery} connection={connection} selected={dialog.role} close={close}
      staticSite={Boolean(browserSearch)} company={matched}
      copy={copy} message={message} />}
    {dialog?.name === "companies" && <CompanyDialog companies={companies} select={name => run(name, "all", local)} close={close} />}
    {dialog?.name === "source" && <SourceDialog connection={connection} configured={provider} startWeb={dialog.web}
      staticSite={Boolean(browserSearch)}
      close={close} apply={config => run(draft.trim() || submitted, mode, config)} />}
    {!dialog && message}
  </>;
}
