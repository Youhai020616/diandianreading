import { useEffect, useState } from "react";
import type { Balance, OfficialEntry, OfficialRun } from "../../types/desktop/official";
import "./official.css";

export const beans = (amount: number | string) => (Number(amount) / 1000).toFixed(3);
export function explain(e: unknown) {
  return e instanceof Error
    ? e.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "")
    : "服务暂不可用";
}

export function Receipt({ run }: { run: OfficialRun }) {
  return (
    <div className="dd-receipt">
      <strong>{run.chargedMilliBeans === null ? "结算中" : "实扣 " + beans(run.chargedMilliBeans) + " 书豆"}</strong>
      <small>
        预留 {beans(run.heldMilliBeans)}　释放{" "}
        {run.releasedMilliBeans === null ? "待核对" : beans(run.releasedMilliBeans)}
      </small>
      <small>轮次 {run.runId}</small>
      <small>费率版本 {run.priceVersion}</small>
      {run.calls.map((c, i) => (
        <small key={c.callId}>
          调用 {i + 1} ·{" "}
          {c.inputTokens === null
            ? c.status === "absorbed"
              ? "未计费"
              : "待核对"
            : "输入 " + c.inputTokens + " · 输出 " + c.outputTokens + " Token"}
        </small>
      ))}
    </div>
  );
}

export function WalletPanel() {
  const [user, setUser] = useState("");
  const [money, setMoney] = useState<Balance>();
  const [list, setList] = useState<OfficialEntry[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<OfficialRun>();

  async function request(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }
  async function load(id: string, next?: string | null) {
    const data = await window.diandian.official.wallet(id, next);
    setMoney(data);
    setCursor(data.nextCursor);
    setList((previous) => (next ? [...previous, ...data.entries] : data.entries));
    if (!next) setReceipt(undefined);
  }
  useEffect(() => {
    let active = true;
    void request(async () => {
      const account = await window.diandian.account.current();
      if (!active || !account) return;
      setUser(account.id);
      await load(account.id);
    });
    return () => {
      active = false;
    };
  }, []);
  const groups = new Map<string, OfficialEntry[]>();
  for (const item of list) {
    if (!groups.has(item.sourceId)) groups.set(item.sourceId, []);
    groups.get(item.sourceId)!.push(item);
  }
  return (
    <section className="dd-beans">
      <div className="dd-beans-head">
        <div>
          <small>可用书豆</small>
          <strong>{money ? beans(money.availableMilliBeans) : "…"}</strong>
        </div>
        <div>
          <small>预留中</small>
          <strong>{money ? beans(money.heldMilliBeans) : "…"}</strong>
        </div>
        <button className="btn ghost" disabled={!user || busy} onClick={() => void request(() => load(user))}>
          刷新明细
        </button>
      </div>
      <form
        className="dd-redeem"
        onSubmit={(e) => {
          e.preventDefault();
          void request(async () => {
            await window.diandian.official.redeem(user, code.trim());
            setCode("");
            setNotice("兑换成功，书豆已到账。");
            window.dispatchEvent(new Event("diandian:wallet"));
            await load(user);
          });
        }}
      >
        <input
          aria-label="书豆兑换码"
          placeholder="输入 32 位书豆兑换码"
          value={code}
          autoComplete="off"
          maxLength={40}
          onChange={(e) => setCode(e.target.value)}
        />
        <button className="btn primary" disabled={!user || busy || !code.trim()}>
          兑换
        </button>
      </form>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <details className="dd-bean-entries">
        <summary>书豆明细 · {groups.size} 笔</summary>
        {money && !list.length && <small>还没有收支记录。兑换码到账后会显示在这里。</small>}
        {[...groups].map(([id, items]) => {
          const first = items[0]!;
          const ai = items.some((e) => ["hold", "charge", "release"].includes(e.kind));
          const total = items.reduce((n, e) => n + Number(e.availableDelta) + Number(e.heldDelta), 0);
          const frozen = items.reduce((n, e) => n + Number(e.heldDelta), 0);
          return (
            <div className="dd-bean-line" key={id}>
              <button
                type="button"
                disabled={!ai || busy}
                onClick={() =>
                  void request(async () => {
                    if (receipt?.runId === id) setReceipt(undefined);
                    else setReceipt(await window.diandian.official.run(user, id));
                  })
                }
              >
                <span>
                  {ai
                    ? "问点点 · 查看用量"
                    : first.kind === "grant"
                      ? "内测赠送"
                      : first.kind === "redeem"
                        ? "兑换到账"
                        : "更正"}
                  <small>{new Date(first.createdAt).toLocaleString("zh-CN")}</small>
                </span>
                <b>{frozen > 0 ? "预留 " + beans(frozen) : (total > 0 ? "+" : "") + beans(total)}</b>
              </button>
              {receipt?.runId === id && <Receipt run={receipt} />}
            </div>
          );
        })}
        {cursor && (
          <button className="btn ghost" disabled={busy} onClick={() => void request(() => load(user, cursor))}>
            更早的流水
          </button>
        )}
      </details>
    </section>
  );
}
