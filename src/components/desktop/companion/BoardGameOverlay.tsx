import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  CompanionBoardGameDifficulty,
  CompanionBoardGameType,
  CompanionExpressionMood,
  CompanionGameStatsRecord,
} from "../../../types/desktop";
import { IconClose } from "../../Icons";
import {
  applyGomokuMove,
  chooseGomokuAiMove,
  createGomokuState,
  GOMOKU_SIZE,
  undoGomokuPair,
  type GomokuState,
} from "./games/gomokuEngine";
import {
  applyXiangqiMove,
  chooseXiangqiAiMove,
  createXiangqiState,
  getLegalXiangqiMoves,
  getXiangqiLabel,
  undoXiangqiPair,
  XIANGQI_COLS,
  XIANGQI_ROWS,
  type XiangqiMove,
  type XiangqiState,
} from "./games/xiangqiEngine";
import {
  applyChessMove,
  chooseChessAiMove,
  createChessState,
  getChessGlyph,
  getLegalChessMoves,
  undoChessPair,
  type ChessMove,
  type ChessState,
} from "./games/chessEngine";

export interface BoardGameReaction {
  mood: CompanionExpressionMood;
  speech: string;
}

export interface BoardGameLiveSummary {
  game: CompanionBoardGameType;
  turn: "user" | "companion";
  moveCount: number;
  status: string;
}

export interface BoardGameOverlayProps {
  open: boolean;
  gameType: CompanionBoardGameType;
  difficulty: CompanionBoardGameDifficulty;
  avatarId: string;
  avatarName: string;
  openingLine?: string;
  stats: CompanionGameStatsRecord[];
  onChangeGameType: (next: CompanionBoardGameType) => void;
  onChangeDifficulty: (next: CompanionBoardGameDifficulty) => void;
  onClose: () => void;
  onRequestCustomGame: () => void;
  onReaction: (reaction: BoardGameReaction) => void;
  onGameFinished: (
    gameType: CompanionBoardGameType,
    winner: "user" | "companion" | "draw",
    moveCount: number,
  ) => void;
  onLiveSummaryChange?: (summary: BoardGameLiveSummary | null) => void;
}

const STAR_POINTS = new Set(["3,3", "3,11", "7,7", "11,3", "11,11"]);

function pickLine(lines: readonly string[]): string {
  return lines[Math.floor(Math.random() * lines.length)] ?? lines[0]!;
}

