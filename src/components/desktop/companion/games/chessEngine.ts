import type { CompanionBoardGameDifficulty } from "../../../../types/desktop";

export type ChessSide = "white" | "black";
export type ChessPieceType = "K" | "Q" | "R" | "B" | "N" | "P";

export interface ChessPiece {
  side: ChessSide;
  type: ChessPieceType;
}

export interface ChessCastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface ChessMove {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  captured?: ChessPiece | null;
  promotion?: ChessPieceType;
  isEnPassant?: boolean;
  isCastle?: "kingside" | "queenside";
}

export interface ChessState {
  board: Array<ChessPiece | null>;
  turn: ChessSide;
  castling: ChessCastlingRights;
  enPassant: [number, number] | null;
  history: Array<{
    move: ChessMove;
    prevBoard: Array<ChessPiece | null>;
    prevTurn: ChessSide;
    prevCastling: ChessCastlingRights;
    prevEnPassant: [number, number] | null;
  }>;
  winner: ChessSide | "draw" | null;
  inCheck: boolean;
}

const CHESS_GLYPHS: Record<ChessSide, Record<ChessPieceType, string>> = {
  white: { K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘", P: "♙" },
  black: { K: "♚", Q: "♛", R: "♜", B: "♝", N: "♞", P: "♟" },
};

const CHESS_VALUE: Record<ChessPieceType, number> = {
  K: 20000,
  Q: 900,
  R: 500,
  B: 330,
  N: 320,
  P: 100,
};

export function getChessGlyph(piece: ChessPiece): string {
  return CHESS_GLYPHS[piece.side][piece.type];
}

function idx(r: number, c: number): number {
  return r * 8 + c;
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

export function createChessState(): ChessState {
  const board = new Array<ChessPiece | null>(64).fill(null);
  const back: ChessPieceType[] = ["R", "N", "B", "Q", "K", "B", "N", "R"];
  for (let c = 0; c < 8; c++) {
    board[idx(0, c)] = { side: "black", type: back[c]! };
    board[idx(1, c)] = { side: "black", type: "P" };
    board[idx(6, c)] = { side: "white", type: "P" };
    board[idx(7, c)] = { side: "white", type: back[c]! };
  }
  return {
    board,
    turn: "white",
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    history: [],
    winner: null,
    inCheck: false,
  };
}

function isSquareAttacked(
  board: ReadonlyArray<ChessPiece | null>,
  row: number,
  col: number,
  bySide: ChessSide,
): boolean {
  // Pawn attacks
  const pawnFromRow = bySide === "white" ? row + 1 : row - 1;
  for (const dc of [-1, 1]) {
    if (inBounds(pawnFromRow, col + dc)) {
      const p = board[idx(pawnFromRow, col + dc)];
      if (p && p.side === bySide && p.type === "P") return true;
    }
  }
  // Knight attacks
  for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]] as const) {
    const nr = row + dr;
    const nc = col + dc;
    if (!inBounds(nr, nc)) continue;
    const p = board[idx(nr, nc)];
    if (p && p.side === bySide && p.type === "N") return true;
  }
  // King attacks
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = row + dr;
      const nc = col + dc;
      if (!inBounds(nr, nc)) continue;
      const p = board[idx(nr, nc)];
      if (p && p.side === bySide && p.type === "K") return true;
    }
  }
  // Orthogonal sliders (Rook / Queen)
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
    let nr = row + dr;
    let nc = col + dc;
    while (inBounds(nr, nc)) {
      const p = board[idx(nr, nc)];
      if (p) {
        if (p.side === bySide && (p.type === "R" || p.type === "Q")) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  // Diagonal sliders (Bishop / Queen)
  for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
    let nr = row + dr;
    let nc = col + dc;
    while (inBounds(nr, nc)) {
      const p = board[idx(nr, nc)];
      if (p) {
        if (p.side === bySide && (p.type === "B" || p.type === "Q")) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  return false;
}

export function isChessInCheck(board: ReadonlyArray<ChessPiece | null>, side: ChessSide): boolean {
  const opp: ChessSide = side === "white" ? "black" : "white";
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[idx(r, c)];
      if (p && p.side === side && p.type === "K") {
        return isSquareAttacked(board, r, c, opp);
      }
    }
  }
  return true;
}

function applyRawMove(
  board: ReadonlyArray<ChessPiece | null>,
  move: ChessMove,
): Array<ChessPiece | null> {
  const next = board.slice();
  const moving = next[idx(move.fromRow, move.fromCol)] ?? null;
  next[idx(move.fromRow, move.fromCol)] = null;
  if (move.isEnPassant) {
    next[idx(move.fromRow, move.toCol)] = null;
  }
  if (move.isCastle === "kingside") {
    next[idx(move.fromRow, 5)] = next[idx(move.fromRow, 7)] ?? null;
    next[idx(move.fromRow, 7)] = null;
  } else if (move.isCastle === "queenside") {
    next[idx(move.fromRow, 3)] = next[idx(move.fromRow, 0)] ?? null;
    next[idx(move.fromRow, 0)] = null;
  }
  next[idx(move.toRow, move.toCol)] =
    moving && move.promotion ? { side: moving.side, type: move.promotion } : moving;
  return next;
}

export function getLegalChessMoves(
  state: Pick<ChessState, "board" | "turn" | "castling" | "enPassant">,
  fromRow?: number,
  fromCol?: number,
): ChessMove[] {
  const { board, turn: side, castling, enPassant } = state;
  const opp: ChessSide = side === "white" ? "black" : "white";
  const pseudo: ChessMove[] = [];

  const r0 = typeof fromRow === "number" ? fromRow : 0;
  const r1 = typeof fromRow === "number" ? fromRow : 7;
  const c0 = typeof fromCol === "number" ? fromCol : 0;
  const c1 = typeof fromCol === "number" ? fromCol : 7;

  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const p = board[idx(r, c)];
      if (!p || p.side !== side) continue;

      if (p.type === "P") {
        const dir = side === "white" ? -1 : 1;
        const startRank = side === "white" ? 6 : 1;
        const promoRank = side === "white" ? 0 : 7;
        const nr = r + dir;
        if (inBounds(nr, c) && !board[idx(nr, c)]) {
          pseudo.push({
            fromRow: r,
            fromCol: c,
            toRow: nr,
            toCol: c,
            promotion: nr === promoRank ? "Q" : undefined,
          });
          const nr2 = r + dir * 2;
          if (r === startRank && !board[idx(nr2, c)]) {
            pseudo.push({ fromRow: r, fromCol: c, toRow: nr2, toCol: c });
          }
        }
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const target = board[idx(nr, nc)];
          if (target && target.side === opp) {
            pseudo.push({
              fromRow: r,
              fromCol: c,
              toRow: nr,
              toCol: nc,
              captured: target,
              promotion: nr === promoRank ? "Q" : undefined,
            });
          } else if (enPassant && enPassant[0] === nr && enPassant[1] === nc) {
            pseudo.push({
              fromRow: r,
              fromCol: c,
              toRow: nr,
              toCol: nc,
              captured: board[idx(r, nc)],
              isEnPassant: true,
            });
          }
        }
      } else if (p.type === "N") {
        for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]] as const) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const target = board[idx(nr, nc)];
          if (!target || target.side === opp) {
            pseudo.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, captured: target });
          }
        }
      } else if (p.type === "B" || p.type === "R" || p.type === "Q") {
        const dirs =
          p.type === "B"
            ? [[-1, -1], [-1, 1], [1, -1], [1, 1]]
            : p.type === "R"
              ? [[-1, 0], [1, 0], [0, -1], [0, 1]]
              : [[-1, -1], [-1, 1], [1, -1], [1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]];
        for (const [dr, dc] of dirs) {
          let nr = r + dr!;
          let nc = c + dc!;
          while (inBounds(nr, nc)) {
            const target = board[idx(nr, nc)];
            if (!target) {
              pseudo.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, captured: null });
            } else {
              if (target.side === opp) {
                pseudo.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, captured: target });
              }
              break;
            }
            nr += dr!;
            nc += dc!;
          }
        }
      } else if (p.type === "K") {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr;
            const nc = c + dc;
            if (!inBounds(nr, nc)) continue;
            const target = board[idx(nr, nc)];
            if (!target || target.side === opp) {
              pseudo.push({ fromRow: r, fromCol: c, toRow: nr, toCol: nc, captured: target });
            }
          }
        }
        // Castling
        const homeRow = side === "white" ? 7 : 0;
        if (r === homeRow && c === 4 && !isSquareAttacked(board, homeRow, 4, opp)) {
          const canK = side === "white" ? castling.wK : castling.bK;
          const canQ = side === "white" ? castling.wQ : castling.bQ;
          if (
            canK &&
            !board[idx(homeRow, 5)] &&
            !board[idx(homeRow, 6)] &&
            board[idx(homeRow, 7)]?.type === "R" &&
            !isSquareAttacked(board, homeRow, 5, opp) &&
            !isSquareAttacked(board, homeRow, 6, opp)
          ) {
            pseudo.push({ fromRow: homeRow, fromCol: 4, toRow: homeRow, toCol: 6, isCastle: "kingside" });
          }
          if (
            canQ &&
            !board[idx(homeRow, 1)] &&
            !board[idx(homeRow, 2)] &&
            !board[idx(homeRow, 3)] &&
            board[idx(homeRow, 0)]?.type === "R" &&
            !isSquareAttacked(board, homeRow, 3, opp) &&
            !isSquareAttacked(board, homeRow, 2, opp)
          ) {
            pseudo.push({ fromRow: homeRow, fromCol: 4, toRow: homeRow, toCol: 2, isCastle: "queenside" });
          }
        }
      }
    }
  }

  return pseudo.filter((mv) => !isChessInCheck(applyRawMove(board, mv), side));
}

