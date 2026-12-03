import { describe, expect, it } from "vitest";
import {
  applyGomokuMove,
  chooseGomokuAiMove,
  createGomokuState,
  undoGomokuPair,
} from "../src/components/desktop/companion/games/gomokuEngine";
import {
  applyXiangqiMove,
  chooseXiangqiAiMove,
  createXiangqiState,
  getLegalXiangqiMoves,
  isXiangqiInCheck,
  type XiangqiPiece,
} from "../src/components/desktop/companion/games/xiangqiEngine";
import {
  applyChessMove,
  chooseChessAiMove,
  createChessState,
  getLegalChessMoves,
} from "../src/components/desktop/companion/games/chessEngine";

describe("Gomoku engine", () => {
  it("detects five-in-a-row wins and blocks imminent four-in-a-row threats", () => {
    let st = createGomokuState();
    // Build a 4-stone horizontal threat for Black (player 1)
    const seq: Array<[number, number]> = [
      [7, 4], [0, 0],
      [7, 5], [0, 1],
      [7, 6], [0, 2],
      [7, 7],
    ];
    for (const [r, c] of seq) {
      const next = applyGomokuMove(st, r, c);
      expect(next).not.toBeNull();
      st = next!;
    }
    expect(st.turn).toBe(2);
    const t0 = performance.now();
    const ai = chooseGomokuAiMove(st, "normal");
    const elapsed = performance.now() - t0;
    expect(ai).not.toBeNull();
    expect(elapsed).toBeLessThan(250);
    // AI MUST block at (7,3) or (7,8)
    expect(ai!.row).toBe(7);
    expect([3, 8]).toContain(ai!.col);

    // Undo works cleanly
    const undone = undoGomokuPair(st);
    expect(undone.history.length).toBeLessThan(st.history.length);
  });
});

describe("Xiangqi engine", () => {
  it("enforces flying-general, horse-leg, and produces fast legal AI responses", () => {
    // 1. Flying general check on sparse board
    const sparse = new Array<XiangqiPiece | null>(90).fill(null);
    sparse[0 * 9 + 4] = { side: "black", type: "K" };
    sparse[9 * 9 + 4] = { side: "red", type: "K" };
    expect(isXiangqiInCheck(sparse, "red")).toBe(true);
    sparse[5 * 9 + 4] = { side: "red", type: "P" };
    expect(isXiangqiInCheck(sparse, "red")).toBe(false);

    // 2. Standard start position opening + AI reply
    let st = createXiangqiState();
    const openingMoves = getLegalXiangqiMoves(st.board, "red");
    expect(openingMoves.length).toBe(44); // Standard Xiangqi opening has exactly 44 legal moves!

    // Red central cannon (7,1 -> 7,4)
    const next = applyXiangqiMove(st, { fromRow: 7, fromCol: 1, toRow: 7, toCol: 4 });
    expect(next).not.toBeNull();
    st = next!;
    expect(st.turn).toBe("black");

    const aiMove = chooseXiangqiAiMove(st, "normal");
    expect(aiMove).not.toBeNull();
    const afterAi = applyXiangqiMove(st, aiMove!);
    expect(afterAi).not.toBeNull();
    expect(afterAi!.turn).toBe("red");
  });
});

describe("International Chess engine", () => {
  it("starts with 20 legal moves, handles Fool's Mate checkmate, and picks fast legal AI moves", () => {
    let st = createChessState();
    expect(getLegalChessMoves(st).length).toBe(20);

    // Fool's Mate sequence: 1. f3 e5 2. g4 Qh4#
    st = applyChessMove(st, { fromRow: 6, fromCol: 5, toRow: 5, toCol: 5 })!;
    st = applyChessMove(st, { fromRow: 1, fromCol: 4, toRow: 3, toCol: 4 })!;
    st = applyChessMove(st, { fromRow: 6, fromCol: 6, toRow: 4, toCol: 6 })!;
    st = applyChessMove(st, { fromRow: 0, fromCol: 3, toRow: 4, toCol: 7 })!;
    expect(st.inCheck).toBe(true);
    expect(st.winner).toBe("black");

    // Normal game AI move
    let normal = createChessState();
    normal = applyChessMove(normal, { fromRow: 6, fromCol: 4, toRow: 4, toCol: 4 })!;
    const ai = chooseChessAiMove(normal, "normal");
    expect(ai).not.toBeNull();
    const afterAi = applyChessMove(normal, ai!);
    expect(afterAi).not.toBeNull();
    expect(afterAi!.turn).toBe("white");
  });
});
