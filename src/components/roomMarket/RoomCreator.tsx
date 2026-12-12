import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { RoomData, RoomLight, RoomManifest, RoomPoint, RoomSubmission } from "../../types/desktop/roomMarket";
import {
  areas,
  changeArea,
  deleteDraft,
  editorFields,
  exportDraft,
  getDraft,
  listDrafts,
  newDraft,
  saveDraft,
  type Draft,
  type EditorField,
} from "./draft";
import { lightKeys, lightLabels, rectStyle, roomImage, spotKeys, spotNames } from "./renderRoom";

const api = window.diandian.roomMarket;
const status: Record<string, string> = {
  pending_review: "待审核",
  returned: "需修改",
  withdrawn: "已撤回",
  published: "已发布",
  approved: "发布中",
  publish_failed: "发布重试中",
  unlisted: "已下架",
  disabled: "已紧急停用",
};
function errorMessage(e: unknown) {
  return (e instanceof Error ? e.message : "操作未完成").replace(
    /^Error invoking remote method '[^']+': (Error: )?/,
    "",
  );
}
function useUrl(data: Blob | Uint8Array | undefined) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!data) {
      setUrl(undefined);
      return;
    }
    const link = data instanceof Blob ? URL.createObjectURL(data) : roomImage(data);
    setUrl(link);
    return () => URL.revokeObjectURL(link);
  }, [data]);
  return url;
}
function LightSwitch({ light, change }: { light: RoomLight; change: (k: RoomLight) => void }) {
  return (
    <div className="rm-row">
      {lightKeys.map((k) => (
        <button key={k} aria-pressed={light === k} onClick={() => change(k)}>
          {lightLabels[k]}
        </button>
      ))}
    </div>
  );
}

export function LocalPreview({ data }: { data: RoomData }) {
  const [light, setLight] = useState<RoomLight>("day");
  const [tip, setTip] = useState("点击六处交互框预演动作，不会更改当前书房。");
  const m = data.manifest;
  const url = useUrl(data.layers[light]);
  return (
    <div>
      <div className={"rm-stage rm-" + light} style={{ aspectRatio: m.stage.width + "/" + m.stage.height }}>
        {url && (
          <img
            alt={m.name}
            src={url}
            style={{ imageRendering: m.stage.scaling === "pixelated" ? "pixelated" : "auto" }}
          />
        )}
        {spotKeys.map((k) => (
          <button
            key={k}
            className="rm-hotspot"
            style={rectStyle(m, m.hotspots[k])}
            aria-label={spotNames[k]}
            onClick={() => {
              if (k === "lamp") setLight((l) => (l === "nightOn" ? "nightOff" : "nightOn"));
              setTip(editorFields[k] + " · " + spotNames[k]);
            }}
          >
            <span>{editorFields[k]}</span>
          </button>
        ))}
      </div>
      <LightSwitch light={light} change={setLight} />
      <p role="status">{tip}</p>
    </div>
  );
}

