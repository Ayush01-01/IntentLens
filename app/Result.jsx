import { ArrowUpRight, Bookmark, CodeXml, Globe2, ShieldCheck, TrendingUp, List, SquareTerminal } from "lucide-react";
import { profiles } from "../lib/roles.mjs";

export function Brand({ company, size = 17 }) {
  if (!company) return <Globe2 size={size} aria-hidden />;
  return <img src={"./brands/" + company.toLowerCase() + ".png"} width={size} height={size} alt="" />;
}

export function Result({ item, saved, toggle }) {
  const host = new URL(item.url).hostname.replace(/^www\./, "");
  const action = saved ? "Remove from saved" : "Save result";
  return (
    <article className="result">
      <a href={item.url} target="_blank" rel="noopener noreferrer">
        <span className="domain"><Brand company={item.company} />{host}</span>
        <h3>{item.title}<ArrowUpRight size={15} strokeWidth={1.8} /></h3>
        {item.snippet && <p>{item.snippet}</p>}
      </a>
      <button className={"icon bookmark" + (saved ? " marked" : "")} onClick={() => toggle(item)}
        aria-label={action + " · " + item.title} aria-pressed={saved} title={action}>
        <Bookmark size={18} fill={saved ? "currentColor" : "none"} />
      </button>
    </article>
  );
}

const roleIcons = { sales: TrendingUp, security: ShieldCheck, engineering: CodeXml, standard: List };

export function ResultGroup({ group, saved, toggle, inspect, retry }) {
  const { role, results, error } = group;
  const profile = profiles[role];
  const RoleIcon = roleIcons[role];
  return (
    <section className={"panel " + role} aria-label={profile.name + " results"}>
      <header className="panel-top">
        <div className="role-icon"><RoleIcon size={22} strokeWidth={2.15} /></div>
        <div><h2>{profile.name}</h2><p>{profile.focus}</p></div>
        <button className="icon inspect" onClick={inspect} title="Inspect search query"
          aria-label={"Inspect " + profile.name + " query"}><SquareTerminal size={19} /></button>
      </header>
      {results.map(item => <Result key={item.url} item={item} saved={saved.has(item.url)} toggle={toggle} />)}
      {!results.length && <div className="no-group">
        <p>{error || "No matching pages for this role."}</p>
        {error && <button className="light" onClick={retry}>Retry search</button>}
      </div>}
    </section>
  );
}
