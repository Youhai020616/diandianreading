import type { CompanionBoardGameDifficulty } from "../../../../types/desktop";

export const XIANGQI_ROWS = 10;
export const XIANGQI_COLS = 9;

export type XiangqiSide = "red" | "black";
export type XiangqiPieceType = "K" | "A" | "E" | "H" | "R" | "C" | "P";

export interface XiangqiPiece {
  side: XiangqiSide;
  type: XiangqiPieceType;
}

export interface XiangqiMove {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  captured?: XiangqiPiece | null;
}

export interface XiangqiState {
  board: Array<XiangqiPiece | null>;
  turn: XiangqiSide;
  history: Array<{ move: XiangqiMove; prevBoard: Array<XiangqiPiece | null>; prevTurn: XiangqiSide }>;
  winner: XiangqiSide | "draw" | null;
  inCheck: boolean;
}

const PIECE_LABEL: Record<XiangqiSide, Record<XiangqiPieceType, string>> = {
  red: { K: "帅", A: "仕", E: "相", H: "马", R: "车", C: "炮", P: "兵" },
  black: { K: "将", A: "士", E: "象", H: "馬", R: "車", C: "砲", P: "卒" },
};

const PIECE_VALUE: Record<XiangqiPieceType, number> = {
  K: 10000,
  R: 900,
  C: 450,
  H: 400,
  E: 200,
  A: 200,
  P: 100,
};

export function getXiangqiLabel(piece: XiangqiPiece): string {
  return PIECE_LABEL[piece.side][piece.type];
}

function idx(r: number, c: number): number {
  return r * XIANGQI_COLS + c;
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < XIANGQI_ROWS && c >= 0 && c < XIANGQI_COLS;
}

function inPalace(side: XiangqiSide, r: number, c: number): boolean {
  if (c < 3 || c > 5) return false;
  return side === "red" ? r >= 7 && r <= 9 : r >= 0 && r <= 2;
}

export function createXiangqiState(): XiangqiState {
  const board = new Array<XiangqiPiece | null>(XIANGQI_ROWS * XIANGQI_COLS).fill(null);
  const put = (r: number, c: number, side: XiangqiSide, type: XiangqiPieceType) => {
    board[idx(r, c)] = { side, type };
  };

  // Black (top, companion)
  const backRow: XiangqiPieceType[] = ["R", "H", "E", "A", "K", "A", "E", "H", "R"];
  backRow.forEach((t, c) => put(0, c, "black", t));
  put(2, 1, "black", "C");
  put(2, 7, "black", "C");
  [0, 2, 4, 6, 8].forEach((c) => put(3, c, "black", "P"));

  // Red (bottom, user)
  backRow.forEach((t, c) => put(9, c, "red", t));
  put(7, 1, "red", "C");
  put(7, 7, "red", "C");
  [0, 2, 4, 6, 8].forEach((c) => put(6, c, "red", "P"));

  return {
    board,
    turn: "red",
    history: [],
    winner: null,
    inCheck: false,
  };
}

function findKing(board: ReadonlyArray<XiangqiPiece | null>, side: XiangqiSide): [number, number] | null {
  for (let r = 0; r < XIANGQI_ROWS; r++) {
    for (let c = 0; c < XIANGQI_COLS; c++) {
      const p = board[idx(r, c)];
      if (p && p.side === side && p.type === "K") return [r, c];
    }
  }
  return null;
}

function areGeneralsFacing(board: ReadonlyArray<XiangqiPiece | null>): boolean {
  const redK = findKing(board, "red");
  const blackK = findKing(board, "black");
  if (!redK || !blackK || redK[1] !== blackK[1]) return false;
  const col = redK[1];
  for (let r = blackK[0] + 1; r < redK[0]; r++) {
    if (board[idx(r, col)] !== null) return false;
  }
  return true;
}

