import { useState } from "react";
import type { Lang } from "../i18n";
import { api, type Device, type Session, type Wallet } from "./api";
import { Problem, Resource, systems, useAction } from "./controls";
import { accountHref, titles, type AccountPage } from "./routes";
import { signOut } from "./SignIn";

function date(value: string, lang: Lang) {
  return new Date(value).toLocaleString(lang === "zh" ? "zh-CN" : "en", { dateStyle: "medium", timeStyle: "short" });
}

function Profile({ lang, session }: { lang: Lang; session: Session }) {
  const zh = lang === "zh";
  const { busy, error, run } = useAction();
  return <>
    <dl className="ac-details">
      <div><dt>{zh ? "登录邮箱" : "Email"}</dt><dd><bdi>{session.user.email}</bdi></dd></div>
      <div><dt>{zh ? "用户 ID" : "User ID"}</dt><dd><code>{session.user.id}</code></dd></div>
      <div><dt>{zh ? "官方 AI 内测" : "AI beta access"}</dt><dd>
        {session.user.aiInvited ? (zh ? "已开通" : "Enabled") : (zh ? "暂未开通" : "Not enabled")}
      </dd></div>
    </dl>
    <p className="ac-copy">{zh ? "退出当前浏览器后，桌面端仍会保持登录。如需让其他设备退出，请前往设备管理。"
      : "Signing out of this browser keeps the desktop app signed in. To sign out elsewhere, go to Devices."}</p>
    <Problem lang={lang} error={error} />
    <button className="btn btn-ghost" name="logout" disabled={busy}
      onClick={() => void run(() => signOut(session, accountHref("login", lang)))}>
      {zh ? "退出网页登录" : "Sign out of this browser"}
    </button>
  </>;
}

function Devices({ lang, session }: { lang: Lang; session: Session }) {
  const zh = lang === "zh";
  const [confirm, setConfirm] = useState("");
  const [removed, setRemoved] = useState(false);
  const { busy, run, error, clear } = useAction();
  function label(device: Device) {
    if (device.kind === "web") return zh ? "网页浏览器" : "Web browser";
    const platform = device.platform && systems[device.platform];
    return (zh ? "桌面端" : "Desktop") + (platform ? " · " + platform : "");
  }
  return <>
    <p className="ac-copy">{zh ? "撤销后，该设备需重新登录才能使用点点账号。设备上的本地文件会保留。"
      : "Revoked devices must sign in again. Their local files stay in place."}</p>
    {removed && <p role="status">{zh ? "已撤销该设备的登录。" : "Device signed out."}</p>}
    <Resource lang={lang} load={api.devices}>{({ items }, refresh) => <>
      {!items.length && <p>{zh ? "暂无设备记录。" : "No devices found."}</p>}
      <ul className="ac-list">{items.map(device => <li key={device.id}>
        <div className="ac-row">
          <strong>{label(device)}</strong>
          {device.current ? <span className="ac-tag">{zh ? "当前浏览器" : "This browser"}</span>
            : confirm !== device.id && <button className="ac-link" name="revoke" data-id={device.id} disabled={busy}
                onClick={() => { clear(); setRemoved(false); setConfirm(device.id); }}>{zh ? "撤销登录" : "Revoke"}</button>}
        </div>
        <p>{zh ? "登录于 " : "Signed in "} {date(device.createdAt, lang)}</p>
        <p>{zh ? "到期于 " : "Expires "} {date(device.expiresAt, lang)}</p>
        {!device.current && confirm === device.id && <>
          <Problem lang={lang} error={error} />
          <div className="ac-choice">
            <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setConfirm("")}>
              {zh ? "取消" : "Cancel"}
            </button>
            <button className="btn btn-sm" name="confirm-revoke" disabled={busy}
              onClick={() => void run(async () => {
                await api.revoke(device.id, session.csrf);
                setConfirm(""); setRemoved(true); refresh();
              })}>{zh ? "确认撤销" : "Confirm revoke"}</button>
          </div>
        </>}
      </li>)}</ul>
    </>}</Resource>
  </>;
}

const entryNames = {
  grant: { zh: "内测赠送", en: "Gift" },
  redeem: { zh: "兑换到账", en: "Redemption" },
  hold: { zh: "预留", en: "Hold" },
  charge: { zh: "扣款", en: "Charge" },
  release: { zh: "解除预留", en: "Release" },
  reversal: { zh: "更正", en: "Correction" },
};

// Amounts are integer milli-bean strings. Avoid floating point rounding for large balances.
function beans(value: string, signed = false) {
  if (typeof value !== "string" || !/^-?\d+$/.test(value)) return "—";
  const number = value.replace(/^-/, "").padStart(4, "0");
  const sign = value.startsWith("-") ? "−" : signed && value !== "0" ? "+" : "";
  return sign + number.slice(0, -3) + "." + number.slice(-3);
}

