import React, { useCallback, useEffect, useRef, useState } from "react";
import type {
  RoomCatalog,
  RoomData,
  RoomInstallation,
  RoomLight,
  RoomListing,
} from "../../types/desktop/roomMarket";
import {
  loadSavedStudyRoomThemeId,
  saveStudyRoomThemeId,
  subscribeStudyRoomTheme,
  STUDY_ROOM_THEMES,
  type StudyRoomThemeConfig,
} from "../desktop/studyThemes";
import { IconClose, IconRefresh } from "../Icons";
import { lightKeys, lightLabels, roomImage } from "./renderRoom";
import { Creator, LocalPreview } from "./RoomCreator";

const tabs = ["去发现", "我的书房", "创作台"] as const;
const api = window.diandian.roomMarket;
function errorText(e: unknown) {
  return (e instanceof Error ? e.message : "请稍后重试")
    .replace(/^Error invoking remote method '[^']+': (Error: )?/, "")
    .replace(/fetch failed|Failed to fetch/i, "无法连接书房商店，请检查网络")
    .replace(/.*aborted.*/i, "已取消下载");
}

/** Preview images are requested only when a card is visible; IPC never accepts a URL. */
function Cover({ room, light }: { room: RoomListing; light: RoomLight }) {
  const ref = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    let url: string | undefined;
    setFailed(false);
    setSrc("");
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      watch.disconnect();
      void api
        .preview(room.id, light)
        .then((data) => {
          if (alive) {
            url = roomImage(data);
            setSrc(url);
          }
        })
        .catch(() => {
          if (alive) setFailed(true);
        });
    });
    watch.observe(ref.current!);
    return () => {
      alive = false;
      watch.disconnect();
      if (url) URL.revokeObjectURL(url);
    };
  }, [room, light]);
  return (
    <div className={"rm-cover rm-" + light} ref={ref}>
      {src ? <img src={src} alt={room.name} /> : <span>{failed ? "预览暂不可用" : "正在加载预览…"}</span>}
    </div>
  );
}