function generatePseudoMovesForSquare(
  board: ReadonlyArray<XiangqiPiece | null>,
  r: number,
  c: number,
): XiangqiMove[] {
  const piece = board[idx(r, c)];
  if (!piece) return [];
  const moves: XiangqiMove[] = [];
  const { side, type } = piece;

  const pushIfValid = (tr: number, tc: number) => {
    if (!inBounds(tr, tc)) return;
    const target = board[idx(tr, tc)];
    if (target && target.side === side) return;
    moves.push({ fromRow: r, fromCol: c, toRow: tr, toCol: tc, captured: target });
  };

  if (type === "K") {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      const nr = r + dr;
      const nc = c + dc;
      if (inPalace(side, nr, nc)) pushIfValid(nr, nc);
    }
  } else if (type === "A") {
    for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
      const nr = r + dr;
      const nc = c + dc;
      if (inPalace(side, nr, nc)) pushIfValid(nr, nc);
    }
  } else if (type === "E") {
    for (const [dr, dc] of [[-2, -2], [-2, 2], [2, -2], [2, 2]] as const) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      // Cannot cross the river
      if (side === "red" && nr < 5) continue;
      if (side === "black" && nr > 4) continue;
      // Elephant eye check
      if (board[idx(r + dr / 2, c + dc / 2)] !== null) continue;
      pushIfValid(nr, nc);
    }
  } else if (type === "H") {
    const horseSteps: ReadonlyArray<readonly [number, number, number, number]> = [
      [-2, -1, -1, 0], [-2, 1, -1, 0],
      [2, -1, 1, 0], [2, 1, 1, 0],
      [-1, -2, 0, -1], [1, -2, 0, -1],
      [-1, 2, 0, 1], [1, 2, 0, 1],
    ];
    for (const [dr, dc, lr, lc] of horseSteps) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      if (board[idx(r + lr, c + lc)] !== null) continue; // Horse leg blocked
      pushIfValid(nr, nc);
    }
  } else if (type === "R") {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const target = board[idx(nr, nc)];
        if (!target) {
          moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, captured: null });
        } else {
          if (target.side !== side) {
            moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, captured: target });
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (type === "C") {
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      let nr = r + dr;
      let nc = c + dc;
      let jumped = false;
      while (inBounds(nr, nc)) {
        const target = board[idx(nr, nc)];
        if (!jumped) {
          if (!target) {
            moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, captured: null });
          } else {
            jumped = true;
          }
        } else if (target) {
          if (target.side !== side) {
            moves.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, captured: target });
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (type === "P") {
    const forward = side === "red" ? -1 : 1;
    pushIfValid(r + forward, c);
    const crossedRiver = side === "red" ? r <= 4 : r >= 5;
    if (crossedRiver) {
      pushIfValid(r, c - 1);
      pushIfValid(r, c + 1);
    }
  }

  return moves;
}

export function isXiangqiInCheck(board: ReadonlyArray<XiangqiPiece | null>, side: XiangqiSide): boolean {
  if (areGeneralsFacing(board)) return true;
  const kingPos = findKing(board, side);
  if (!kingPos) return true;
  const opp: XiangqiSide = side === "red" ? "black" : "red";
  for (let r = 0; r < XIANGQI_ROWS; r++) {
    for (let c = 0; c < XIANGQI_COLS; c++) {
      const p = board[idx(r, c)];
      if (!p || p.side !== opp) continue;
      const moves = generatePseudoMovesForSquare(board, r, c);
      if (moves.some((m) => m.toRow === kingPos[0] && m.toCol === kingPos[1])) {
        return true;
      }
    }
  }
  return false;
}

export function getLegalXiangqiMoves(
  board: ReadonlyArray<XiangqiPiece | null>,
  side: XiangqiSide,
  fromRow?: number,
  fromCol?: number,
): XiangqiMove[] {
  const legal: XiangqiMove[] = [];
  const startR = typeof fromRow === "number" ? fromRow : 0;
  const endR = typeof fromRow === "number" ? fromRow : XIANGQI_ROWS - 1;
  const startC = typeof fromCol === "number" ? fromCol : 0;
  const endC = typeof fromCol === "number" ? fromCol : XIANGQI_COLS - 1;

  const scratch = board.slice();
  for (let r = startR; r <= endR; r++) {
    for (let c = startC; c <= endC; c++) {
      const p = board[idx(r, c)];
      if (!p || p.side !== side) continue;
      const pseudo = generatePseudoMovesForSquare(board, r, c);
      for (const mv of pseudo) {
        const fromIdx = idx(mv.fromRow, mv.fromCol);
        const toIdx = idx(mv.toRow, mv.toCol);
        const prevTarget = scratch[toIdx] ?? null;
        const movingPiece = scratch[fromIdx] ?? null;
        scratch[toIdx] = movingPiece;
        scratch[fromIdx] = null;
        if (!isXiangqiInCheck(scratch, side)) {
          legal.push(mv);
        }
        scratch[fromIdx] = movingPiece;
        scratch[toIdx] = prevTarget;
      }
    }
  }
  return legal;
}

export function applyXiangqiMove(state: XiangqiState, move: XiangqiMove): XiangqiState | null {
  if (state.winner) return null;
  const legal = getLegalXiangqiMoves(state.board, state.turn, move.fromRow, move.fromCol);
  const matched = legal.find((m) => m.toRow === move.toRow && m.toCol === move.toCol);
  if (!matched) return null;

  const nextBoard = state.board.slice();
  nextBoard[idx(matched.toRow, matched.toCol)] = nextBoard[idx(matched.fromRow, matched.fromCol)] ?? null;
  nextBoard[idx(matched.fromRow, matched.fromCol)] = null;

  const nextTurn: XiangqiSide = state.turn === "red" ? "black" : "red";
  const oppMoves = getLegalXiangqiMoves(nextBoard, nextTurn);
  const inCheck = isXiangqiInCheck(nextBoard, nextTurn);
  const winner: XiangqiState["winner"] = oppMoves.length === 0 ? state.turn : null;

  return {
    board: nextBoard,
    turn: nextTurn,
    history: [...state.history, { move: matched, prevBoard: state.board, prevTurn: state.turn }],
    winner,
    inCheck,
  };
}