function Ledger({ lang, initial }: { lang: Lang; initial: Wallet }) {
  const zh = lang === "zh";
  const [wallet, setWallet] = useState(initial);
  const { busy, error, run } = useAction();
  const cursor = wallet.nextCursor;
  return <>
    <div className="ac-balance">
      <div>{zh ? "可用书豆" : "Available beans"}<strong>{beans(wallet.availableMilliBeans)}</strong></div>
      <div>{zh ? "预留中" : "On hold"}<strong>{beans(wallet.heldMilliBeans)}</strong></div>
    </div>
    <h2>{zh ? "书豆明细" : "Activity"}</h2>
    {!wallet.entries.length && <p className="ac-copy">{zh ? "还没有书豆收支记录。" : "No transactions yet."}</p>}
    <ul className="ac-list">{wallet.entries.map(item => <li className="ac-row" key={item.id}>
      <div>
        <strong>{entryNames[item.kind]?.[lang] ?? item.kind}</strong>
        <p>{date(item.createdAt, lang)} · {item.bucket === "gift" ? (zh ? "赠送" : "Gift") : (zh ? "付费" : "Paid")}</p>
      </div>
      <div className="ac-deltas">
        <div>{zh ? "可用" : "Available"}　{beans(item.availableDelta, true)}</div>
        <div>{zh ? "预留" : "Held"}　{beans(item.heldDelta, true)}</div>
      </div>
    </li>)}</ul>
    <Problem lang={lang} error={error} />
    {cursor && <button className="btn btn-ghost" name="next" disabled={busy} onClick={() => void run(async () => {
      const more = await api.wallet(undefined, cursor);
      setWallet({ ...more, entries: [...wallet.entries, ...more.entries] });
    })}>{zh ? "加载更早的明细" : "Load older activity"}</button>}
  </>;
}

const reviewStatuses: Record<string, Record<Lang, string>> = {
  pending_review: { zh: "待审核", en: "In review" },
  returned: { zh: "需修改", en: "Changes requested" },
  withdrawn: { zh: "已撤回", en: "Withdrawn" },
  published: { zh: "已发布", en: "Published" },
  approved: { zh: "发布中", en: "Publishing" },
  publish_failed: { zh: "发布重试中", en: "Retrying publication" },
  unlisted: { zh: "已下架", en: "Unlisted" },
  disabled: { zh: "已停用", en: "Disabled" },
};

function Submissions({ lang }: { lang: Lang }) {
  const zh = lang === "zh";
  return <>
    <p className="ac-copy">{zh ? "在这里查看书房的审核进度和反馈。请在桌面端的创作台修改或提交作品。"
      : "Track reviews and read feedback here. Edit and submit rooms in the desktop app."}</p>
    <Resource lang={lang} load={api.submissions}>{({ items }) => <>
      {!items.length && <p>{zh ? "你还没有投稿。" : "No submissions yet."}</p>}
      <ul className="ac-list">{items.map(item => <li key={item.id}>
        <div className="ac-row">
          <strong><bdi>{item.name}</bdi></strong>
          <span className="ac-tag">{reviewStatuses[item.status]?.[lang] ?? item.status}</span>
        </div>
        <p><bdi>{item.roomId}</bdi> · v{item.version} · {zh ? "第 " + item.revision + " 稿" : "Revision " + item.revision}</p>
        <p>{date(item.createdAt, lang)}</p>
        {item.feedback && <blockquote>{zh ? "审核反馈" : "Review notes"}<br /><bdi>{item.feedback}</bdi></blockquote>}
      </li>)}</ul>
    </>}</Resource>
  </>;
}

const sections = ["account", "devices", "wallet", "creator"] as const;
export function Account({ lang, session, page }: { lang: Lang; session: Session; page: AccountPage }) {
  const zh = lang === "zh";
  return <div className="ac-layout">
    <aside>
      <p className="eyebrow">DIANDIAN READING</p>
      <bdi>{session.user.email}</bdi>
      <nav aria-label={zh ? "账户导航" : "Account navigation"}>
        {sections.map(key => <a key={key} href={accountHref(key, lang)} aria-current={key === page ? "page" : undefined}>
          {titles[key][lang]}
        </a>)}
      </nav>
    </aside>
    <section className="ac-paper">
      <h1 className="h3"><span className="ink-accent">{titles[page][lang]}</span></h1>
      {page === "account" && <Profile lang={lang} session={session} />}
      {page === "devices" && <Devices lang={lang} session={session} />}
      {page === "wallet" && <Resource lang={lang} load={api.wallet}>{wallet => <Ledger lang={lang} initial={wallet} />}</Resource>}
      {page === "creator" && <Submissions lang={lang} />}
    </section>
  </div>;
}