export default function RoomMarket({ close, enter }: { close: () => void; enter: () => void }) {
  const [tab, setTab] = useState<(typeof tabs)[number]>("去发现");
  const [catalog, setCatalog] = useState<RoomCatalog>();
  const [library, setLibrary] = useState<RoomInstallation[]>([]);
  const [pending, setPending] = useState(false);
  const [query, setQuery] = useState("");
  const [detail, setDetail] = useState<RoomListing>();
  const [trial, setTrial] = useState<RoomData>();
  const [light, setLight] = useState<RoomLight>("day");
  const [warning, setWarning] = useState("");
  const [action, setAction] = useState("");
  const [download, setDownload] = useState("");
  const [toDelete, setToDelete] = useState("");
  const [active, setActive] = useState(loadSavedStudyRoomThemeId);
  const panel = useRef<HTMLDivElement>(null);
  const prior = useRef(document.activeElement);
  const task = useRef(false);

  const refresh = useCallback(async () => {
    setWarning("");
    setPending(true);
    try {
      const response = await api.catalog();
      setCatalog(response);
      setLibrary(await api.downloads());
      if (response.stale) setWarning("正在显示最近验证的目录。联网刷新后可下载新版。");
    } catch (e) {
      setWarning(errorText(e));
    } finally {
      setPending(false);
    }
  }, []);
  useEffect(() => {
    const last = prior.current;
    panel.current?.focus();
    void api
      .downloads()
      .then(setLibrary)
      .catch((e) => setAction(errorText(e)));
    void refresh();
    return () => {
      if (last instanceof HTMLElement) last.focus();
    };
  }, [refresh]);
  useEffect(() => subscribeStudyRoomTheme(setActive), []);
  useEffect(
    () =>
      api.onDisabled((disabled) => {
        const hit = (id: string, version: string, sha256: string | undefined) =>
          disabled.some((item) => item.id === id && item.version === version && item.sha256 === sha256);
        if (
          (trial && hit(trial.manifest.id, trial.manifest.version, trial.sha256)) ||
          (detail && hit(detail.id, detail.version, detail.sha256))
        ) {
          setTrial(undefined);
          setDetail(undefined);
          setAction("此书房版本已紧急停用，请选择其他版本。");
        }
        setCatalog((c) => c && { ...c, disabled });
        void api
          .downloads()
          .then(setLibrary)
          .catch((e) => setAction(errorText(e)));
      }),
    [detail, trial],
  );
  function back() {
    if (trial) {
      setTrial(undefined);
      return;
    }
    if (detail) {
      setDetail(undefined);
      return;
    }
    close();
  }
  async function run(fn: () => Promise<void>) {
    if (task.current) return;
    setAction("");
    task.current = true;
    try {
      await fn();
    } catch (e) {
      setAction(errorText(e));
    } finally {
      task.current = false;
      setDownload("");
    }
  }
  function inspect(room: RoomListing) {
    setLight("day");
    setAction("");
    setDetail(room);
  }
  function tryRoom(id: string) {
    return run(async () => {
      const data = await api.load(id);
      setTrial(data);
      if (data.notice) setAction(data.notice);
      setLibrary(await api.downloads());
    });
  }
  function install(room: RoomListing) {
    return run(async () => {
      setDownload(room.id);
      setLibrary(await api.install(room.id, room.version));
      setTrial(await api.load(room.id));
    });
  }
  function edit(id: string, mode: "remove" | "rollback") {
    return run(async () => {
      setLibrary(await api[mode](id));
      if (active === "market:" + id && mode === "rollback") saveStudyRoomThemeId(active);
      setToDelete("");
      setAction(mode === "remove" ? "已移除本机副本" : "已回退到上一个版本");
    });
  }
  const search = query.trim().toLowerCase();
  const match = (r: { name: string; id: string }) => [r.name, r.id].some((s) => s.toLowerCase().includes(search));
  const builtIn = STUDY_ROOM_THEMES.filter(match);
  const available =
    catalog?.rooms.filter(
      (room) =>
        !catalog.disabled?.some(
          (record) => record.id === room.id && record.version === room.version && record.sha256 === room.sha256,
        ),
    ) ?? [];
  const results = available.filter(match);
  const selected = library.find((i) => i.id === detail?.id);
  const unsupported = detail?.requires.some((key) => !["illustrated-v1", "pixel-v1", "weather-v1"].includes(key));
  function builtCard(room: StudyRoomThemeConfig) {
    return (
      <button
        className="rm-card"
        key={room.id}
        onClick={() => {
          saveStudyRoomThemeId(room.id);
          setActive(room.id);
          enter();
        }}
      >
        <div className="rm-cover">
          <img src={room.previewImage ?? room.assets.day} alt="" />
        </div>
        <span className="rm-meta">
          <strong>{room.name}</strong>
          <small>内置 · {active === room.id ? "当前使用" : "进入书房"}</small>
        </span>
      </button>
    );
  }
  return (
    <div
      className="rm-scrim"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !document.querySelector(".rm-scrim ~ [role=dialog]")) {
          e.stopPropagation();
          back();
        }
        if (e.key === "Tab") {
          const nodes = panel.current?.querySelectorAll<HTMLElement>(
            "button:enabled,input:enabled,select:enabled,textarea:enabled,[tabindex='0']",
          );
          if (!nodes?.length) return;
          if (e.shiftKey && document.activeElement === nodes[0]) {
            e.preventDefault();
            nodes[nodes.length - 1]?.focus();
          }
          if (!e.shiftKey && document.activeElement === nodes[nodes.length - 1]) {
            e.preventDefault();
            nodes[0]?.focus();
          }
        }
      }}
    >
      <div className="rm-panel" role="dialog" aria-label="书房商店" aria-modal="true" tabIndex={-1} ref={panel}>
        <div className="rm-header">
          <strong>书房商店</strong>
          {trial || detail ? (
            <button onClick={back}>← 返回</button>
          ) : (
            <nav>
              {tabs.map((t) => (
                <button
                  key={t}
                  aria-pressed={tab === t}
                  onClick={() => {
                    setTab(t);
                    setAction("");
                    setToDelete("");
                  }}
                >
                  {t}
                </button>
              ))}
            </nav>
          )}
          <button className="rm-close" aria-label="关闭商店" onClick={close}>
            <IconClose size={15} />
          </button>
        </div>
        {download && (
          <div className="rm-row rm-alert">
            正在下载并验证 · {download}
            <button onClick={() => void api.cancel(download)}>取消下载</button>
          </div>
        )}
        {action && (
          <div role="status" className="rm-alert">
            {action}
          </div>
        )}
        <div className="rm-body">
          {trial ? (
            <>
              <h2>试住 · {trial.manifest.name}</h2>
              <LocalPreview data={trial} />
              <div className="rm-row">
                <button onClick={() => setTrial(undefined)}>保持原书房</button>
                <button
                  className="rm-primary"
                  onClick={() => {
                    saveStudyRoomThemeId(`market:${trial.manifest.id}`);
                    enter();
                  }}
                >
                  启用这间书房
                </button>
              </div>
            </>
          ) : detail ? (
            <>
              <div className="rm-row">
                <h2>{detail.name}</h2>
                <small>
                  {detail.author} · {detail.id} · v{detail.version}
                </small>
              </div>
              <div className="rm-wide">
                <Cover room={detail} light={light} />
              </div>
              <div className="rm-row">
                {lightKeys.map((k) => (
                  <button key={k} aria-pressed={light === k} onClick={() => setLight(k)}>
                    {lightLabels[k]}
                  </button>
                ))}
                <small>
                  {detail.license} · {(detail.bytes / 1048576).toFixed(2)} MiB
                </small>
                {selected && <button onClick={() => void tryRoom(detail.id)}>试住本机版</button>}
                <button
                  className="rm-primary"
                  disabled={!!download || unsupported}
                  onClick={() => void install(detail)}
                >
                  {unsupported
                    ? "请更新客户端"
                    : selected?.version === detail.version
                      ? "重新下载"
                      : selected
                        ? "下载新版本"
                        : "免费下载"}
                </button>
              </div>
              <p>{detail.description}</p>
            </>
          ) : tab === "去发现" ? (
            <>
              <div className="rm-row">
                <h2>发现一间新书房</h2>
                <input
                  aria-label="查找书房"
                  type="search"
                  placeholder="搜索名称或粘贴作品 ID"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button title="刷新目录" disabled={pending} onClick={() => void refresh()}>
                  <IconRefresh size={14} />
                  {pending ? "更新中" : "刷新"}
                </button>
              </div>
              {warning && <div className="rm-alert">{warning}</div>}
              <div className="rm-grid">
                {results.map((r) => (
                  <button className="rm-card" key={r.id} onClick={() => inspect(r)}>
                    <Cover room={r} light="day" />
                    <span className="rm-meta">
                      <strong>{r.name}</strong>
                      <small>
                        {r.author} · {library.find((i) => i.id === r.id) ? "已下载" : "免费"}
                      </small>
                    </span>
                  </button>
                ))}
                {builtIn.map(builtCard)}
              </div>
              {!results.length && !builtIn.length && !pending && (
                <p className="rm-empty">
                  找不到公开书房。请检查作品 ID，或<button onClick={() => setQuery("")}>查看全部</button>
                </p>
              )}
            </>
          ) : tab === "我的书房" ? (
            <>
              <h2>我的书房</h2>
              {!library.length && <p>目前只有内置书房。前往「去发现」下载社区作品，断网时也能使用。</p>}
              {library.map((room) => {
                const current = active === "market:" + room.id;
                const update = available.find((i) => i.id === room.id && i.version !== room.version);
                return (
                  <div key={room.id} className="rm-record rm-row">
                    <div>
                      <strong>
                        {room.name} {room.disabled ? "· 已紧急停用" : current ? "· 当前使用" : ""}
                      </strong>
                      <small>
                        {room.author} · {room.id} · v{room.version}
                      </small>
                    </div>
                    <button className="rm-primary" disabled={room.disabled} onClick={() => void tryRoom(room.id)}>
                      试住与启用
                    </button>
                    {update && <button onClick={() => inspect(update)}>查看 v{update.version}</button>}
                    {room.previousVersion && (
                      <button onClick={() => void edit(room.id, "rollback")}>回退 v{room.previousVersion}</button>
                    )}
                    {!current &&
                      (toDelete === room.id ? (
                        <>
                          <button onClick={() => void edit(room.id, "remove")}>确认移除</button>
                          <button onClick={() => setToDelete("")}>取消</button>
                        </>
                      ) : (
                        <button onClick={() => setToDelete(room.id)}>移除</button>
                      ))}
                  </div>
                );
              })}
              <div className="rm-grid">{STUDY_ROOM_THEMES.map(builtCard)}</div>
            </>
          ) : (
            <Creator />
          )}
        </div>
      </div>
    </div>
  );
}
