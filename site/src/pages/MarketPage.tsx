import { useEffect, useState } from "react";
import type { Lang } from "../i18n";
import { accountHref } from "../account/routes";
import { routePath } from "../routes";
import { SITE_ORIGIN } from "../siteConfig";
import "./market.css";

const lights = ["day", "sunset", "nightOn", "nightOff"] as const;
type Light = typeof lights[number];
const lightNames: Record<Lang, Record<Light, string>> = {
  zh: { day: "白昼", sunset: "落日", nightOn: "夜读", nightOff: "静夜" },
  en: { day: "Day", sunset: "Sunset", nightOn: "Reading", nightOff: "Night" },
};

interface Room {
  id: string;
  name: string;
  author: string;
  description: string;
  version: string;
  license: string;
  bytes: number;
  previews: Record<Light, string>;
}

interface Catalog {
  rooms: Room[];
  updated: string;
}

function catalogUrl() {
  const defaultCatalog = location.origin === SITE_ORIGIN ? "https://cdn.diandianreading.com/market/v1/catalog.json" : "/market/v1/catalog.json";
  return new URL(import.meta.env.VITE_MARKET_CATALOG_URL || defaultCatalog, location.href);
}

// Treat community metadata as untrusted. Images may only use relative file names
// inside the configured CDN directory. Never navigate to or execute package URLs.
function parseCatalog(value: unknown, catalog: URL): Room[] {
  if (!value || typeof value !== "object" || !("rooms" in value) || !Array.isArray(value.rooms)) throw Error();
  const root = new URL(".", catalog);
  return value.rooms.map((entry: Room) => {
    if (!entry || [entry.name, entry.author, entry.id, entry.description, entry.version, entry.license].some(v => typeof v !== "string") ||
      !Number.isSafeInteger(entry.bytes) || entry.bytes < 1 ||
      !/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/.test(entry.id)) throw Error();
    const previews = { ...entry.previews };
    for (const slot of lights) {
      const raw = previews[slot];
      if (typeof raw !== "string" || !/^[a-zA-Z0-9._/-]+$/.test(raw)) throw Error();
      const image = new URL(raw, catalog);
      if (!image.href.startsWith(root.href)) throw Error();
      previews[slot] = image.href;
    }
    return { ...entry, previews };
  });
}

function useCatalog() {
  const [data, setData] = useState<Catalog>();
  const [revision, setRevision] = useState(0);
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");
  useEffect(() => {
    const ctrl = new AbortController();
    setStatus("loading");
    async function refresh() {
      const url = catalogUrl();
      const response = await fetch(url, {
        cache: "no-cache", credentials: "omit", redirect: "error",
        signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(12000)]),
      });
      if (!response.ok) throw Error();
      const rooms = parseCatalog(await response.json(), url);
      if (ctrl.signal.aborted) return;
      setData({ rooms, updated: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
      setStatus("loaded");
    }
    refresh().catch(() => { if (!ctrl.signal.aborted) setStatus("error"); });
    return () => ctrl.abort();
  }, [revision]);
  return { data, status, refresh: () => setRevision(v => v + 1) };
}

function Preview({ room, slot, lang }: { room: Room; slot: Light; lang: Lang }) {
  const [error, setError] = useState(false);
  return <div className="mk-preview">
    {error ? <span>{lang === "zh" ? "预览暂不可用" : "Preview unavailable"}</span>
      : <img src={room.previews[slot]} alt={room.name + " · " + lightNames[lang][slot]} loading="lazy"
        referrerPolicy="no-referrer" onError={() => setError(true)} />}
  </div>;
}

