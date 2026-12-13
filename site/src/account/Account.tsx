import { useEffect, useState, type ReactNode } from "react";
import type { Lang } from "../i18n";
import { REDEEM_STORE_URL, VERSION } from "../siteConfig";
import { api, type Device, type Session, type Wallet } from "./api";
import { Loading, Problem, systems, useAction } from "./controls";
import {
  avatarInitial,
  displayHandle,
  formatBeans,
  formatDateTime,
  formatShortDateTime,
  remainingTimeLabel,
} from "./format";
import {
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  DownloadSmallIcon,
  GlobeIcon,
  HomeIcon,
  LaptopIcon,
  LogOutIcon,
  OverviewIcon,
  ShieldIcon,
  SparklesIcon,
  WalletIcon,
} from "./icons";
import { accountHref, titles, type Section } from "./routes";
import { signOut } from "./SignIn";

interface OverviewData {
  wallet: Wallet | null;
  devices: Device[] | null;
}

function Overview({ lang, session, overview, loading, navigate }: {
  lang: Lang;
  session: Session;
  overview: OverviewData;
  loading: boolean;
  navigate: (next: Section) => void;
}) {
  const zh = lang === "zh";
  const [copiedId, setCopiedId] = useState(false);
  const { busy, error, run } = useAction();
  const handle = displayHandle(session.user.email);
  const initial = avatarInitial(session.user.email);
  const guidesHref = zh ? "/guides/" : "/en/guides/";
  const downloadHref = zh ? "/download/" : "/en/download/";
  const privacyHref = zh ? "/privacy/" : "/en/privacy/";

  const devices = overview.devices ?? [];
  const desktopDevices = devices.filter((d) => d.kind === "desktop");
  const webDevices = devices.filter((d) => d.kind === "web");
  const latestDesktop = desktopDevices[0];

  async function copyUserId() {
    try {
      await navigator.clipboard.writeText(session.user.id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Fallback: user can still select the monospace ID.
    }
  }

  return (
    <div className="ac-stack">
      {/* Hero Reader Card */}
      <section className="ac-hero-card">
        <div className="ac-hero-main">
          <div className="ac-avatar-lg" aria-hidden="true">
            {initial}
            <i className="ac-online-dot" />
          </div>
          <div className="ac-hero-info">
            <div className="ac-hero-badges">
              <span className="ac-status-chip is-online">
                <i className="ac-dot" aria-hidden="true" />
                {zh ? "网页端在线" : "Signed in on web"}
              </span>
              <span className={session.user.aiInvited ? "ac-status-chip is-accent" : "ac-status-chip"}>
                <SparklesIcon size={12} />
                {session.user.aiInvited
                  ? (zh ? "官方 AI · 已开通内测" : "Hosted AI · Beta active")
                  : (zh ? "官方 AI · 内测申请中" : "Hosted AI · Waitlist")}
              </span>
            </div>
            <h1 className="ac-hero-title">
              {zh ? `你好，${handle}` : `Welcome back, ${handle}`}
            </h1>
            <p className="ac-hero-email"><bdi>{session.user.email}</bdi></p>
          </div>
        </div>
        <div className="ac-hero-actions">
          <a className="btn btn-sm" href={downloadHref}>
            <DownloadSmallIcon size={14} />
            <span>{zh ? "下载桌面端" : "Desktop app"}</span>
          </a>
          <a className="btn btn-sm btn-ghost" href={guidesHref}>
            <HomeIcon size={14} />
            <span>{zh ? "使用指南" : "Guides"}</span>
          </a>
        </div>
      </section>

      {/* Live 3-Metric Workspace Grid */}
      <section className="ac-kpi-grid" aria-label={zh ? "账户摘要" : "Account summary"}>
        <button type="button" className="ac-kpi-card" onClick={() => navigate("wallet")}>
          <div className="ac-kpi-top">
            <span className="ac-kpi-icon is-accent" aria-hidden="true"><WalletIcon size={16} /></span>
            <span className="ac-kpi-label">{zh ? "可用书豆" : "Available beans"}</span>
          </div>
          <div className="ac-kpi-value">
            {loading && !overview.wallet ? (
              <span className="ac-skeleton" aria-hidden="true" />
            ) : overview.wallet ? (
              formatBeans(overview.wallet.availableMilliBeans)
            ) : (
              "—"
            )}
          </div>
          <div className="ac-kpi-foot">
            <span>
              {overview.wallet
                ? (zh
                    ? `预留中 ${formatBeans(overview.wallet.heldMilliBeans)}`
                    : `${formatBeans(overview.wallet.heldMilliBeans)} on hold`)
                : (zh ? "查看书豆余额与流水" : "View wallet & activity")}
            </span>
            <ArrowRightIcon size={14} />
          </div>
        </button>

        <button type="button" className="ac-kpi-card" onClick={() => navigate("devices")}>
          <div className="ac-kpi-top">
            <span className="ac-kpi-icon" aria-hidden="true"><LaptopIcon size={16} /></span>
            <span className="ac-kpi-label">{zh ? "在线设备会话" : "Active sessions"}</span>
          </div>
          <div className="ac-kpi-value">
            {loading && !overview.devices ? (
              <span className="ac-skeleton" aria-hidden="true" />
            ) : overview.devices ? (
              zh ? `${devices.length} 台` : `${devices.length}`
            ) : (
              "—"
            )}
          </div>
          <div className="ac-kpi-foot">
            <span>
              {overview.devices
                ? (zh
                    ? `桌面端 ${desktopDevices.length} · 网页 ${webDevices.length}`
                    : `${desktopDevices.length} desktop · ${webDevices.length} web`)
                : (zh ? "管理已登录的设备" : "Manage active devices")}
            </span>
            <ArrowRightIcon size={14} />
          </div>
        </button>

        {latestDesktop ? (
          <button type="button" className="ac-kpi-card" onClick={() => navigate("devices")}>
            <div className="ac-kpi-top">
              <span className="ac-kpi-icon is-live" aria-hidden="true">
                <ShieldIcon size={16} />
              </span>
              <span className="ac-kpi-label">{zh ? "桌面端联动" : "Desktop link"}</span>
            </div>
            <div className="ac-kpi-value is-status">
              <i className="ac-dot" aria-hidden="true" />
              <span>{latestDesktop.platform ? systems[latestDesktop.platform] : (zh ? "已连接" : "Linked")}</span>
            </div>
            <div className="ac-kpi-foot">
              <span>
                {zh
                  ? `最近连接 ${formatShortDateTime(latestDesktop.createdAt, lang)}`
                  : `Linked ${formatShortDateTime(latestDesktop.createdAt, lang)}`}
              </span>
              <ArrowRightIcon size={14} />
            </div>
          </button>
        ) : (
          <a className="ac-kpi-card" href={downloadHref}>
            <div className="ac-kpi-top">
              <span className="ac-kpi-icon" aria-hidden="true">
                <DownloadSmallIcon size={16} />
              </span>
              <span className="ac-kpi-label">{zh ? "桌面端联动" : "Desktop link"}</span>
            </div>
            <div className="ac-kpi-value is-status is-muted">
              <span>{zh ? "未连接" : "Not linked"}</span>
            </div>
            <div className="ac-kpi-foot">
              <span>{zh ? `下载桌面端 v${VERSION}` : `Get desktop v${VERSION}`}</span>
              <ArrowRightIcon size={14} />
            </div>
          </a>
        )}
      </section>

      {/* Account Details & Security Card */}
      <section className="ac-card">
        <div className="ac-card-head">
          <div>
            <h2 className="ac-card-title">{zh ? "账号与会话安全" : "Account & session security"}</h2>
            <p className="ac-card-sub">
              {zh
                ? "网页登录与桌面端登录相互独立，每次会话最长有效 7 天；本地书籍与笔记不会上传。"
                : "Web and desktop sessions are isolated for up to 7 days each. Local books and notes remain on your device."}
            </p>
          </div>
        </div>

        <dl className="ac-details">
          <div>
            <dt>{zh ? "登录邮箱" : "Signed-in email"}</dt>
            <dd><bdi>{session.user.email}</bdi></dd>
          </div>
          <div>
            <dt>{zh ? "读者 ID" : "Reader ID"}</dt>
            <dd className="ac-id-cell">
              <code>{session.user.id}</code>
              <button type="button" className="ac-copy-btn" onClick={() => void copyUserId()}>
                {copiedId ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
                <span>{copiedId ? (zh ? "已复制" : "Copied") : (zh ? "复制" : "Copy")}</span>
              </button>
            </dd>
          </div>
          <div>
            <dt>{zh ? "官方 AI 内测资格" : "Hosted AI beta"}</dt>
            <dd>
              <span className={session.user.aiInvited ? "ac-pill is-live" : "ac-pill"}>
                {session.user.aiInvited ? (zh ? "已开通" : "Enabled") : (zh ? "暂未开通" : "Not enabled")}
              </span>
            </dd>
          </div>
          <div>
            <dt>{zh ? "隐私与数据说明" : "Privacy & data"}</dt>
            <dd>
              <a className="ac-link" href={privacyHref} target="_blank" rel="noreferrer">
                {zh ? "查看隐私政策 ↗" : "Read privacy policy ↗"}
              </a>
            </dd>
          </div>
        </dl>

        <Problem lang={lang} error={error} />

        <div className="ac-card-foot ac-mobile-logout-foot">
          <p className="ac-foot-hint">
            {zh
              ? "退出当前浏览器不会影响已登录的桌面端；如需下线其他设备，请前往设备管理。"
              : "Signing out of this browser keeps desktop sessions active. Use Devices to revoke them remotely."}
          </p>
          <button
            className="btn btn-sm btn-ghost ac-danger-ghost ac-mobile-only-btn"
            name="logout"
            type="button"
            disabled={busy}
            onClick={() => void run(() => signOut(session, accountHref("login", lang)))}
          >
            <LogOutIcon size={14} />
            <span>{zh ? "退出网页登录" : "Sign out of this browser"}</span>
          </button>
        </div>
      </section>
    </div>
  );
}

function Devices({ lang, session, items, refresh }: {
  lang: Lang;
  session: Session;
  items: Device[];
  refresh: () => void;
}) {
  const zh = lang === "zh";
  const [confirm, setConfirm] = useState("");
  const [removed, setRemoved] = useState(false);
  const { busy, run, error, clear } = useAction();

  function label(device: Device) {
    if (device.kind === "web") return zh ? "网页浏览器" : "Web browser";
    const platform = device.platform && systems[device.platform];
    return (zh ? "点点读书桌面端" : "diandianreading Desktop") + (platform ? " · " + platform : "");
  }

  return (
    <div className="ac-stack">
      <section className="ac-card">
        <div className="ac-card-head">
          <div>
            <h1 className="ac-page-title">{titles.devices[lang]}</h1>
            <p className="ac-card-sub">
              {zh
                ? "撤销后该设备需重新登录，本地书库与笔记不受影响。"
                : "Revoked sessions must sign in again; local books and notes stay intact."}
            </p>
          </div>
          <span className="ac-count-chip">
            {zh ? `共 ${items.length} 个活跃会话` : `${items.length} active`}
          </span>
        </div>

        {removed && (
          <div className="ac-success-bar" role="status">
            <CheckIcon size={15} />
            <span>{zh ? "已撤销该设备的登录会话。" : "That device session has been revoked."}</span>
          </div>
        )}

        {!items.length ? (
          <div className="ac-empty">
            <LaptopIcon size={24} />
            <strong>{zh ? "暂无活跃设备记录" : "No active devices found"}</strong>
          </div>
        ) : (
          <ul className="ac-device-list">
            {items.map((device) => {
              const remain = remainingTimeLabel(device.expiresAt, lang);
              return (
                <li key={device.id} className={device.current ? "ac-device-item is-current" : "ac-device-item"}>
                  <div className="ac-device-main">
                    <span className={device.kind === "desktop" ? "ac-device-icon is-desktop" : "ac-device-icon"} aria-hidden="true">
                      {device.kind === "desktop" ? <LaptopIcon size={18} /> : <GlobeIcon size={18} />}
                    </span>
                    <div className="ac-device-info">
                      <div className="ac-device-title-row">
                        <strong>{label(device)}</strong>
                        {device.current && (
                          <span className="ac-status-chip is-online">
                            <i className="ac-dot" aria-hidden="true" />
                            {zh ? "当前浏览器" : "This browser"}
                          </span>
                        )}
                      </div>
                      <p className="ac-device-meta">
                        <span>{zh ? "登录于 " : "Signed in "}{formatDateTime(device.createdAt, lang)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {zh ? "到期于 " : "Expires "}{formatDateTime(device.expiresAt, lang)}
                          {remain ? `（${remain}）` : ""}
                        </span>
                      </p>
                    </div>
                    {!device.current && confirm !== device.id && (
                      <button
                        className="ac-revoke-btn"
                        name="revoke"
                        type="button"
                        data-id={device.id}
                        disabled={busy}
                        onClick={() => {
                          clear();
                          setRemoved(false);
                          setConfirm(device.id);
                        }}
                      >
                        {zh ? "撤销登录" : "Revoke"}
                      </button>
                    )}
                  </div>

                  {!device.current && confirm === device.id && (
                    <div className="ac-confirm-bar">
                      <p>
                        {zh
                          ? "确认立即下线该设备？本地书库和笔记不会受到影响。"
                          : "Sign this device out immediately? Its local files stay intact."}
                      </p>
                      <Problem lang={lang} error={error} />
                      <div className="ac-confirm-actions">
                        <button
                          className="btn btn-sm btn-ghost"
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirm("")}
                        >
                          {zh ? "取消" : "Cancel"}
                        </button>
                        <button
                          className="btn btn-sm ac-danger-btn"
                          name="confirm-revoke"
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              await api.revoke(device.id, session.csrf);
                              setConfirm("");
                              setRemoved(true);
                              refresh();
                            })
                          }
                        >
                          {zh ? "确认撤销" : "Confirm revoke"}
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

const entryNames = {
  grant: { zh: "内测赠送", en: "Beta gift" },
  redeem: { zh: "兑换到账", en: "Redemption" },
  hold: { zh: "对话预留", en: "Hold" },
  charge: { zh: "官方 AI 扣款", en: "AI charge" },
  release: { zh: "解除预留", en: "Hold released" },
  reversal: { zh: "账单更正", en: "Adjustment" },
};

const REDEEM_CODE_PATTERN = /^[a-f\d]{32}$/i;

function Ledger({ lang, session, initial }: { lang: Lang; session: Session; initial: Wallet }) {
  const zh = lang === "zh";
  const [wallet, setWallet] = useState(initial);
  const [code, setCode] = useState("");
  const [formatError, setFormatError] = useState("");
  const [redeemedNotice, setRedeemedNotice] = useState("");
  const { busy: loadingMore, error: moreError, run: runMore } = useAction();
  const { busy: redeeming, error: redeemError, run: runRedeem, clear: clearRedeemError } = useAction();
  const cursor = wallet.nextCursor;
  const downloadHref = zh ? "/download/" : "/en/download/";

  useEffect(() => {
    setWallet(initial);
  }, [initial]);

  async function handleRedeem() {
    const trimmed = code.trim();
    if (!REDEEM_CODE_PATTERN.test(trimmed)) {
      setFormatError(zh ? "请输入完整的 32 位书豆兑换码。" : "Enter a valid 32-character redemption code.");
      return;
    }
    setFormatError("");
    setRedeemedNotice("");
    const key = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now());
    await api.redeem(trimmed, session.csrf, key);
    setCode("");
    setRedeemedNotice(zh ? "兑换成功，书豆已实时到账。" : "Code redeemed. Your beans have been added.");
    const latest = await api.wallet();
    setWallet(latest);
    window.dispatchEvent(new Event("diandian:web-wallet"));
  }

  return (
    <div className="ac-stack">
      <section className="ac-wallet-hero">
        <div className="ac-wallet-tile is-primary">
          <span className="ac-wallet-label">{zh ? "可用书豆" : "Available beans"}</span>
          <strong className="ac-wallet-num">{formatBeans(wallet.availableMilliBeans)}</strong>
          <span className="ac-wallet-hint">
            {zh ? "用于点点读书桌面端官方 AI 伴读" : "Ready for hosted AI in the desktop app"}
          </span>
        </div>
        <div className="ac-wallet-tile">
          <span className="ac-wallet-label">{zh ? "预留中" : "On hold"}</span>
          <strong className="ac-wallet-num">{formatBeans(wallet.heldMilliBeans)}</strong>
          <span className="ac-wallet-hint">
            {zh ? "官方 AI 进行中暂扣的额度，结束后按实际结算" : "Temporarily reserved while an AI turn runs"}
          </span>
        </div>
      </section>

      <section className="ac-card ac-redeem-card">
        <div className="ac-card-head">
          <div>
            <h2 className="ac-card-title">{zh ? "充值与兑换书豆" : "Top up with a redemption code"}</h2>
            <p className="ac-card-sub">
              {zh
                ? "输入购买或获赠的 32 位书豆兑换码，核销后余额立即到账，桌面端同步可用。"
                : "Enter a 32-character bean code to credit your wallet immediately across web and desktop."}
            </p>
          </div>
          {REDEEM_STORE_URL && (
            <a className="btn btn-sm btn-ghost" href={REDEEM_STORE_URL} target="_blank" rel="noreferrer">
              <span>{zh ? "获取兑换码 ↗" : "Buy a code ↗"}</span>
            </a>
          )}
        </div>

        <form
          className="ac-redeem-form"
          onSubmit={(event) => {
            event.preventDefault();
            clearRedeemError();
            setFormatError("");
            setRedeemedNotice("");
            void runRedeem(handleRedeem);
          }}
        >
          <input
            name="redeem-code"
            type="text"
            aria-label={zh ? "32 位书豆兑换码" : "32-character redemption code"}
            placeholder={zh ? "输入 32 位书豆兑换码" : "Enter 32-character bean code"}
            autoComplete="off"
            spellCheck={false}
            maxLength={40}
            value={code}
            disabled={redeeming}
            onChange={(event) => {
              setCode(event.target.value);
              if (formatError) setFormatError("");
              if (redeemedNotice) setRedeemedNotice("");
            }}
          />
          <button type="submit" className="btn btn-sm" disabled={redeeming || !code.trim()}>
            {redeeming ? (zh ? "正在核销…" : "Redeeming…") : (zh ? "立即兑换" : "Redeem")}
          </button>
        </form>

        {redeemedNotice && (
          <div className="ac-success-bar ac-redeem-feedback" role="status">
            <CheckIcon size={15} />
            <span>{redeemedNotice}</span>
          </div>
        )}
        {formatError && (
          <div className="ac-error ac-redeem-feedback" role="alert">
            <span>{formatError}</span>
          </div>
        )}
        <Problem lang={lang} error={redeemError} context="redeem" />
      </section>

      <section className="ac-card">
        <div className="ac-card-head">
          <div>
            <h1 className="ac-page-title">{zh ? "书豆账单明细" : "Bean activity"}</h1>
            <p className="ac-card-sub">
              {zh ? "每笔赠送、兑换码充值与官方 AI 结算均精确记录到千分之一书豆。" : "Every gift, redemption, and AI settlement recorded to 0.001 beans."}
            </p>
          </div>
          {wallet.entries.length > 0 && (
            <span className="ac-count-chip">
              {zh ? `已显示 ${wallet.entries.length} 条` : `${wallet.entries.length} entries`}
            </span>
          )}
        </div>

        {!wallet.entries.length ? (
          <div className="ac-empty">
            <WalletIcon size={24} />
            <strong>{zh ? "还没有书豆收支记录" : "No bean transactions yet"}</strong>
            <p>
              {zh
                ? "在上方输入书豆兑换码，或在点点读书桌面端使用官方 AI 后，所有明细都会同步到这里。"
                : "Redeem a bean code above or run hosted AI on desktop to see transactions here."}
            </p>
            <a className="btn btn-sm btn-ghost" href={downloadHref}>
              <DownloadSmallIcon size={14} />
              <span>{zh ? "下载点点读书桌面端" : "Download desktop app"}</span>
            </a>
          </div>
        ) : (
          <ul className="ac-ledger-list">
            {wallet.entries.map((item) => {
              const positive = item.availableDelta !== "0" && !item.availableDelta.startsWith("-");
              const negative = item.availableDelta.startsWith("-");
              const hasHeldDelta = item.heldDelta !== "0";
              return (
                <li className="ac-ledger-item" key={item.id}>
                  <div className="ac-ledger-left">
                    <span
                      className={
                        positive
                          ? "ac-ledger-dot is-plus"
                          : negative
                            ? "ac-ledger-dot is-minus"
                            : "ac-ledger-dot"
                      }
                      aria-hidden="true"
                    >
                      {positive ? "+" : negative ? "−" : "·"}
                    </span>
                    <div>
                      <div className="ac-ledger-title-row">
                        <strong>{entryNames[item.kind]?.[lang] ?? item.kind}</strong>
                        <span className="ac-bucket-tag">
                          {item.bucket === "gift" ? (zh ? "赠送" : "Gift") : (zh ? "付费" : "Paid")}
                        </span>
                      </div>
                      <p className="ac-ledger-time">{formatDateTime(item.createdAt, lang)}</p>
                    </div>
                  </div>
                  <div className="ac-deltas">
                    <div className={positive ? "is-plus" : negative ? "is-minus" : ""}>
                      {formatBeans(item.availableDelta, true)}
                    </div>
                    {hasHeldDelta && (
                      <div className="ac-delta-sub">
                        {zh ? "预留 " : "Held "}{formatBeans(item.heldDelta, true)}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <Problem lang={lang} error={moreError} />

        {cursor && (
          <div className="ac-more-row">
            <button
              className="btn btn-sm btn-ghost"
              name="next"
              type="button"
              disabled={loadingMore}
              onClick={() =>
                void runMore(async () => {
                  const more = await api.wallet(undefined, cursor);
                  setWallet({ ...more, entries: [...wallet.entries, ...more.entries] });
                })
              }
            >
              {loadingMore ? (zh ? "正在加载…" : "Loading…") : (zh ? "加载更早的明细" : "Load older activity")}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

type Panel =
  | { page: "account"; overview: OverviewData; loading: boolean }
  | { page: "devices"; items: Device[] }
  | { page: "wallet"; wallet: Wallet }
  | { page: Section; error: unknown };

const sectionLabels: Record<Section, Record<Lang, string>> = {
  account: { zh: "账号总览", en: "Overview" },
  wallet: { zh: "我的书豆", en: "Wallet" },
  devices: { zh: "设备管理", en: "Devices" },
};

const sections: ReadonlyArray<{ key: Section; icon: (size: number) => ReactNode }> = [
  { key: "account", icon: (s) => <OverviewIcon size={s} /> },
  { key: "wallet", icon: (s) => <WalletIcon size={s} /> },
  { key: "devices", icon: (s) => <LaptopIcon size={s} /> },
];

export function Account({ lang, session, page, navigate }: {
  lang: Lang;
  session: Session;
  page: Section;
  navigate: (next: Section) => void;
}) {
  const zh = lang === "zh";
  const [panel, setPanel] = useState<Panel | null>(null);
  const [revision, setRevision] = useState(0);
  const { busy: signingOut, run: runSignOut } = useAction();
  const refresh = () => setRevision((n) => n + 1);

  // Keep the previous panel mounted while the new section loads. A newer
  // click or a history change must always win over a late response.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    if (page === "account") {
      setPanel((prev) =>
        prev?.page === "account" && "overview" in prev
          ? { page: "account", overview: prev.overview, loading: true }
          : { page: "account", overview: { wallet: null, devices: null }, loading: true },
      );
      Promise.allSettled([api.wallet(signal), api.devices(signal)]).then(([walletRes, devicesRes]) => {
        if (signal.aborted) return;
        setPanel({
          page: "account",
          overview: {
            wallet: walletRes.status === "fulfilled" ? walletRes.value : null,
            devices: devicesRes.status === "fulfilled" ? devicesRes.value.items : null,
          },
          loading: false,
        });
      });
      return () => controller.abort();
    }

    async function load(): Promise<Panel> {
      if (page === "devices") return { page, items: (await api.devices(signal)).items };
      return { page: "wallet", wallet: await api.wallet(signal) };
    }
    load().then(
      (data) => {
        if (!signal.aborted) setPanel(data);
      },
      (error) => {
        if (signal.aborted) return;
        setPanel({ page, error });
      },
    );
    return () => controller.abort();
  }, [page, revision]);

  const shown: Panel | null = panel;
  const pending = !shown || shown.page !== page;
  const handle = displayHandle(session.user.email);
  const initial = avatarInitial(session.user.email);

  return (
    <div className="ac-layout">
      <aside className="ac-sidebar">
        <div className="ac-side-profile">
          <span className="ac-avatar-sm" aria-hidden="true">
            {initial}
            <i className="ac-online-dot" />
          </span>
          <div className="ac-side-id">
            <strong>{handle}</strong>
            <span><bdi>{session.user.email}</bdi></span>
          </div>
        </div>

        <nav className="ac-side-nav" aria-label={zh ? "账户导航" : "Account navigation"}>
          {sections.map(({ key, icon }) => (
            <a
              key={key}
              href={accountHref(key, lang)}
              aria-current={key === page ? "page" : undefined}
              onClick={(event) => {
                if (
                  event.defaultPrevented ||
                  event.button !== 0 ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                ) {
                  return;
                }
                event.preventDefault();
                navigate(key);
              }}
            >
              <span className="ac-side-icon" aria-hidden="true">{icon(16)}</span>
              <span>{sectionLabels[key][lang]}</span>
              {pending && page === key && <span className="ac-progress" aria-hidden="true" />}
            </a>
          ))}
        </nav>

        <div className="ac-side-foot">
          <button
            type="button"
            className="ac-side-logout"
            disabled={signingOut}
            onClick={() => void runSignOut(() => signOut(session, accountHref("login", lang)))}
          >
            <LogOutIcon size={15} />
            <span>{signingOut ? (zh ? "正在退出…" : "Signing out…") : (zh ? "退出网页登录" : "Sign out")}</span>
          </button>
        </div>
      </aside>

      <section className="ac-workspace" aria-busy={pending} aria-live="polite">
        <div className={pending && shown ? "ac-stage is-pending" : "ac-stage"}>
          {!shown ? (
            <div className="ac-card"><Loading lang={lang} /></div>
          ) : "error" in shown ? (
            <div className="ac-card"><Problem lang={lang} error={shown.error} retry={refresh} /></div>
          ) : shown.page === "account" ? (
            <Overview
              lang={lang}
              session={session}
              overview={shown.overview}
              loading={shown.loading}
              navigate={navigate}
            />
          ) : shown.page === "devices" ? (
            <Devices lang={lang} session={session} items={shown.items} refresh={refresh} />
          ) : (
            <Ledger lang={lang} session={session} initial={shown.wallet} />
          )}
        </div>
      </section>
    </div>
  );
}
