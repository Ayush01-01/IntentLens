import { useEffect, useRef, useState } from "react";
import { Check, CodeXml, Copy, Database, Globe2, X } from "lucide-react";
import { profiles, roles, queryFor } from "../lib/roles.mjs";
import { Brand } from "./Result";

export function Dialog({ title, close, children }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog ref={dialog} onCancel={close} onClick={e => { if (e.target === dialog.current) close(); }}
      aria-labelledby="dialog-title">
      <div className="dialog-inner">
        <header><h2 id="dialog-title">{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}><X size={21} /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function CompanyDialog({ companies, select, close }) {
  return <Dialog title="Featured companies" close={close}>
    <p>Choose a company to compare its pages across all three roles.</p>
    <div className="company-grid">
      {companies.map(name => <button className="light" key={name} onClick={() => select(name)}>
        <Brand company={name} size={20} />{name}
      </button>)}
    </div>
  </Dialog>;
}

export function SourceDialog({ connection, configured, apply, close, staticSite }) {
  const [source, setSource] = useState(connection.source);
  const [provider, setProvider] = useState(connection.provider || configured || "tavily");
  const [key, setKey] = useState(connection.key || "");
  const serverKey = configured === provider;
  const ready = source !== "web" || serverKey || key.trim();
  function submit(event) {
    event.preventDefault();
    if (ready) apply(source === "web" ? { source, provider, key: key.trim() } : { source });
  }
  return <Dialog title="Search source" close={close}>
    <form onSubmit={submit}>
      <div className="choices">
        <button type="button" aria-pressed={source === "auto"} onClick={() => setSource("auto")}>
          <Globe2 size={21} /><span><b>Web search</b><small>Search any topic with Purili. Wikipedia is the backup. No key needed.</small></span>
          {source === "auto" && <Check size={18} />}
        </button>
        <button type="button" aria-pressed={source === "local"} onClick={() => setSource("local")}>
          <Database size={21} /><span><b>Local index</b><small>120 pages from 10 companies. Works offline.</small></span>
          {source === "local" && <Check size={18} />}
        </button>
        <button type="button" aria-pressed={source === "web"} onClick={() => setSource("web")}>
          <CodeXml size={21} /><span><b>Custom provider</b><small>Use a Tavily or Firecrawl API key.</small></span>
          {source === "web" && <Check size={18} />}
        </button>
      </div>
      {source === "web" && <div className="fields">
        <label>Search provider
          <select value={provider} onChange={e => { setProvider(e.target.value); setKey(""); }}>
            <option value="tavily">Tavily</option><option value="firecrawl">Firecrawl</option>
          </select>
        </label>
        {serverKey ? <p>A server key is connected.</p> : <>
          <label>API key<input type="password" autoComplete="off" value={key}
            required onChange={e => setKey(e.target.value)} placeholder={provider === "tavily" ? "tvly-…" : "fc-…"} /></label>
          <small>This key stays in memory until refresh or switching sources.{" "}
            {staticSite ? "Your browser sends queries and the key directly to your chosen provider." : "The server forwards queries to your provider."}{" "}
            <a target="_blank" rel="noreferrer" href={provider === "tavily" ? "https://app.tavily.com/" : "https://www.firecrawl.dev/app/api-keys"}>Get a key</a>
          </small>
        </>}
      </div>}
      <div className="actions"><button type="button" className="light" onClick={close}>Cancel</button>
        <button className="primary" disabled={!ready}>Apply & search</button></div>
    </form>
  </Dialog>;
}

export function ApiDialog({ data, connection, selected, close, copy, message, staticSite, company }) {
  const [role, setRole] = useState(selected || data.role);
  const params = new URLSearchParams({ q: data.q, role, source: data.source });
  const hasSnapshot = company && data.source === "local";
  const url = staticSite && hasSnapshot
    ? new URL("./api/" + company.toLowerCase() + "-" + role + ".json", document.baseURI).href
    : window.location.origin + "/api/search?" + params;
  const usesHeader = Boolean(connection.key && data.source === "web" && !staticSite);
  const request = 'curl "' + url + '"' + (usesHeader
    ? ' -H "X-Provider: ' + connection.provider + '" -H "X-Provider-Key: YOUR_API_KEY"' : "");
  const groups = role === "all" ? roles : [role];
  const output = data.groups.filter(group => groups.includes(group.role));
  return <Dialog title="Search API" close={close}>
    <p>{!staticSite ? "Use this GET endpoint to retrieve ranked links as JSON. For automatic web search, add &page=2 to fetch the next page."
      : hasSnapshot ? "Download the ranked results for this company as a static JSON file."
      : "Copy the current results below. Direct JSON links are available for exact company names in the local index."}</p>
    <div className="fields">
      <label>Agent role
        <select value={role} onChange={e => setRole(e.target.value)}>
          <option value="all" disabled={staticSite && !hasSnapshot && data.role !== "all"}>All three roles</option>
          {Object.entries(profiles).map(([id, item]) => <option key={id} value={id} disabled={staticSite && !hasSnapshot && !data.groups.some(g => g.role === id)}>{item.name}</option>)}
        </select>
      </label>
      <div className="query-preview">
        {groups.map(id => <div key={id}><b>{profiles[id].name}</b><span>{output.find(g => g.role === id)?.query || queryFor(data.q, id, data.source)}</span></div>)}
      </div>
      {(!staticSite || hasSnapshot) && <div className="code"><CodeXml size={18} /><code>{request}</code></div>}
      {usesHeader && <small>Replace YOUR_API_KEY with your provider key when calling the API.</small>}
    </div>
    <div className="actions">
      {output.length === groups.length && <button className="light" onClick={() => copy(JSON.stringify({ ...data, role, groups: output }, null, 2))}>
        <Copy size={16} />Copy JSON</button>}
      {(!staticSite || hasSnapshot) && <button className="primary" onClick={() => copy(request)}><Copy size={16} />Copy cURL</button>}
    </div>
    {message}
  </Dialog>;
}