export const BoardGameOverlay: React.FC<BoardGameOverlayProps> = ({
  open,
  gameType,
  difficulty,
  avatarName,
  openingLine,
  stats,
  onChangeGameType,
  onChangeDifficulty,
  onClose,
  onRequestCustomGame,
  onReaction,
  onGameFinished,
  onLiveSummaryChange,
}) => {
  const [gomoku, setGomoku] = useState<GomokuState>(() => createGomokuState());
  const [xiangqi, setXiangqi] = useState<XiangqiState>(() => createXiangqiState());
  const [chess, setChess] = useState<ChessState>(() => createChessState());
  const [selectedXq, setSelectedXq] = useState<[number, number] | null>(null);
  const [selectedChess, setSelectedChess] = useState<[number, number] | null>(null);
  const [aiThinking, setAiThinking] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string>("");

  const recordedEndKeyRef = useRef<string>("");
  const aiTimerRef = useRef<number | null>(null);

  const currentStat = useMemo(
    () => stats.find((s) => s.gameType === gameType),
    [stats, gameType],
  );

  const clearAiTimer = () => {
    if (aiTimerRef.current !== null) {
      window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
  };

  useEffect(() => () => clearAiTimer(), []);

  useEffect(() => {
    if (!open) {
      clearAiTimer();
      setAiThinking(false);
      onLiveSummaryChange?.(null);
      return;
    }
    if (openingLine) {
      setStatusBanner(openingLine);
    }
  }, [open, openingLine, onLiveSummaryChange]);

  const handleRestart = () => {
    clearAiTimer();
    setAiThinking(false);
    recordedEndKeyRef.current = "";
    if (gameType === "gomoku") {
      setGomoku(createGomokuState());
    } else if (gameType === "xiangqi") {
      setXiangqi(createXiangqiState());
      setSelectedXq(null);
    } else {
      setChess(createChessState());
      setSelectedChess(null);
    }
    setStatusBanner("新开一局！你先走～");
    onReaction({ mood: "playful", speech: "重新摆好棋盘啦，这局你先请！" });
  };

  const handleUndo = () => {
    if (aiThinking) return;
    recordedEndKeyRef.current = "";
    if (gameType === "gomoku") {
      setGomoku((prev) => undoGomokuPair(prev));
    } else if (gameType === "xiangqi") {
      setXiangqi((prev) => undoXiangqiPair(prev));
      setSelectedXq(null);
    } else {
      setChess((prev) => undoChessPair(prev));
      setSelectedChess(null);
    }
    setStatusBanner("给你悔一步，这次想清楚再落子哦～");
    onReaction({ mood: "playful", speech: "好啦好啦让你悔一步，下不为例喔！" });
  };

  // Report live game summary to Companion Agent context
  useEffect(() => {
    if (!open) return;
    if (gameType === "gomoku") {
      onLiveSummaryChange?.({
        game: "gomoku",
        turn: gomoku.turn === 1 ? "user" : "companion",
        moveCount: gomoku.history.length,
        status:
          gomoku.winner === 1
            ? "用户五子连珠获胜"
            : gomoku.winner === 2
              ? `${avatarName}五子连珠获胜`
              : gomoku.winner === "draw"
                ? "平局"
                : gomoku.turn === 1
                  ? "轮到用户落黑子"
                  : `轮到${avatarName}落白子`,
      });
    } else if (gameType === "xiangqi") {
      onLiveSummaryChange?.({
        game: "xiangqi",
        turn: xiangqi.turn === "red" ? "user" : "companion",
        moveCount: xiangqi.history.length,
        status:
          xiangqi.winner === "red"
            ? "红方(用户)胜"
            : xiangqi.winner === "black"
              ? `黑方(${avatarName})胜`
              : xiangqi.inCheck
                ? "将军中"
                : xiangqi.turn === "red"
                  ? "轮到红方(用户)"
                  : `轮到黑方(${avatarName})`,
      });
    } else {
      onLiveSummaryChange?.({
        game: "chess",
        turn: chess.turn === "white" ? "user" : "companion",
        moveCount: chess.history.length,
        status:
          chess.winner === "white"
            ? "白方(用户)胜"
            : chess.winner === "black"
              ? `黑方(${avatarName})胜`
              : chess.winner === "draw"
                ? "逼和"
                : chess.inCheck
                  ? "Check 将军"
                  : chess.turn === "white"
                    ? "轮到白方(用户)"
                    : `轮到黑方(${avatarName})`,
      });
    }
  }, [open, gameType, gomoku, xiangqi, chess, avatarName, onLiveSummaryChange]);

  // Trigger AI move automatically when it's companion's turn
  useEffect(() => {
    if (!open) return;
    const isCompanionTurn =
      (gameType === "gomoku" && gomoku.winner === 0 && gomoku.turn === 2) ||
      (gameType === "xiangqi" && !xiangqi.winner && xiangqi.turn === "black") ||
      (gameType === "chess" && !chess.winner && chess.turn === "black");

    if (!isCompanionTurn) return;

    setAiThinking(true);
    clearAiTimer();
    aiTimerRef.current = window.setTimeout(() => {
      aiTimerRef.current = null;
      if (gameType === "gomoku") {
        const pick = chooseGomokuAiMove(gomoku, difficulty);
        if (pick) {
          const next = applyGomokuMove(gomoku, pick.row, pick.col);
          if (next) {
            setGomoku(next);
            if (next.winner === 2) {
              setStatusBanner(`${avatarName} 五子连珠拿下这一局！`);
              onReaction({
                mood: "happy",
                speech: pickLine(["哈哈五子连珠！承让承让～", "抓到空当啦，要不要再来一局报仇？"]),
              });
            } else if (pick.note === "block") {
              setStatusBanner("差点被你偷袭成功，先堵住！");
              onReaction({
                mood: "surprised",
                speech: pickLine(["好险好险，差点被你连上了！", "休想偷偷冲四，先挡你一手！"]),
              });
            } else if (pick.note === "fork") {
              setStatusBanner("看我这步棋，你准备怎么接？");
              onReaction({ mood: "playful", speech: "嘿嘿，这步暗藏杀机哦～" });
            } else {
              setStatusBanner("轮到你落黑子啦");
            }
          }
        }
      } else if (gameType === "xiangqi") {
        const pick = chooseXiangqiAiMove(xiangqi, difficulty);
        if (pick) {
          const next = applyXiangqiMove(xiangqi, pick);
          if (next) {
            setXiangqi(next);
            if (next.winner === "black") {
              setStatusBanner(`${avatarName} 绝杀获胜！`);
              onReaction({ mood: "happy", speech: "绝杀！这盘象棋下得真过瘾，再来一局？" });
            } else if (next.inCheck) {
              setStatusBanner("将军！注意护帅！");
              onReaction({ mood: "playful", speech: "将军！看看你这步怎么解～" });
            } else if (pick.captured) {
              const lbl = getXiangqiLabel(pick.captured);
              setStatusBanner(`吃掉你一枚「${lbl}」！轮到红方`);
              onReaction({ mood: "playful", speech: `笑纳这枚「${lbl}」啦～` });
            } else {
              setStatusBanner("轮到红方走棋");
            }
          }
        }
      } else {
        const pick = chooseChessAiMove(chess, difficulty);
        if (pick) {
          const next = applyChessMove(chess, pick);
          if (next) {
            setChess(next);
            if (next.winner === "black") {
              setStatusBanner(`Checkmate! ${avatarName} 拿下这一局！`);
              onReaction({ mood: "happy", speech: "Checkmate！国际象棋这一局我赢啦～" });
            } else if (next.winner === "draw") {
              setStatusBanner("逼和！双方握手言和");
              onReaction({ mood: "relaxed", speech: "旗鼓相当的和棋呀。" });
            } else if (next.inCheck) {
              setStatusBanner("Check! 将军，轮到白方应将");
              onReaction({ mood: "playful", speech: "Check！快护好你的白王～" });
            } else if (pick.captured) {
              setStatusBanner("吃子得手，轮到白方走棋");
              onReaction({ mood: "playful", speech: "收下这颗棋子，该你反击了！" });
            } else {
              setStatusBanner("轮到白方走棋");
            }
          }
        }
      }
      setAiThinking(false);
    }, 340);

    return () => clearAiTimer();
  }, [open, gameType, gomoku, xiangqi, chess, difficulty, avatarName, onReaction]);

  // Persist game finish exactly once per completed game
  useEffect(() => {
    if (!open) return;
    let winner: "user" | "companion" | "draw" | null = null;
    let key = "";
    if (gameType === "gomoku" && gomoku.winner !== 0) {
      winner = gomoku.winner === 1 ? "user" : gomoku.winner === 2 ? "companion" : "draw";
      key = `gomoku:${gomoku.history.length}:${winner}`;
    } else if (gameType === "xiangqi" && xiangqi.winner) {
      winner = xiangqi.winner === "red" ? "user" : xiangqi.winner === "black" ? "companion" : "draw";
      key = `xiangqi:${xiangqi.history.length}:${winner}`;
    } else if (gameType === "chess" && chess.winner) {
      winner = chess.winner === "white" ? "user" : chess.winner === "black" ? "companion" : "draw";
      key = `chess:${chess.history.length}:${winner}`;
    }
    if (winner && key && recordedEndKeyRef.current !== key) {
      recordedEndKeyRef.current = key;
      const moveCount =
        gameType === "gomoku"
          ? gomoku.history.length
          : gameType === "xiangqi"
            ? xiangqi.history.length
            : chess.history.length;
      onGameFinished(gameType, winner, moveCount);
      if (winner === "user") {
        setStatusBanner("太强了！你赢下了这一局！");
        onReaction({
          mood: "surprised",
          speech: pickLine([
            "哇居然输给你了！这手太漂亮了，再来一盘！",
            "服了服了，这局算你厉害，下盘我可不会手软！",
          ]),
        });
      }
    }
  }, [open, gameType, gomoku.winner, gomoku.history.length, xiangqi.winner, xiangqi.history.length, chess.winner, chess.history.length, onGameFinished, onReaction]);

  const handleOfferDraw = () => {
    if (aiThinking) return;
    const moveCount =
      gameType === "gomoku"
        ? gomoku.history.length
        : gameType === "xiangqi"
          ? xiangqi.history.length
          : chess.history.length;
    if (moveCount < 4) {
      setStatusBanner("才刚开局呢，再多走几步再提和吧～");
      onReaction({ mood: "playful", speech: "喂喂才刚开局呢，怎么就想提和啦！" });
      return;
    }
    const key = `${gameType}:draw:${moveCount}`;
    if (recordedEndKeyRef.current === key) return;
    recordedEndKeyRef.current = key;
    if (gameType === "gomoku") {
      setGomoku((prev) => ({ ...prev, winner: "draw" }));
    } else if (gameType === "xiangqi") {
      setXiangqi((prev) => ({ ...prev, winner: "draw" }));
    } else {
      setChess((prev) => ({ ...prev, winner: "draw" }));
    }
    setStatusBanner("双方握手言和！");
    onGameFinished(gameType, "draw", moveCount);
    onReaction({ mood: "relaxed", speech: "好呀，这局旗鼓相当，咱们握手言和！" });
  };

  // Legal targets for selected piece in Xiangqi & Chess
  const xqLegalTargets = useMemo<XiangqiMove[]>(() => {
    if (!selectedXq || xiangqi.turn !== "red" || xiangqi.winner) return [];
    return getLegalXiangqiMoves(xiangqi.board, "red", selectedXq[0], selectedXq[1]);
  }, [selectedXq, xiangqi]);

  const chessLegalTargets = useMemo<ChessMove[]>(() => {
    if (!selectedChess || chess.turn !== "white" || chess.winner) return [];
    return getLegalChessMoves(chess, selectedChess[0], selectedChess[1]);
  }, [selectedChess, chess]);

  const handleGomokuClick = (r: number, c: number) => {
    if (aiThinking || gomoku.turn !== 1 || gomoku.winner !== 0) return;
    const next = applyGomokuMove(gomoku, r, c);
    if (!next) return;
    setGomoku(next);
    if (next.winner === 0) {
      setStatusBanner(`${avatarName}正在看盘面…`);
    }
  };

  const handleXqCellClick = (r: number, c: number) => {
    if (aiThinking || xiangqi.turn !== "red" || xiangqi.winner) return;
    const piece = xiangqi.board[r * XIANGQI_COLS + c];
    if (selectedXq) {
      const targetMove = xqLegalTargets.find((m) => m.toRow === r && m.toCol === c);
      if (targetMove) {
        const next = applyXiangqiMove(xiangqi, targetMove);
        if (next) {
          setXiangqi(next);
          setSelectedXq(null);
          if (next.inCheck && !next.winner) {
            onReaction({ mood: "surprised", speech: "哎呀被你将了一军，我得赶紧应将！" });
          }
          return;
        }
      }
    }
    if (piece && piece.side === "red") {
      setSelectedXq([r, c]);
    } else {
      setSelectedXq(null);
    }
  };

  const handleChessCellClick = (r: number, c: number) => {
    if (aiThinking || chess.turn !== "white" || chess.winner) return;
    const piece = chess.board[r * 8 + c];
    if (selectedChess) {
      const targetMove = chessLegalTargets.find((m) => m.toRow === r && m.toCol === c);
      if (targetMove) {
        const next = applyChessMove(chess, targetMove);
        if (next) {
          setChess(next);
          setSelectedChess(null);
          if (next.inCheck && !next.winner) {
            onReaction({ mood: "surprised", speech: "Ooh 被 Check 了，让我看看怎么挡！" });
          }
          return;
        }
      }
    }
    if (piece && piece.side === "white") {
      setSelectedChess([r, c]);
    } else {
      setSelectedChess(null);
    }
  };

  if (!open) return null;

  const gomokuWinSet = new Set(gomoku.winLine.map(([r, c]) => `${r},${c}`));
  const lastGomoku = gomoku.history[gomoku.history.length - 1] ?? null;
  const lastXqMove = xiangqi.history[xiangqi.history.length - 1]?.move ?? null;
  const lastChessMove = chess.history[chess.history.length - 1]?.move ?? null;

  return (
    <div className="companion-board-overlay" role="dialog" aria-label="茶几棋盘对弈">
      <div className="companion-board-header">
        <div className="companion-board-tabs" role="tablist">
          {(
            [
              { id: "gomoku", label: "五子棋" },
              { id: "xiangqi", label: "中国象棋" },
              { id: "chess", label: "国际象棋" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={gameType === tab.id}
              className={`companion-board-tab ${gameType === tab.id ? "is-active" : ""}`}
              onClick={() => {
                recordedEndKeyRef.current = "";
                onChangeGameType(tab.id);
              }}
            >
              {tab.label}
            </button>
          ))}
          <button
            type="button"
            className="companion-board-tab custom-gen"
            onClick={onRequestCustomGame}
            title="在对话里让书房伙伴现场编写新游戏"
          >
            + 让 TA 现写新游戏
          </button>
        </div>

        <button
          type="button"
          className="companion-icon-close"
          onClick={onClose}
          aria-label="收起棋盘"
          title="收起茶几棋盘"
        >
          <IconClose size={14} />
        </button>
      </div>

      <div className="companion-board-meta">
        <div className="companion-board-score">
          <span>
            你 <strong>{currentStat?.userWins ?? 0}</strong> : <strong>{currentStat?.companionWins ?? 0}</strong> {avatarName}
          </span>
          {(currentStat?.draws ?? 0) > 0 && <span className="muted">和 {currentStat?.draws}</span>}
        </div>

        <div className="companion-board-diff" role="group" aria-label="对弈难度">
          {(
            [
              { id: "casual", label: "轻松" },
              { id: "normal", label: "标准" },
              { id: "sharp", label: "认真" },
            ] as const
          ).map((d) => (
            <button
              key={d.id}
              type="button"
              className={`companion-diff-btn ${difficulty === d.id ? "is-active" : ""}`}
              onClick={() => onChangeDifficulty(d.id)}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      <div className="companion-board-status">
        <span className={`companion-status-dot ${aiThinking ? "is-thinking" : ""}`} />
        <span>
          {statusBanner ||
            (gameType === "gomoku"
              ? "你执黑先行 · 落子即自动对弈"
              : gameType === "xiangqi"
                ? "你执红先行 · 点选棋子与目标格走子"
                : "你执白先行 · 支持王车易位与过路兵")}
        </span>
      </div>

      <div className="companion-board-stage">
        {gameType === "gomoku" && (
          <div className="gomoku-board" role="grid" aria-label="15x15 五子棋棋盘">
            <svg className="gomoku-grid-svg" viewBox="0 0 15 15" aria-hidden="true">
              {Array.from({ length: GOMOKU_SIZE }, (_, i) => (
                <React.Fragment key={i}>
                  <line x1={0.5} y1={i + 0.5} x2={14.5} y2={i + 0.5} />
                  <line x1={i + 0.5} y1={0.5} x2={i + 0.5} y2={14.5} />
                </React.Fragment>
              ))}
              {Array.from(STAR_POINTS).map((key) => {
                const [sr, sc] = key.split(",").map(Number);
                return <circle key={key} cx={sc! + 0.5} cy={sr! + 0.5} r={0.14} />;
              })}
            </svg>
            <div className="gomoku-cells">
              {gomoku.board.map((cell, i) => {
                const r = Math.floor(i / GOMOKU_SIZE);
                const c = i % GOMOKU_SIZE;
                const isLast = lastGomoku?.row === r && lastGomoku?.col === c;
                const isWin = gomokuWinSet.has(`${r},${c}`);
                return (
                  <button
                    key={i}
                    type="button"
                    className="gomoku-cell"
                    onClick={() => handleGomokuClick(r, c)}
                    aria-label={`第${r + 1}行第${c + 1}列`}
                  >
                    {cell !== 0 && (
                      <span
                        className={`gomoku-stone ${cell === 1 ? "black" : "white"} ${isLast ? "is-last" : ""} ${isWin ? "is-win" : ""}`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {gameType === "xiangqi" && (
          <div className="xiangqi-board" role="grid" aria-label="中国象棋棋盘">
            <svg className="xiangqi-grid-svg" viewBox="0 0 9 10" aria-hidden="true">
              {Array.from({ length: 10 }, (_, r) => (
                <line key={`hr-${r}`} x1={0.5} y1={r + 0.5} x2={8.5} y2={r + 0.5} />
              ))}
              {Array.from({ length: 9 }, (_, c) => (
                <React.Fragment key={`vc-${c}`}>
                  <line x1={c + 0.5} y1={0.5} x2={c + 0.5} y2={c === 0 || c === 8 ? 9.5 : 4.5} />
                  {c > 0 && c < 8 && <line x1={c + 0.5} y1={5.5} x2={c + 0.5} y2={9.5} />}
                </React.Fragment>
              ))}
              {/* Palace diagonals */}
              <line x1={3.5} y1={0.5} x2={5.5} y2={2.5} />
              <line x1={5.5} y1={0.5} x2={3.5} y2={2.5} />
              <line x1={3.5} y1={7.5} x2={5.5} y2={9.5} />
              <line x1={5.5} y1={7.5} x2={3.5} y2={9.5} />
              <text x={2.4} y={5.18} className="xiangqi-river-text">楚 河</text>
              <text x={6.6} y={5.18} className="xiangqi-river-text">汉 界</text>
            </svg>
            <div className="xiangqi-cells">
              {xiangqi.board.map((piece, i) => {
                const r = Math.floor(i / XIANGQI_COLS);
                const c = i % XIANGQI_COLS;
                const isSelected = selectedXq?.[0] === r && selectedXq?.[1] === c;
                const isTarget = xqLegalTargets.some((m) => m.toRow === r && m.toCol === c);
                const isLast =
                  (lastXqMove?.fromRow === r && lastXqMove?.fromCol === c) ||
                  (lastXqMove?.toRow === r && lastXqMove?.toCol === c);
                return (
                  <button
                    key={i}
                    type="button"
                    className={`xiangqi-cell ${isTarget ? "is-target" : ""} ${isLast ? "is-last" : ""}`}
                    onClick={() => handleXqCellClick(r, c)}
                  >
                    {piece && (
                      <span
                        className={`xiangqi-piece ${piece.side} ${isSelected ? "is-selected" : ""}`}
                      >
                        {getXiangqiLabel(piece)}
                      </span>
                    )}
                    {isTarget && !piece && <span className="board-target-dot" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {gameType === "chess" && (
          <div className="chess-board" role="grid" aria-label="国际象棋棋盘">
            {chess.board.map((piece, i) => {
              const r = Math.floor(i / 8);
              const c = i % 8;
              const isDark = (r + c) % 2 === 1;
              const isSelected = selectedChess?.[0] === r && selectedChess?.[1] === c;
              const isTarget = chessLegalTargets.some((m) => m.toRow === r && m.toCol === c);
              const isLast =
                (lastChessMove?.fromRow === r && lastChessMove?.fromCol === c) ||
                (lastChessMove?.toRow === r && lastChessMove?.toCol === c);
              return (
                <button
                  key={i}
                  type="button"
                  className={`chess-cell ${isDark ? "dark" : "light"} ${isSelected ? "is-selected" : ""} ${isLast ? "is-last" : ""} ${isTarget ? "is-target" : ""}`}
                  onClick={() => handleChessCellClick(r, c)}
                >
                  {piece && (
                    <span className={`chess-piece ${piece.side}`}>
                      {getChessGlyph(piece)}
                    </span>
                  )}
                  {isTarget && !piece && <span className="board-target-dot" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="companion-board-footer">
        <button type="button" className="companion-pill-btn" onClick={handleUndo} disabled={aiThinking}>
          悔棋
        </button>
        <button type="button" className="companion-pill-btn" onClick={handleOfferDraw} disabled={aiThinking}>
          提和
        </button>
        <button type="button" className="companion-pill-btn primary" onClick={handleRestart}>
          重新开局
        </button>
      </div>
    </div>
  );
};