export function applyChessMove(state: ChessState, move: ChessMove): ChessState | null {
  if (state.winner) return null;
  const legal = getLegalChessMoves(state, move.fromRow, move.fromCol);
  const matched = legal.find((m) => m.toRow === move.toRow && m.toCol === move.toCol);
  if (!matched) return null;

  const moving = state.board[idx(matched.fromRow, matched.fromCol)]!;
  const nextBoard = applyRawMove(state.board, matched);
  const nextCastling: ChessCastlingRights = { ...state.castling };

  if (moving.type === "K") {
    if (moving.side === "white") { nextCastling.wK = false; nextCastling.wQ = false; }
    else { nextCastling.bK = false; nextCastling.bQ = false; }
  }
  if ((matched.fromRow === 7 && matched.fromCol === 0) || (matched.toRow === 7 && matched.toCol === 0)) nextCastling.wQ = false;
  if ((matched.fromRow === 7 && matched.fromCol === 7) || (matched.toRow === 7 && matched.toCol === 7)) nextCastling.wK = false;
  if ((matched.fromRow === 0 && matched.fromCol === 0) || (matched.toRow === 0 && matched.toCol === 0)) nextCastling.bQ = false;
  if ((matched.fromRow === 0 && matched.fromCol === 7) || (matched.toRow === 0 && matched.toCol === 7)) nextCastling.bK = false;

  const nextEnPassant: [number, number] | null =
    moving.type === "P" && Math.abs(matched.toRow - matched.fromRow) === 2
      ? [(matched.fromRow + matched.toRow) / 2, matched.fromCol]
      : null;

  const nextTurn: ChessSide = state.turn === "white" ? "black" : "white";
  const inCheck = isChessInCheck(nextBoard, nextTurn);
  const oppMoves = getLegalChessMoves({
    board: nextBoard,
    turn: nextTurn,
    castling: nextCastling,
    enPassant: nextEnPassant,
  });

  let winner: ChessState["winner"] = null;
  if (oppMoves.length === 0) {
    winner = inCheck ? state.turn : "draw";
  }

  return {
    board: nextBoard,
    turn: nextTurn,
    castling: nextCastling,
    enPassant: nextEnPassant,
    history: [
      ...state.history,
      {
        move: matched,
        prevBoard: state.board,
        prevTurn: state.turn,
        prevCastling: state.castling,
        prevEnPassant: state.enPassant,
      },
    ],
    winner,
    inCheck,
  };
}