export function undoXiangqiPair(state: XiangqiState): XiangqiState {
  if (state.history.length === 0) return state;
  const popCount = state.turn === "red" && state.history.length >= 2 ? 2 : 1;
  const targetEntry = state.history[state.history.length - popCount]!;
  return {
    board: targetEntry.prevBoard.slice(),
    turn: targetEntry.prevTurn,
    history: state.history.slice(0, state.history.length - popCount),
    winner: null,
    inCheck: isXiangqiInCheck(targetEntry.prevBoard, targetEntry.prevTurn),
  };
}

function evaluateXiangqiBoard(board: ReadonlyArray<XiangqiPiece | null>, aiSide: XiangqiSide): number {
  let score = 0;
  for (let r = 0; r < XIANGQI_ROWS; r++) {
    for (let c = 0; c < XIANGQI_COLS; c++) {
      const p = board[idx(r, c)];
      if (!p) continue;
      let val = PIECE_VALUE[p.type];
      // Positional bonuses: crossed river soldiers, central cannons/horses/chariots
      if (p.type === "P") {
        const crossed = p.side === "red" ? r <= 4 : r >= 5;
        if (crossed) val += 85 + (4 - Math.abs(c - 4)) * 12;
      } else if (p.type === "H" || p.type === "C") {
        val += (4 - Math.abs(c - 4)) * 8;
      } else if (p.type === "R") {
        const adv = p.side === "red" ? 9 - r : r;
        val += adv * 6;
      }
      score += p.side === aiSide ? val : -val;
    }
  }
  return score;
}

export function chooseXiangqiAiMove(
  state: XiangqiState,
  difficulty: CompanionBoardGameDifficulty = "normal",
): XiangqiMove | null {
  if (state.winner) return null;
  const aiSide = state.turn;
  const oppSide: XiangqiSide = aiSide === "red" ? "black" : "red";
  const moves = getLegalXiangqiMoves(state.board, aiSide);
  if (moves.length === 0) return null;

  const orderMoves = (list: XiangqiMove[]) =>
    list.sort((a, b) => {
      const va = a.captured ? PIECE_VALUE[a.captured.type] : 0;
      const vb = b.captured ? PIECE_VALUE[b.captured.type] : 0;
      return vb - va;
    });

  orderMoves(moves);

  const depth = difficulty === "casual" ? 1 : difficulty === "sharp" ? 3 : 2;
  const deadline = performance.now() + (difficulty === "sharp" ? 260 : 140);
  const work = state.board.slice();

  const search = (d: number, alpha: number, beta: number, maximizing: boolean): number => {
    if (d === 0 || performance.now() > deadline) {
      return evaluateXiangqiBoard(work, aiSide);
    }
    const side = maximizing ? aiSide : oppSide;
    const legal = orderMoves(getLegalXiangqiMoves(work, side));
    if (legal.length === 0) {
      return maximizing ? -50_000 - d * 100 : 50_000 + d * 100;
    }

    if (maximizing) {
      let best = -Infinity;
      for (const mv of legal) {
        const f = idx(mv.fromRow, mv.fromCol);
        const t = idx(mv.toRow, mv.toCol);
        const cap = work[t] ?? null;
        const mover = work[f] ?? null;
        work[t] = mover;
        work[f] = null;
        const val = search(d - 1, alpha, beta, false);
        work[f] = mover;
        work[t] = cap;
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (const mv of legal) {
        const f = idx(mv.fromRow, mv.fromCol);
        const t = idx(mv.toRow, mv.toCol);
        const cap = work[t] ?? null;
        const mover = work[f] ?? null;
        work[t] = mover;
        work[f] = null;
        const val = search(d - 1, alpha, beta, true);
        work[f] = mover;
        work[t] = cap;
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (beta <= alpha) break;
      }
      return best;
    }
  };

  const scored: Array<{ move: XiangqiMove; val: number }> = [];
  for (const mv of moves) {
    const f = idx(mv.fromRow, mv.fromCol);
    const t = idx(mv.toRow, mv.toCol);
    const cap = work[t] ?? null;
    const mover = work[f] ?? null;
    work[t] = mover;
    work[f] = null;
    const val = search(depth - 1, -Infinity, Infinity, false);
    work[f] = mover;
    work[t] = cap;
    scored.push({ move: mv, val });
  }
  scored.sort((a, b) => b.val - a.val);

  if (difficulty === "casual" && scored.length > 2) {
    const pool = scored.slice(0, 3);
    return pool[Math.floor(Math.random() * pool.length)]!.move;
  }
  return scored[0]!.move;
}