function RoomDetail({ room, lang }: { room: Room; lang: Lang }) {
  const zh = lang === "zh";
  const [slot, setSlot] = useState<Light>("day");
  const [copy, setCopy] = useState<"idle" | "ok" | "manual">("idle");
  const names = lightNames[lang];
  useEffect(() => {
    const old = document.title;
    document.title = room.name + " · " + (zh ? "点点读书书房商店" : "Room market");
    return () => { document.title = old; };
  }, [room.name, zh]);

  return <div className="mk-room">
    <div>
      <Preview key={room.previews[slot]} room={room} slot={slot} lang={lang} />
      <div className="mk-lights" role="group" aria-label={zh ? "切换光照" : "Lighting"}>
        {lights.map(s => <button type="button" key={s} onClick={() => setSlot(s)} aria-pressed={s === slot}>
          <i className={s} />{names[s]}
        </button>)}
      </div>
    </div>
    <div className="mk-info">
      <p className="eyebrow">{zh ? "社区书房" : "COMMUNITY ROOM"}　/　{room.author}</p>
      <h1 className="h2">{room.name}</h1>
      <p>{room.description}</p>
      <div className="mk-meta">v{room.version}　·　{(room.bytes / 1024 / 1024).toFixed(2)} MB　·　{room.license}</div>
      <div className="mk-install">
        <h2>{zh ? "在桌面端试住" : "Try it on desktop"}</h2>
        <p>{zh ? "复制作品 ID，在点点读书「去发现」中粘贴查找，下载后即可试住。" :
          "Copy the ID and paste it into Discover in the desktop app. Download the room to try it."}</p>
        <div className="mk-id">
          <code>{room.id}</code>
          <button className="btn btn-sm" type="button" onClick={async () => {
            try { await navigator.clipboard.writeText(room.id); setCopy("ok"); }
            catch { setCopy("manual"); }
          }}>{copy === "ok" ? (zh ? "已复制" : "Copied") : (zh ? "复制作品 ID" : "Copy ID")}</button>
        </div>
        {copy === "manual" && <p role="alert">{zh ? "请选择上面的 ID 手动复制。" : "Select and copy the ID above."}</p>}
        <a href={routePath({ kind: "download", lang })}>{zh ? "下载点点读书" : "Download diandianreading"} →</a>
      </div>
    </div>
  </div>;
}

export function MarketPage({ lang, roomId }: { lang: Lang; roomId?: string }) {
  const { data, status, refresh } = useCatalog();
  const [term, setTerm] = useState("");
  const zh = lang === "zh";
  const item = data?.rooms.find(r => r.id === roomId);
  const needle = term.trim().toLowerCase();
  const found = data?.rooms.filter(r => [r.name, r.id, r.author].some(v => v.toLowerCase().includes(needle))) ?? [];
  const all = routePath({ kind: "market", lang });
  return <section className="wrap mk">
    {roomId ? <a href={all} className="mk-back">← {zh ? "全部书房" : "All rooms"}</a> :
      <div className="mk-heading">
        <div>
          <p className="eyebrow">DIANDIAN READING　/　ROOMS</p>
          <h1 className="h2"><span className="ink-accent">{zh ? "书房商店" : "Room market"}</span></h1>
          <p>{zh ? "挑一间社区作者的书房，带回桌面慢慢读。" : "Find a reading space for your desktop, created by the community."}</p>
        </div>
        <label className="mk-search">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
          </svg>
          <input type="search" value={term} onChange={e => setTerm(e.target.value)}
            placeholder={zh ? "搜索书房、作者或作品 ID" : "Search room, author or ID"}
            aria-label={zh ? "搜索书房、作者或作品 ID" : "Search room, author or ID"} />
        </label>
      </div>}
    <div className="mk-status">
      <span role="status">{status === "loading" ? (zh ? "正在读取公开目录…" : "Loading public catalog…") :
        status === "error" ? (zh ? "暂时无法更新目录" : "Catalog unavailable") :
          roomId ? "" : zh ? `找到 ${found.length} 间书房` : `${found.length} rooms found`}</span>
      {data && <span>{zh ? "上次更新" : "Last checked"} {data.updated}</span>}
      <button disabled={status === "loading"} type="button" onClick={refresh}>
        {zh ? status === "error" ? "重试" : "刷新" : status === "error" ? "Retry" : "Refresh"}
      </button>
      <a href={accountHref("creator", lang)} rel="nofollow">{zh ? "我的投稿" : "My submissions"} →</a>
    </div>
    {roomId && item && <RoomDetail room={item} lang={lang} />}
    {data && !roomId && found.length > 0 && <div className="mk-cards">
      {found.map(room => <a className="mk-card" key={room.id} href={routePath({ kind: "market", lang, roomId: room.id })}>
        <Preview room={room} slot="day" lang={lang} key={room.previews.day} />
        <div>
          <h2>{room.name} <span>↗</span></h2>
          <p>{room.author}　·　v{room.version}</p>
        </div>
      </a>)}
    </div>}
    {data && ((roomId && !item) || (!roomId && !found.length)) && <div className="mk-empty">
      <h2>{roomId ? (zh ? "找不到公开书房" : "Room unavailable") : needle ? (zh ? "没有匹配的书房" : "No matching rooms") :
        (zh ? "还没有上架的书房" : "No published rooms yet")}</h2>
      {needle ? <button type="button" className="btn btn-ghost" onClick={() => setTerm("")}>{zh ? "清空搜索" : "Clear search"}</button>
        : roomId ? <a href={all}>{zh ? "返回书房商店" : "Back to market"}</a> :
         <p>{zh ? "可以在桌面端的创作台设计自己的书房。" : "Create a room of your own in the desktop app."}</p>}
    </div>}
  </section>;
}
