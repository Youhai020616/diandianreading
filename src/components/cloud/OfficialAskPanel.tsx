import { useCallback, useEffect, useRef, useState } from "react";
import type { CloudAccount } from "../../types/desktop/account";
import type { OfficialBridge, OfficialRun } from "../../types/desktop/official";
import { IconSparkles, IconRefresh } from "../Icons";
import { beans, explain, Receipt } from "./WalletPanel";

export function OfficialAskPanel() {
  const [user, setUser] = useState<CloudAccount | null>();
  useEffect(() => {
    let sequence = 0;
    const change = () => {
      const next = ++sequence;
      setUser(undefined);
      window.diandian.account
        .current()
        .then((a) => {
          if (sequence === next) setUser(a);
        })
        .catch(() => {
          if (sequence === next) setUser(null);
        });
    };
    change();
    window.addEventListener("diandian:account", change);
    return () => {
      sequence++;
      window.removeEventListener("diandian:account", change);
    };
  }, []);
  return (
    <section className="dd-official">
      <div className="dd-official-title">
        <IconSparkles size={20} /> 问点点 · 官方 AI
      </div>
      {user === undefined ? (
        <p>正在确认账号…</p>
      ) : !user ? (
        <div className="dd-official-prompt">
          <strong>登录后，使用书豆向点点提问</strong>
          <p>官方 AI 采用邀请内测。无需填写密钥，每次发送前可确认用量上限。</p>
          <button type="button" className="dd-send" onClick={() => window.dispatchEvent(new CustomEvent("diandian:login", { detail: "resume" }))}>
            登录点点账号
          </button>
        </div>
      ) : (
        <Ask key={user.id} account={user} />
      )}
    </section>
  );
}

function Ask({ account }: { account: CloudAccount }) {
  const [catalog, setCatalog] = useState<Awaited<ReturnType<OfficialBridge["models"]>>>();
  const [question, setQuestion] = useState("");
  const [amount, setAmount] = useState("4");
  const [answer, setAnswer] = useState("");
  const [asked, setAsked] = useState("");
  const [run, setRun] = useState<OfficialRun>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const turn = useRef<string | null>(null);
  const revision = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++revision.current;
    setLoading(true);
    try {
      const data = await window.diandian.official.models(account.id);
      if (current === revision.current) {
        setCatalog(data);
        setAmount((old) =>
          data.models[0] && Number(old) * 1000 > Number(data.models[0].maxMilliBeans)
            ? beans(data.models[0].maxMilliBeans)
            : old,
        );
      }
    } catch (e) {
      if (current === revision.current) {
        setError(explain(e));
        setCatalog(undefined);
      }
    } finally {
      if (current === revision.current) setLoading(false);
    }
  }, [account.id]);
  useEffect(() => {
    void refresh();
    const detach = window.diandian.official.onDelta(({ clientTurnId, text }) => {
      if (turn.current === clientTurnId) setAnswer((old) => old + text);
    });
    const updated = () => void refresh();
    window.addEventListener("diandian:wallet", updated);
    return () => {
      revision.current++;
      detach();
      window.removeEventListener("diandian:wallet", updated);
      if (turn.current) void window.diandian.official.stop(turn.current);
      turn.current = null;
    };
  }, [refresh]);
  const model = catalog?.models[0];
  const max = Math.round(Number(amount) * 1000);
  const invalid =
    !catalog || !model
      ? ""
      : !catalog.aiInvited
        ? "账号尚未获得内测资格，领取书豆不会自动开通资格。"
        : !model.enabled
          ? "官方 AI 暂停服务"
          : !/^\d+(?:\.\d{1,3})?$/.test(amount) || max <= 0 || max > Number(model.maxMilliBeans)
            ? "请输入 0.001 至 " + beans(model.maxMilliBeans) + " 书豆"
            : max > Number(catalog.availableMilliBeans)
              ? "可用书豆不足，可降低上限或前往账号兑换。"
              : "";
  async function send() {
    if (!model || !question.trim() || invalid || loading || busy || turn.current) return;
    const clientTurnId = crypto.randomUUID();
    turn.current = clientTurnId;
    setAnswer("");
    setAsked(question);
    setError("");
    setRun(undefined);
    setBusy(true);
    try {
      const result = await window.diandian.official.ask({
        accountId: account.id,
        clientTurnId,
        question,
        modelId: model.id,
        priceVersion: model.priceVersion,
        maxMilliBeans: String(max),
      });
      if (turn.current !== clientTurnId) return;
      setRun(result.run);
      if (result.warning) setError(result.warning);
      else setQuestion("");
    } catch (e) {
      if (turn.current === clientTurnId) setError(explain(e));
    } finally {
      if (turn.current === clientTurnId) {
        turn.current = null;
        setBusy(false);
        void refresh();
      }
    }
  }
  return (
    <>
      <div className="dd-official-row">
        <button type="button" onClick={() => window.dispatchEvent(new Event("diandian:login"))}>
          {catalog ? beans(catalog.availableMilliBeans) + " 书豆 · " : ""}账号与兑换
        </button>
        <button
          type="button"
          onClick={() => {
            setError("");
            void refresh();
          }}
          disabled={loading || busy}
        >
          <IconRefresh size={13} />
          刷新
        </button>
      </div>
      {catalog && !model && <p>官方模型尚未配置，请稍后再试。</p>}
      {model && (
        <div className="dd-official-prompt">
          <strong>{model.label}</strong>
          <p>
            每千 Token 输入 {beans(Number(model.inputMilliBeans) / 1000)}、输出{" "}
            {beans(Number(model.outputMilliBeans) / 1000)} 书豆
          </p>
          {model.demo && <p>本地演练，不调用真实模型。样例用量消耗 3.069 书豆。</p>}
        </div>
      )}
      {(asked || answer) && (
        <div className="dd-official-answer">
          <strong>{asked}</strong>
          <div aria-live="polite">{answer || (busy ? "正在生成…" : "")}</div>
          {run && <Receipt run={run} />}
        </div>
      )}
      <div className="dd-official-composer">
        <p>每轮独立。只把下框的文字发给平台及所选模型，书库、画像和旧对话不会自动加入。</p>
        <textarea
          aria-label="询问官方 AI"
          placeholder="输入问题，可粘贴希望解读的段落…"
          value={question}
          disabled={busy}
          maxLength={24000}
          rows={4}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <div className="dd-official-row">
          <label>
            本轮上限{" "}
            <input
              type="number"
              min="0.001"
              max={Number(model?.maxMilliBeans) / 1000 || 4}
              step="0.001"
              disabled={busy}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />{" "}
            书豆
          </label>
          {busy ? (
            <button
              className="dd-send"
              onClick={() => {
                if (turn.current) void window.diandian.official.stop(turn.current);
              }}
            >
              停止
            </button>
          ) : (
            <button
              className="dd-send"
              disabled={!model || loading || !!invalid || !question.trim()}
              onClick={() => void send()}
            >
              确认发送
            </button>
          )}
        </div>
        {invalid && <p role="status">{invalid}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </>
  );
}
