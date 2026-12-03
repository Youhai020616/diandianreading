import type { CompanionBoardGameDifficulty } from "../../../../types/desktop";

export const GOMOKU_SIZE = 15;
export type GomokuCell = 0 | 1 | 2; // 0 empty, 1 black (user), 2 white (companion)

export interface GomokuMove {
  row: number;
  col: number;
  player: 1 | 2;
}

export interface GomokuState {
  board: GomokuCell[];
  turn: 1 | 2;
  history: GomokuMove[];
  winner: 0 | 1 | 2 | "draw";
  winLine: Array<[number, number]>;
}

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

export function createGomokuState(): GomokuState {
  return {
    board: new Array<GomokuCell>(GOMOKU_SIZE * GOMOKU_SIZE).fill(0),
    turn: 1,
    history: [],
    winner: 0,
    winLine: [],
  };
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < GOMOKU_SIZE && c >= 0 && c < GOMOKU_SIZE;
}

function idx(r: number, c: number): number {
  return r * GOMOKU_SIZE + c;
}

export function findGomokuWinLine(
  board: readonly GomokuCell[],
  row: number,
  col: number,
  player: 1 | 2,
): Array<[number, number]> {
  for (const [dr, dc] of DIRS) {
    const line: Array<[number, number]> = [[row, col]];
    for (let step = 1; step < 5; step++) {
      const nr = row + dr * step;
      const nc = col + dc * step;
      if (!inBounds(nr, nc) || board[idx(nr, nc)] !== player) break;
      line.push([nr, nc]);
    }
    for (let step = 1; step < 5; step++) {
      const nr = row - dr * step;
      const nc = col - dc * step;
      if (!inBounds(nr, nc) || board[idx(nr, nc)] !== player) break;
      line.unshift([nr, nc]);
    }
    if (line.length >= 5) {
      return line.slice(0, 5);
    }
  }
  return [];
}

export function applyGomokuMove(state: GomokuState, row: number, col: number): GomokuState | null {
  if (state.winner !== 0) return null;
  if (!inBounds(row, col)) return null;
  const i = idx(row, col);
  if (state.board[i] !== 0) return null;

  const board = state.board.slice();
  const player = state.turn;
  board[i] = player;
  const history = [...state.history, { row, col, player }];
  const winLine = findGomokuWinLine(board, row, col, player);
  let winner: GomokuState["winner"] = 0;
  if (winLine.length >= 5) {
    winner = player;
  } else if (history.length >= GOMOKU_SIZE * GOMOKU_SIZE) {
    winner = "draw";
  }

  return {
    board,
    turn: player === 1 ? 2 : 1,
    history,
    winner,
    winLine,
  };
}

export function undoGomokuPair(state: GomokuState): GomokuState {
  if (state.history.length === 0) return state;
  const stepsToPop = state.turn === 1 && state.history.length >= 2 ? 2 : 1;
  const nextHistory = state.history.slice(0, state.history.length - stepsToPop);
  const board = new Array<GomokuCell>(GOMOKU_SIZE * GOMOKU_SIZE).fill(0);
  for (const mv of nextHistory) {
    board[idx(mv.row, mv.col)] = mv.player;
  }
  const nextTurn: 1 | 2 = nextHistory.length % 2 === 0 ? 1 : 2;
  return {
    board,
    turn: nextTurn,
    history: nextHistory,
    winner: 0,
    winLine: [],
  };
}

function scoreLinePattern(count: number, openEnds: number): number {
  if (count >= 5) return 1_000_000;
  if (count === 4) return openEnds === 2 ? 120_000 : openEnds === 1 ? 18_000 : 0;
  if (count === 3) return openEnds === 2 ? 14_000 : openEnds === 1 ? 1_600 : 0;
  if (count === 2) return openEnds === 2 ? 900 : openEnds === 1 ? 140 : 0;
  if (count === 1 && openEnds === 2) return 24;
  return 0;
}

function evaluateSpotForPlayer(
  board: readonly GomokuCell[],
  row: number,
  col: number,
  player: 1 | 2,
): number {
  let total = 0;
  let openThrees = 0;
  let fours = 0;

  for (const [dr, dc] of DIRS) {
    let count = 1;
    let openEnds = 0;

    let r = row + dr;
    let c = col + dc;
    while (inBounds(r, c) && board[idx(r, c)] === player) {
      count++;
      r += dr;
      c += dc;
    }
    if (inBounds(r, c) && board[idx(r, c)] === 0) openEnds++;

    r = row - dr;
    c = col - dc;
    while (inBounds(r, c) && board[idx(r, c)] === player) {
      count++;
      r -= dr;
      c -= dc;
    }
    if (inBounds(r, c) && board[idx(r, c)] === 0) openEnds++;

    if (count === 4 && openEnds >= 1) fours++;
    if (count === 3 && openEnds === 2) openThrees++;
    total += scoreLinePattern(count, openEnds);
  }

  // Double-threat combos (double open-three or four-three fork)
  if (fours >= 2 || (fours >= 1 && openThrees >= 1)) total += 95_000;
  else if (openThrees >= 2) total += 55_000;

  const centerDist = Math.abs(row - 7) + Math.abs(col - 7);
  total += Math.max(0, 14 - centerDist) * 3;
  return total;
}

function collectCandidates(board: readonly GomokuCell[]): Array<[number, number]> {
  const seen = new Uint8Array(GOMOKU_SIZE * GOMOKU_SIZE);
  const candidates: Array<[number, number]> = [];
  let hasStone = false;

  for (let r = 0; r < GOMOKU_SIZE; r++) {
    for (let c = 0; c < GOMOKU_SIZE; c++) {
      if (board[idx(r, c)] === 0) continue;
      hasStone = true;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const ni = idx(nr, nc);
          if (board[ni] === 0 && !seen[ni]) {
            seen[ni] = 1;
            candidates.push([nr, nc]);
          }
        }
      }
    }
  }

  if (!hasStone) {
    return [[7, 7]];
  }
  return candidates;
}