const fields = Object.keys(editorFields) as EditorField[];
type Tool = EditorField | "erase" | "restore";
function Editor({
  initial,
  owner,
  onBack,
  onSubmitted,
}: {
  initial: Draft;
  owner: string;
  onBack: () => void;
  onSubmitted: (rows: RoomSubmission[]) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [light, setLight] = useState<RoomLight>("day");
  const [tool, setTool] = useState<Tool>("window");
  const [preview, setPreview] = useState<RoomData>();
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const undo = useRef<Draft[]>([]);
  const drag = useRef<{ from: RoomPoint; before: Draft } | undefined>(undefined);
  const url = useUrl(draft.images[light] ?? draft.images.day);
  const m = draft.manifest;
  const shapes = areas(m);
  const brush = tool === "erase" || tool === "restore";
  function change(next: Draft, remember = false) {
    if (remember) undo.current = [...undo.current.slice(-29), draft];
    setDraft({ ...next, requestId: crypto.randomUUID() });
    setConfirmed(false);
    setMessage("");
  }
  function update(fields: Partial<RoomManifest>) {
    change({ ...draft, manifest: { ...m, ...fields } });
  }
  function location(e: PointerEvent<HTMLElement>): RoomPoint {
    const b = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(0, Math.min(m.stage.width - 1, Math.floor(((e.clientX - b.left) / b.width) * m.stage.width))),
      Math.max(0, Math.min(m.stage.height - 1, Math.floor(((e.clientY - b.top) / b.height) * m.stage.height))),
    ];
  }
  function mark(e: PointerEvent<HTMLElement>, start = false) {
    if (!drag.current) return;
    const point = location(e);
    if (tool === "erase" || tool === "restore") {
      const last = draft.brush.at(-1);
      const stroke = { erase: tool === "erase", points: start || !last ? [point] : [...last.points, point] };
      change({ ...draft, brush: [...(start ? draft.brush : draft.brush.slice(0, -1)), stroke] });
    } else {
      change({ ...draft, manifest: changeArea(m, tool, drag.current.from, point) });
    }
  }
  async function importFile(file: File | undefined) {
    if (!file) return;
    try {
      if (!["image/png", "image/webp", "image/jpeg"].includes(file.type) || file.size > 16 * 1024 * 1024)
        throw new Error("请选择 16 MiB 内的 PNG、WebP 或 JPEG");
      const bitmap = await createImageBitmap(file);
      const allowed = bitmap.width * bitmap.height <= 24000000;
      bitmap.close();
      if (!allowed) throw new Error("原图超过 2400 万像素");
      change({ ...draft, images: { ...draft.images, [light]: file } }, true);
    } catch (e) {
      setMessage(errorMessage(e));
    }
  }
  useEffect(() => setConfirmed(false), [owner]);
  const latestDraft = useRef(draft);
  latestDraft.current = draft;
  useEffect(
    () => () => {
      void saveDraft(latestDraft.current).catch(() => undefined);
    },
    [],
  );
  useEffect(() => {
    const timer = setTimeout(
      () => void saveDraft(draft).catch((e) => setMessage("自动保存失败 · " + errorMessage(e))),
      350,
    );
    return () => clearTimeout(timer);
  }, [draft]);
  async function perform(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  function review() {
    return perform(async () => {
      await saveDraft(draft);
      setPreview(await exportDraft(draft));
    });
  }
  function submit() {
    return perform(async () => {
      if (!owner || !preview || !confirmed) throw new Error("请先登录并确认授权");
      if (draft.owner && draft.owner !== owner) throw new Error("请切回投稿时的点点账号");
      const snapshot = { ...draft, owner };
      setDraft(snapshot);
      await saveDraft(snapshot);
      const rows = await api.submit({
        ...preview,
        accountId: owner,
        previousSubmissionId: draft.previous,
        requestId: draft.requestId,
        confirmed,
      });
      const latest = rows.find((r) => r.roomId === m.id && r.version === m.version);
      if (latest) await saveDraft(snapshot, "submission/" + latest.id);
      onSubmitted(rows);
    });
  }
  return (
    <div className="rm-editor">
      <div className="rm-row">
        <button
          disabled={busy}
          onClick={() =>
            preview
              ? setPreview(undefined)
              : void perform(async () => {
                  await saveDraft(draft);
                  onBack();
                })
          }
        >
          {preview ? "← 继续修改" : "← 保存并返回"}
        </button>
        <h2>{preview ? "投稿前试住" : "制作书房"}</h2>
        {!preview && (
          <>
            <small>本机自动保存</small>
            <button
              disabled={!undo.current.length}
              onClick={() => {
                const before = undo.current.pop();
                if (before) change(before);
              }}
            >
              撤销标记
            </button>
            <button className="rm-primary" disabled={busy || !draft.images.day} onClick={() => void review()}>
              {busy ? "处理中…" : "试住与投稿"}
            </button>
          </>
        )}
      </div>
      {message && (
        <div role="alert" className="rm-alert">
          {message}
        </div>
      )}
      {preview ? (
        <>
          <LocalPreview data={preview} />
          <div className="rm-record">
            <strong>
              {m.name || "未命名书房"} · {m.author || "待署名"} · {m.id} · v{m.version}
            </strong>
            <p>上传四张合成图、布局、署名和素材来源，按 {m.license} 分发。原图与编辑记录留在本机。</p>
            <p>首次投稿会将作者标识「{m.id.split(".")[0]}」绑定到当前点点账号，之后的作品沿用该前缀。</p>
            <label>
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />{" "}
              我确认有权分发这些素材并同意以上授权
            </label>
            <div className="rm-row">
              {owner ? (
                <button
                  disabled={busy || !confirmed || !!(draft.owner && draft.owner !== owner)}
                  className="rm-primary"
                  onClick={() => void submit()}
                >
                  {busy ? "正在提交…" : "确认提交审核"}
                </button>
              ) : (
                <button onClick={() => window.dispatchEvent(new CustomEvent("diandian:login", { detail: "resume" }))}>登录后投稿</button>
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="rm-layout">
            <div>
              <div
                className="rm-stage rm-day rm-edit-stage"
                style={{ aspectRatio: "16/9" }}
                onPointerDown={(e) => {
                  if (!url || e.button !== 0) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = { before: draft, from: location(e) };
                  mark(e, true);
                }}
                onPointerMove={(e) => {
                  if (drag.current) mark(e);
                }}
                onLostPointerCapture={() => {
                  if (drag.current) undo.current = [...undo.current.slice(-29), drag.current.before];
                  drag.current = undefined;
                }}
              >
                {url ? (
                  <>
                    <img src={url} alt="编辑中的原图" />
                    <svg viewBox="0 0 1280 720" className="rm-mask" aria-hidden="true">
                      <rect
                        x={m.sky.rect[0]}
                        y={m.sky.rect[1]}
                        width={m.sky.rect[2]}
                        height={m.sky.rect[3]}
                        fill="#83bcf488"
                      />
                      {draft.brush.map((b, i) => (
                        <polyline
                          key={i}
                          points={b.points.map((p) => p.join(",")).join(" ")}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          fill="none"
                          strokeWidth="16"
                          stroke={b.erase ? "#8cc5ffad" : "#ffc66cb3"}
                        />
                      ))}
                    </svg>
                    {fields.map((k) => (
                      <div
                        key={k}
                        className={
                          "rm-mark" + (k === tool ? " chosen" : "") + (shapes[k].length === 2 ? " point" : "")
                        }
                        style={rectStyle(m, shapes[k])}
                      >
                        {(k !== "screen" || tool === k) && (k !== "laptop" || tool !== "screen") && (
                          <span>{editorFields[k]}</span>
                        )}
                      </div>
                    ))}
                  </>
                ) : (
                  <strong>先导入一张 16:9 白昼底图</strong>
                )}
              </div>
              <LightSwitch light={light} change={setLight} />
              <div className="rm-row">
                <label className="rm-file">
                  导入{lightLabels[light]}图
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      void importFile(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                {light !== "day" && draft.images[light] && (
                  <button
                    onClick={() => change({ ...draft, images: { ...draft.images, [light]: undefined } }, true)}
                  >
                    恢复自动生成
                  </button>
                )}
                <small>居中裁剪 1280 × 720</small>
              </div>
              <p>
                缺少的光照图会在试住时自动生成。选择标记后在原图拖框或点击定位，蓝色区域透出窗景。小狗起点和桌边应在活动范围内。
              </p>
            </div>
            <div className="rm-tools">
              <strong>六处交互</strong>
              {fields.map((k, i) => (
                <div key={k} style={{ display: "contents" }}>
                  {i === 6 && <strong>桌宠和特效</strong>}
                  <button aria-pressed={tool === k} onClick={() => setTool(k)}>
                    {editorFields[k]}
                  </button>
                </div>
              ))}
              <strong>窗户修边</strong>
              <button aria-pressed={tool === "erase"} onClick={() => setTool("erase")}>
                擦出窗景
              </button>
              <button aria-pressed={tool === "restore"} onClick={() => setTool("restore")}>
                保留原画
              </button>
              <small>
                {brush ? "在画面上涂抹修边" : shapes[tool].length === 2 ? "单击放置标记" : "从左上拖到右下"}
              </small>
            </div>
          </div>
          <div className="rm-fields">
            <label>
              书房名称
              <input maxLength={60} value={m.name} onChange={(e) => update({ name: e.target.value })} />
            </label>
            <label>
              作者署名
              <input maxLength={60} value={m.author} onChange={(e) => update({ author: e.target.value })} />
            </label>
            <label>
              作品 ID · 作者标识.作品标识
              <input
                disabled={!!draft.previous}
                value={m.id}
                onChange={(e) => update({ id: e.target.value.toLowerCase() })}
              />
            </label>
            <label>
              版本号
              <input
                disabled={!!draft.previous}
                value={m.version}
                onChange={(e) => update({ version: e.target.value })}
              />
            </label>
            <label>
              介绍
              <input
                maxLength={500}
                value={m.description}
                onChange={(e) => update({ description: e.target.value })}
              />
            </label>
            <label>
              素材来源
              <input
                maxLength={500}
                placeholder="例如，自绘原画"
                value={m.source}
                onChange={(e) => update({ source: e.target.value })}
              />
            </label>
            <label>
              分发许可
              <select value={m.license} onChange={(e) => update({ license: e.target.value })}>
                <option value="CC-BY-4.0">署名 CC BY 4.0</option>
                <option value="CC-BY-SA-4.0">署名 · 相同方式共享</option>
                <option value="CC0-1.0">CC0 1.0</option>
              </select>
            </label>
            <label>
              画面风格
              <select
                value={m.stage.scaling}
                onChange={(e) =>
                  update({
                    stage: { ...m.stage, scaling: e.target.value === "smooth" ? "smooth" : "pixelated" },
                    sky: { ...m.sky, preset: e.target.value === "smooth" ? "weather-v1" : "pixel-v1" },
                  })
                }
              >
                <option value="smooth">插画</option>
                <option value="pixelated">像素</option>
              </select>
            </label>
          </div>
        </>
      )}
    </div>
  );
}

type Account = { id: string; email: string };
export function Creator() {
  const [account, setAccount] = useState<Account | null>(null);
  const [rows, setRows] = useState<RoomSubmission[]>([]);
  const [drafts, setDrafts] = useState<Awaited<ReturnType<typeof listDrafts>>>([]);
  const [editing, setEditing] = useState<Draft>();
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState("");
  const request = useRef(0);
  async function refresh() {
    const key = ++request.current;
    setMessage("");
    try {
      const local = await listDrafts();
      if (request.current !== key) return;
      setDrafts(local);
      const user = await window.diandian.account.current();
      if (request.current !== key) return;
      setAccount(user);
      const current = user ? await api.submissions() : [];
      if (request.current === key) setRows(current);
    } catch (e) {
      if (request.current === key) setMessage(errorMessage(e));
    }
  }
  useEffect(() => {
    const listener = () => {
      setRows([]);
      setAccount(null);
      setConfirm("");
      setMessage("");
      void refresh();
    };
    window.addEventListener("diandian:account", listener);
    void refresh();
    return () => {
      ++request.current;
      window.removeEventListener("diandian:account", listener);
    };
  }, []);
  async function resume(id: string, item?: RoomSubmission) {
    try {
      const stored = await getDraft(id);
      if (!stored) throw new Error("这台电脑上找不到对应的原始草稿");
      if (!item) {
        setEditing(stored);
        return;
      }
      const edit = structuredClone(stored);
      edit.localId = crypto.randomUUID();
      edit.requestId = crypto.randomUUID();
      if (["published", "unlisted", "disabled"].includes(item.status)) {
        delete edit.previous;
        const [a, b, c] = item.version.split(".");
        edit.manifest.version = [a, b, Number(c) + 1].join(".");
      } else edit.previous = item.id;
      setEditing(edit);
    } catch (e) {
      setMessage(errorMessage(e));
    }
  }
  async function manage(item: RoomSubmission) {
    const key = request.current;
    if (!account) return;
    try {
      const result =
        item.status === "published"
          ? await api.unlist(account.id, item.roomId)
          : await api.withdraw(account.id, item.id);
      if (key === request.current) setRows(result);
    } catch (e) {
      if (key === request.current) setMessage(errorMessage(e));
    } finally {
      setConfirm("");
    }
  }
  if (editing)
    return (
      <Editor
        initial={editing}
        owner={account?.id ?? ""}
        onBack={() => {
          setEditing(undefined);
          void refresh();
        }}
        onSubmitted={() => {
          setEditing(undefined);
          void refresh();
        }}
      />
    );
  return (
    <>
      <div className="rm-row">
        <h2>本机创作台</h2>
        <button className="rm-primary" onClick={() => setEditing(newDraft(rows[0]?.roomId.split(".")[0]))}>
          ＋ 从图片制作书房
        </button>
      </div>
      <p>先在本机制作，确认投稿时再上传四态成品。切换点点账号不会隐藏本机草稿。</p>
      {drafts.map((d) => (
        <div key={d.id} className="rm-record rm-row">
          <div>
            <strong>{d.name}</strong>
            <small>{d.roomId}</small>
          </div>
          <button onClick={() => void resume(d.id)}>继续编辑</button>
          {confirm === d.id ? (
            <>
              <button
                onClick={() =>
                  void deleteDraft(d.id)
                    .then(refresh)
                    .catch((e) => setMessage(errorMessage(e)))
                }
              >
                确认删除草稿
              </button>
              <button onClick={() => setConfirm("")}>取消</button>
            </>
          ) : (
            <button onClick={() => setConfirm(d.id)}>删除</button>
          )}
        </div>
      ))}
      <div className="rm-row">
        <h2>我的投稿</h2>
        {account ? (
          <>
            <small>{account.email}</small>
            <button onClick={() => void refresh()}>刷新状态</button>
          </>
        ) : (
          <button onClick={() => window.dispatchEvent(new CustomEvent("diandian:login", { detail: "resume" }))}>登录点点账号</button>
        )}
      </div>
      {message && (
        <div role="status" className="rm-alert">
          {message}
        </div>
      )}
      {account && !rows.length && !message && <p>暂时没有投稿。</p>}
      {account &&
        rows.map((row, i) => {
          const latest = !rows.slice(0, i).some((r) => r.roomId === row.roomId);
          const published =
            row.status === "published" &&
            (row.isCurrent ?? !rows.slice(0, i).some((r) => r.roomId === row.roomId && ["published", "unlisted", "disabled"].includes(r.status)));
          return (
            <div className="rm-record rm-row" key={row.id}>
              <div>
                <strong>
                  {row.name} · {status[row.status] ?? row.status}
                </strong>
                <small>
                  {row.roomId} · v{row.version} · 第 {row.revision} 稿 · {row.id}
                </small>
                {row.feedback && <p>{row.feedback}</p>}
              </div>
              {latest && ["returned", "withdrawn", "published", "unlisted", "disabled"].includes(row.status) && (
                <button onClick={() => void resume("submission/" + row.id, row)}>
                  {["published", "unlisted", "disabled"].includes(row.status) ? "制作新版本" : "按原稿修订"}
                </button>
              )}
              {(row.status === "pending_review" || published) &&
                (confirm === row.id ? (
                  <>
                    <button onClick={() => void manage(row)}>确认{published ? "下架" : "撤回"}</button>
                    <button onClick={() => setConfirm("")}>取消</button>
                  </>
                ) : (
                  <button onClick={() => setConfirm(row.id)}>{published ? "下架" : "撤回"}</button>
                ))}
            </div>
          );
        })}
    </>
  );
}