export function undoChessPair(state: ChessState): ChessState {
  if (state.history.length === 0) return state;
  const popCount = state.turn === "white" && state.history.length >= 2 ? 2 : 1;
  const target = state.history[state.history.length - popCount]!;
  return {
    board: target.prevBoard.slice(),
    turn: target.prevTurn,
    castling: { ...target.prevCastling },
    enPassant: target.prevEnPassant,
    history: state.history.slice(0, state.history.length - popCount),
    winner: null,
    inCheck: isChessInCheck(target.prevBoard, target.prevTurn),
  };
}

function evaluateChessBoard(board: ReadonlyArray<ChessPiece | null>, aiSide: ChessSide): number {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[idx(r, c)];
      if (!p) continue;
      let val = CHESS_VALUE[p.type];
      const centerBonus = 3.5 - Math.abs(c - 3.5) + (3.5 - Math.abs(r - 3.5));
      if (p.type === "P") {
        const adv = p.side === "white" ? 6 - r : r - 1;
        val += adv * 14 + (3.5 - Math.abs(c - 3.5)) * 4;
      } else if (p.type === "N" || p.type === "B") {
        val += centerBonus * 9;
      } else if (p.type === "Q") {
        val += centerBonus * 3;
      }
      score += p.side === aiSide ? val : -val;
    }
  }
  return score;
}