function evaluateBoardHeuristic(board: readonly GomokuCell[], aiPlayer: 1 | 2): number {
  const humanPlayer: 1 | 2 = aiPlayer === 2 ? 1 : 2;
  let score = 0;
  for (let r = 0; r < GOMOKU_SIZE; r++) {
    for (let c = 0; c < GOMOKU_SIZE; c++) {
      const cell = board[idx(r, c)];
      if (cell === 0) continue;
      // Only scan each run from its starting stone along the 4 forward directions
      for (const [dr, dc] of DIRS) {
        const pr = r - dr;
        const pc = c - dc;
        if (inBounds(pr, pc) && board[idx(pr, pc)] === cell) continue;
        let len = 0;
        let nr = r;
        let nc = c;
        while (inBounds(nr, nc) && board[idx(nr, nc)] === cell) {
          len++;
          nr += dr;
          nc += dc;
        }
        let openEnds = 0;
        if (inBounds(pr, pc) && board[idx(pr, pc)] === 0) openEnds++;
        if (inBounds(nr, nc) && board[idx(nr, nc)] === 0) openEnds++;
        const pts = scoreLinePattern(len, openEnds);
        score += cell === aiPlayer ? pts : -pts * 1.12;
      }
    }
  }
  return score;
}

export function chooseGomokuAiMove(
  state: GomokuState,
  difficulty: CompanionBoardGameDifficulty = "normal",
): { row: number; col: number; note?: "win" | "block" | "fork" } | null {
  if (state.winner !== 0) return null;
  const aiPlayer = state.turn;
  const oppPlayer: 1 | 2 = aiPlayer === 2 ? 1 : 2;
  const candidates = collectCandidates(state.board);
  if (candidates.length === 0) return null;
  if (state.history.length === 0) return { row: 7, col: 7 };

  const scored = candidates.map(([r, c]) => {
    const atk = evaluateSpotForPlayer(state.board, r, c, aiPlayer);
    const def = evaluateSpotForPlayer(state.board, r, c, oppPlayer);
    return {
      row: r,
      col: c,
      atk,
      def,
      combined: atk * 1.08 + def * 1.0,
    };
  });
  scored.sort((a, b) => b.combined - a.combined);

  // Instant tactical wins and must-block defenses
  const winMove = scored.find((s) => s.atk >= 1_000_000);
  if (winMove) return { row: winMove.row, col: winMove.col, note: "win" };
  const blockWin = scored.find((s) => s.def >= 1_000_000);
  if (blockWin) return { row: blockWin.row, col: blockWin.col, note: "block" };

  if (difficulty === "casual") {
    const topPool = scored.slice(0, Math.min(3, scored.length));
    const picked = topPool[Math.floor(Math.random() * topPool.length)] ?? scored[0]!;
    return {
      row: picked.row,
      col: picked.col,
      note: picked.def >= 14_000 ? "block" : picked.atk >= 50_000 ? "fork" : undefined,
    };
  }

  const maxBranch = difficulty === "sharp" ? 10 : 7;
  const depth = difficulty === "sharp" ? 2 : 1;
  const topCandidates = scored.slice(0, maxBranch);
  const workBoard = state.board.slice();

  const minimax = (
    d: number,
    alpha: number,
    beta: number,
    maximizing: boolean,
  ): number => {
    if (d === 0) {
      return evaluateBoardHeuristic(workBoard, aiPlayer);
    }
    const turnPlayer = maximizing ? aiPlayer : oppPlayer;
    const opp = maximizing ? oppPlayer : aiPlayer;
    const cands = collectCandidates(workBoard)
      .map(([r, c]) => ({
        r,
        c,
        s:
          evaluateSpotForPlayer(workBoard, r, c, turnPlayer) * 1.05 +
          evaluateSpotForPlayer(workBoard, r, c, opp),
      }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 7);

    if (maximizing) {
      let best = -Infinity;
      for (const cand of cands) {
        workBoard[idx(cand.r, cand.c)] = aiPlayer;
        const isWin = findGomokuWinLine(workBoard, cand.r, cand.c, aiPlayer).length >= 5;
        const val = isWin ? 9_000_000 + d * 1000 : minimax(d - 1, alpha, beta, false);
        workBoard[idx(cand.r, cand.c)] = 0;
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (const cand of cands) {
        workBoard[idx(cand.r, cand.c)] = oppPlayer;
        const isWin = findGomokuWinLine(workBoard, cand.r, cand.c, oppPlayer).length >= 5;
        const val = isWin ? -9_000_000 - d * 1000 : minimax(d - 1, alpha, beta, true);
        workBoard[idx(cand.r, cand.c)] = 0;
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (beta <= alpha) break;
      }
      return best;
    }
  };

  let bestMove = topCandidates[0]!;
  let bestVal = -Infinity;
  for (const cand of topCandidates) {
    workBoard[idx(cand.row, cand.col)] = aiPlayer;
    const val = minimax(depth, -Infinity, Infinity, false);
    workBoard[idx(cand.row, cand.col)] = 0;
    if (val > bestVal) {
      bestVal = val;
      bestMove = cand;
    }
  }

  return {
    row: bestMove.row,
    col: bestMove.col,
    note: bestMove.def >= 14_000 ? "block" : bestMove.atk >= 50_000 ? "fork" : undefined,
  };
}
