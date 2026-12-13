import { useEffect, useRef, useState } from "react";
import type { Lang } from "../i18n";
import { api, type Session, type Wallet } from "./api";
import { avatarInitial, broadcastSessionChange, displayHandle, formatBeans, getSessionChannel } from "./format";
import {
  ChevronDownIcon,
  DownloadSmallIcon,
  HomeIcon,
  LaptopIcon,
  LogOutIcon,
  OverviewIcon,
  UserIcon,
  WalletIcon,
} from "./icons";
import { accountHref, type Section } from "./routes";

interface NavAccountProps {
  lang: Lang;
  /** When mounted inside AccountSite, pass the already-loaded session (or null) to skip duplicate fetching. */
  knownSession?: Session | null;
  /** Optional in-page section navigator when already inside /account/*. */
  onSelectSection?: (section: Section) => void;
  /** Optional active section highlight when inside /account/*. */
  activeSection?: Section;
}

export function NavAccount({ lang, knownSession, onSelectSection, activeSection }: NavAccountProps) {
  const zh = lang === "zh";
  const [probed, setProbed] = useState<Session | null>(null);
  const [open, setOpen] = useState(false);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const session = knownSession !== undefined ? knownSession : probed;

  // On public pages, silently probe the same-origin HttpOnly cookie after hydration so
  // signed-in readers immediately see their active account everywhere on the site.
  useEffect(() => {
    if (knownSession !== undefined) return;
    let active = true;
    let controller: AbortController | null = null;

    const probe = () => {
      controller?.abort();
      controller = new AbortController();
      api
        .session(controller.signal)
        .then((next) => {
          if (!active) return;
          setProbed(next);
          if (!next) {
            setOpen(false);
            setWallet(null);
          }
        })
        .catch(() => {
          // Offline or local static preview without gateway: stay gracefully signed-out.
        });
    };

    probe();
    const channel = getSessionChannel();
    const onSync = () => probe();
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) probe();
    };
    channel?.addEventListener("message", onSync);
    window.addEventListener("pageshow", onShow);
    return () => {
      active = false;
      controller?.abort();
      channel?.removeEventListener("message", onSync);
      window.removeEventListener("pageshow", onShow);
    };
  }, [knownSession]);

  // Close popover on outside pointer click or Escape.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // Refresh cached popover balance whenever a web redemption completes.
  useEffect(() => {
    const reset = () => setWallet(null);
    window.addEventListener("diandian:web-wallet", reset);
    return () => window.removeEventListener("diandian:web-wallet", reset);
  }, []);

  // Lazily fetch the reader's live bean balance when they open the popover.
  useEffect(() => {
    if (!open || !session || wallet) return;
    const controller = new AbortController();
    api
      .wallet(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setWallet(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [open, session, wallet]);

  if (!session) {
    return (
      <a
        className="nav-login"
        href={accountHref("login", lang)}
        rel="nofollow"
        aria-label={zh ? "登录或进入个人中心" : "Sign in or open my account"}
      >
        <UserIcon size={15} />
        <span>{zh ? "登录" : "Sign in"}</span>
      </a>
    );
  }

  const handle = displayHandle(session.user.email);
  const initial = avatarInitial(session.user.email);
  const guidesHref = zh ? "/guides/" : "/en/guides/";
  const downloadHref = zh ? "/download/" : "/en/download/";

  const goSection = (event: React.MouseEvent<HTMLAnchorElement>, section: Section) => {
    if (!onSelectSection) return;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    setOpen(false);
    onSelectSection(section);
  };

  async function handleSignOut() {
    if (signingOut || !session) return;
    setSigningOut(true);
    try {
      await api.logout(session.csrf);
      broadcastSessionChange();
      setOpen(false);
      setWallet(null);
      if (knownSession !== undefined) {
        location.replace(accountHref("login", lang));
      } else {
        setProbed(null);
      }
    } catch {
      location.assign(accountHref("account", lang));
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="nav-account" ref={wrapRef}>
      <button
        type="button"
        className="nav-user-pill"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={zh ? `已登录 ${session.user.email}，打开账号菜单` : `Signed in as ${session.user.email}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="nav-user-avatar" aria-hidden="true">
          {initial}
          <i className="nav-online-dot" />
        </span>
        <span className="nav-user-name">{handle}</span>
        <ChevronDownIcon size={13} />
      </button>

      {open && (
        <div className="nav-popover" role="menu" aria-label={zh ? "点点账号菜单" : "Account menu"}>
          <div className="nav-pop-head">
            <div className="nav-pop-avatar" aria-hidden="true">
              {initial}
              <i className="nav-online-dot" />
            </div>
            <div className="nav-pop-id">
              <div className="nav-pop-name-row">
                <strong>{handle}</strong>
                <span className={session.user.aiInvited ? "nav-pop-badge is-live" : "nav-pop-badge"}>
                  {session.user.aiInvited
                    ? zh ? "AI 内测" : "AI Beta"
                    : zh ? "已登录" : "Signed in"}
                </span>
              </div>
              <span className="nav-pop-email"><bdi>{session.user.email}</bdi></span>
            </div>
          </div>

          <a
            className="nav-pop-beans"
            href={accountHref("wallet", lang)}
            role="menuitem"
            onClick={(e) => goSection(e, "wallet")}
          >
            <div>
              <span className="nav-pop-beans-label">{zh ? "可用书豆" : "Available beans"}</span>
              <strong className="nav-pop-beans-val">
                {wallet ? formatBeans(wallet.availableMilliBeans) : "···"}
              </strong>
            </div>
            <span className="nav-pop-beans-cta">{zh ? "账单明细 →" : "Activity →"}</span>
          </a>

          <div className="nav-pop-links">
            <a
              href={accountHref("account", lang)}
              role="menuitem"
              aria-current={activeSection === "account" ? "page" : undefined}
              onClick={(e) => goSection(e, "account")}
            >
              <OverviewIcon size={15} />
              <span>{zh ? "账号总览" : "Account overview"}</span>
            </a>
            <a
              href={accountHref("wallet", lang)}
              role="menuitem"
              aria-current={activeSection === "wallet" ? "page" : undefined}
              onClick={(e) => goSection(e, "wallet")}
            >
              <WalletIcon size={15} />
              <span>{zh ? "我的书豆" : "Wallet"}</span>
            </a>
            <a
              href={accountHref("devices", lang)}
              role="menuitem"
              aria-current={activeSection === "devices" ? "page" : undefined}
              onClick={(e) => goSection(e, "devices")}
            >
              <LaptopIcon size={15} />
              <span>{zh ? "设备管理" : "Devices"}</span>
            </a>
          </div>

          <div className="nav-pop-links nav-pop-secondary">
            <a href={downloadHref} role="menuitem">
              <DownloadSmallIcon size={15} />
              <span>{zh ? "下载桌面端" : "Desktop app"}</span>
            </a>
            <a href={guidesHref} role="menuitem">
              <HomeIcon size={15} />
              <span>{zh ? "使用指南" : "Guides"}</span>
            </a>
          </div>

          <div className="nav-pop-foot">
            <button
              type="button"
              role="menuitem"
              className="nav-pop-logout"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
            >
              <LogOutIcon size={15} />
              <span>{signingOut ? (zh ? "正在退出…" : "Signing out…") : (zh ? "退出网页登录" : "Sign out")}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
