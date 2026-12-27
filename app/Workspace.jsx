"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowRight, ArrowUpRight, Bookmark, Check, ChevronDown, Clock3, CodeXml, Columns3,
  Copy, Database, Globe2, Grid2X2, History, List, LoaderCircle, Search, TextSearch, X,
} from "lucide-react";
import { profiles, roles } from "../lib/roles.mjs";
import { rank } from "../lib/search.mjs";
import Waves from "./Waves";
import { Brand, Result, ResultGroup } from "./Result";
import { ApiDialog, CompanyDialog, SourceDialog } from "./Dialogs";
import PassageDialog from "./PassageDialog";
import { TokenUsage, BenchmarkDialog, usePassageUsage } from "./TokenUsage";

const automatic = { source: "auto" };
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
  const [connection, setConnection] = useState(automatic);
  const [dialog, setDialog] = useState(null);
  const usage = usePassageUsage();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [submitted, setSubmitted] = useState(initial.q);
  const request = useRef(null);
  const preferredView = useRef(null);
  const input = useRef(null);
  const timer = useRef(null);
  const close = () => {
    if (window.location.hash === "#benchmark") {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
    setDialog(null);
  };
  const openApi = role => setDialog({ name: "api", role });
  const openSource = () => setDialog({ name: "source" });
  const openPassage = item => setDialog({ name: "passage", item });
  const savedUrls = new Set(saved.map(item => item.url));
  const isLocal = connection.source === "local";
  const count = data.groups.reduce((n, g) => n + g.results.length, 0);
  const matched = companies.find(name => name.toLowerCase() === submitted.toLowerCase());
  const examples = companies.filter(name => name !== matched).slice(0, 4);

  useEffect(() => {
    const syncHash = () => {
      if (window.location.hash === "#benchmark") setDialog({ name: "benchmark" });
      else setDialog(current => current?.name === "benchmark" ? null : current);
    };
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);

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

  async function retrieve(q, role, config, signal, page = 1) {
    if (browserSearch) return browserSearch({ q, role, ...config, signal, page });
    const params = new URLSearchParams({ q, role, source: config.source, page });
    const headers = config.key ? { "X-Provider": config.provider, "X-Provider-Key": config.key } : {};
    const res = await fetch("/api/search?" + params, { headers, signal });
    return res.json();
  }

  async function loadMore(group) {
    const controller = request.current ??= new AbortController();
    const result = await retrieve(data.q, group.role, automatic, controller.signal, (group.page || 0) + 1);
    if (controller.signal.aborted) return;
    const next = result.groups?.[0];
    if (!next || next.error || next.provider === "local") throw new Error("Could not load more results.");
    const results = rank([...group.results, ...next.results], data.q, group.role, true);
    setData(current => ({
      ...current, source: "auto", provider: "auto",
      groups: current.groups.map(g => g.role === group.role
        ? { ...next, featured: group.featured ?? next.featured, results }
        : g),
    }));
    if (results.length === group.results.length) notify("No new links on this page");
  }

  function changeView(role) {
    preferredView.current = role;
    if (mode !== role) run(submitted, role, connection, false);
  }

  async function run(text, role, config = connection, record = true) {
    const q = text.trim().replace(/\s+/g, " ");
    if (!q) { input.current?.focus(); return; }
    const company = companies.some(name => name.toLowerCase() === q.toLowerCase());
    role ??= preferredView.current ?? (company || config.source === "local" ? "all" : "standard");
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
    try {
      const result = await retrieve(q, role, config, controller.signal);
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
  const external = <a className="external-search" target="_blank" rel="noreferrer"
    href={"https://www.google.com/search?q=" + encodeURIComponent(submitted)}>
    Search on Google <ArrowUpRight size={15} /></a>;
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
          <button className="source" title="Change search source" onClick={openSource}>
            {isLocal ? <Database size={16} /> : <Globe2 size={16} />}
            {isLocal ? "Local index" : connection.source === "auto" ? "Web search" :
              connection.provider === "tavily" ? "Tavily" : "Firecrawl"}<ChevronDown size={14} />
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
                placeholder={isLocal ? "Search the local index…" : "Search the web for anything…"} value={draft} maxLength={160}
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
                <button aria-pressed={mode === "all"} onClick={() => changeView("all")}>
                  <Columns3 size={16} />By role</button>
                <button aria-pressed={mode === "standard"} onClick={() => changeView("standard")}>
                  <List size={17} />Standard</button>
              </div>
              <button className="light passage-launch" onClick={() => openPassage()}
                title="Find a passage in a URL or pasted text" aria-label="Passage finder">
                <TextSearch size={17} /><span>Passage finder</span>
              </button>
              <button className="light json" title="Copy JSON" aria-label="Copy JSON" disabled={loading || Boolean(error)}
                onClick={() => copy(JSON.stringify(data, null, 2))}><Copy size={16} /><span>Copy JSON</span></button>
            </div>
          </div>
          <TokenUsage data={loading || error ? null : data} usage={usage} openPassage={openPassage} />
          {loading ? <div className="columns" aria-busy="true">
            {(mode === "all" ? roles : ["standard"]).map(role => <div key={role} className="skeleton" />)}
          </div> : error || (!count && !data.groups.some(g => g.error)) ?
            <div className="empty" role="status">
              <Search size={28} /><h2>{error ? "Search unavailable" : "No matching pages"}</h2>
              <p>{error || (isLocal ? "This topic is outside the local index." : "Try fewer words or check the spelling.")}</p>
              <div className="actions">{error && <button className="light" onClick={() => run(submitted, mode)}>Retry</button>}
                {isLocal ? <button className="primary" onClick={() => run(submitted, "standard", automatic)}>Search the web</button>
                  : <>{mode === "all" && <button className="light" onClick={() => changeView("standard")}>Try Standard</button>}
                    {external}</>}
              </div>
            </div> :
            <>
              {mode === "all" && <div className="mobile-roles" aria-label="Choose a role">
                {roles.map(role => <button key={role} className={role} aria-pressed={mobileRole === role}
                  onClick={() => setMobileRole(role)}>{profiles[role].name}</button>)}
              </div>}
              <div className={"columns " + (mode === "standard" ? "single" : "show-" + mobileRole)}>
                {data.groups.map(group => <ResultGroup key={group.role} group={group} saved={savedUrls}
                  findPassage={openPassage}
                  toggle={toggle} inspect={() => openApi(group.role)} retry={() => run(submitted, mode)}
                  loadMore={connection.source === "auto" && (group.hasNext || group.page == null && !group.error)
                    ? () => loadMore(group) : null} />)}
              </div>
              {!isLocal && <div className="more-sources">{external}</div>}
            </>}
        </div>
      </> : <section className="wrap content library">
        <div className="toolbar"><h1>{tab === "Saved" ? "Saved results" : "Search history"}</h1>
          {tab === "History" && history.length > 0 && <button className="light" onClick={() => {
            setHistory([]); persist("history", []);
          }}>Clear history</button>}
        </div>
        {tab === "Saved" && saved.length ? <div className="saved-list">
          {saved.map(item => <Result key={item.url} item={item} saved toggle={toggle} findPassage={openPassage} />)}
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
    {dialog?.name === "benchmark" && <BenchmarkDialog close={close} />}
    {dialog?.name === "passage" && <PassageDialog item={dialog.item} onMatch={usage.record}
      query={tab === "Search" && !matched ? submitted : ""} close={close} copy={copy} message={message} />}
    {dialog?.name === "api" && <ApiDialog data={activeQuery} connection={connection} selected={dialog.role} close={close}
      staticSite={Boolean(browserSearch)} company={matched}
      copy={copy} message={message} />}
    {dialog?.name === "companies" && <CompanyDialog companies={companies} select={name => run(name, "all")} close={close} />}
    {dialog?.name === "source" && <SourceDialog connection={connection} configured={provider}
      staticSite={Boolean(browserSearch)}
      close={close} apply={config => run(draft.trim() || submitted, undefined, config)} />}
    {!dialog && message}
  </>;
}
