import type { SyncedLyricLine } from "../../types/desktop";

/**
 * Known LRC credit / production metadata line prefixes commonly embedded in NetEase lyrics.
 * Used to keep the turntable's single-line whisper focused on actual sung lyrics while still
 * allowing full lyrics view to display them subtly.
 */
const LYRIC_CREDIT_PREFIX_RE =
  /^(?:作词|作詞|词|詞|作曲|曲|编曲|編曲|词曲|詞曲|制作人|製作人|制作|製作|监制|監製|统筹|統籌|策划|策劃|出品|发行|發行|营销|營銷|推广|推廣|文案|封面|视觉|視覺|混音|混音师|混音師|母带|母帶|母带工程|母帶工程|录音|錄音|录音室|錄音室|录音棚|錄音棚|录混|和声|和聲|和音|伴唱|配唱|人声|人聲|人声编辑|吉他|木吉他|电吉他|贝斯|貝斯|鼓|弦乐|弦樂|钢琴|鋼琴|键盘|鍵盤|大提琴|小提琴|管弦乐|管弦樂|箫|笛|古筝|二胡|唢呐|琵琶|演唱|原唱|翻唱|主唱|乐队|樂隊|版权|版權|词版权|曲版权|OP|SP|Lyricist|Lyrics|Composer|Composed|Arranger|Arranged|Producer|Produced|Mixing|Mixed|Mastering|Mastered|Recording|Recorded|Vocal|Vocals|Guitar|Bass|Drums|Piano|Strings|Written|Credit|Credits)(?:\s*[/／&＆]\s*[\u4e00-\u9fa5A-Za-z]+)*\s*(?:[:：]|by\b)/i;

const PURE_INSTRUMENTAL_TAG_RE = /^(?:纯音乐|純音樂|instrumental)[,，。.\s·\-—]*(?:请欣赏|請欣賞)?$/i;

export function isLyricCreditLine(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (LYRIC_CREDIT_PREFIX_RE.test(trimmed)) return true;
  if (PURE_INSTRUMENTAL_TAG_RE.test(trimmed)) return true;
  return false;
}

/**
 * Returns the active lyric line for the compact single-line turntable whisper,
 * suppressing intro production-credit lines (e.g. "编曲 : DIESI").
 */
export function pickDisplayLyricWhisper(
  lyrics: ReadonlyArray<SyncedLyricLine>,
  activeIndex: number,
): string {
  if (activeIndex < 0 || activeIndex >= lyrics.length) return "";
  const line = lyrics[activeIndex]?.text.trim() ?? "";
  if (!line || isLyricCreditLine(line)) return "";
  return line;
}

export const TONEARM_PARKED_DEG = -4;
export const TONEARM_OUTER_GROOVE_DEG = 12;
export const TONEARM_INNER_GROOVE_DEG = 29;

/**
 * Computes the articulated tonearm rotation angle in degrees:
 * - Parked cleanly on the armrest when paused (-4°)
 * - Tracks smoothly from outer vinyl groove (+12°) toward inner run-out groove (+29°)
 *   as playback progresses.
 */
export function computeTonearmAngle(
  isPlaying: boolean,
  currentTime: number,
  duration: number,
): number {
  if (!isPlaying) return TONEARM_PARKED_DEG;
  const ratio =
    Number.isFinite(duration) && duration > 0 && Number.isFinite(currentTime)
      ? Math.max(0, Math.min(1, currentTime / duration))
      : 0;
  const deg = TONEARM_OUTER_GROOVE_DEG + (TONEARM_INNER_GROOVE_DEG - TONEARM_OUTER_GROOVE_DEG) * ratio;
  return Math.round(deg * 100) / 100;
}

/** Formats a clamped 0–100 percentage string for custom CSS range track fills. */
export function formatSliderPercent(value: number, max: number): string {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return "0%";
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return `${pct.toFixed(2)}%`;
}