export function chooseChessAiMove(
  state: ChessState,
  difficulty: CompanionBoardGameDifficulty = "normal",
): ChessMove | null {
  if (state.winner) return null;
  const aiSide = state.turn;
  const moves = getLegalChessMoves(state);
  if (moves.length === 0) return null;

  const order = (list: ChessMove[]) =>
    list.sort((a, b) => {
      const va = (a.captured ? CHESS_VALUE[a.captured.type] : 0) + (a.promotion ? 800 : 0);
      const vb = (b.captured ? CHESS_VALUE[b.captured.type] : 0) + (b.promotion ? 800 : 0);
      return vb - va;
    });

  order(moves);
  const depth = difficulty === "casual" ? 1 : difficulty === "sharp" ? 3 : 2;
  const deadline = performance.now() + (difficulty === "sharp" ? 260 : 140);

  const search = (
    st: Pick<ChessState, "board" | "turn" | "castling" | "enPassant">,
    d: number,
    alpha: number,
    beta: number,
    maximizing: boolean,
  ): number => {
    if (d === 0 || performance.now() > deadline) {
      return evaluateChessBoard(st.board, aiSide);
    }
    const legal = order(getLegalChessMoves(st));
    if (legal.length === 0) {
      if (isChessInCheck(st.board, st.turn)) {
        return maximizing ? -50_000 - d * 100 : 50_000 + d * 100;
      }
      return 0; // Stalemate
    }

    if (maximizing) {
      let best = -Infinity;
      for (const mv of legal) {
        const nextBoard = applyRawMove(st.board, mv);
        const val = search(
          { board: nextBoard, turn: st.turn === "white" ? "black" : "white", castling: st.castling, enPassant: null },
          d - 1,
          alpha,
          beta,
          false,
        );
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (const mv of legal) {
        const nextBoard = applyRawMove(st.board, mv);
        const val = search(
          { board: nextBoard, turn: st.turn === "white" ? "black" : "white", castling: st.castling, enPassant: null },
          d - 1,
          alpha,
          beta,
          true,
        );
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (beta <= alpha) break;
      }
      return best;
    }
  };

  const scored = moves.map((mv) => {
    const nextBoard = applyRawMove(state.board, mv);
    const val = search(
      {
        board: nextBoard,
        turn: aiSide === "white" ? "black" : "white",
        castling: state.castling,
        enPassant: null,
      },
      depth - 1,
      -Infinity,
      Infinity,
      false,
    );
    return { move: mv, val };
  });
  scored.sort((a, b) => b.val - a.val);

  if (difficulty === "casual" && scored.length > 2) {
    const pool = scored.slice(0, 3);
    return pool[Math.floor(Math.random() * pool.length)]!.move;
  }
  return scored[0]!.move;
}
