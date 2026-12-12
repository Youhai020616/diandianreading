export interface Balance {
  availableMilliBeans: string;
  heldMilliBeans: string;
}

export interface OfficialEntry {
  id: string;
  kind: "grant" | "redeem" | "hold" | "charge" | "release" | "reversal";
  sourceId: string;
  transactionId: string;
  bucket: "gift" | "paid";
  availableDelta: string;
  heldDelta: string;
  createdAt: string;
}

export interface OfficialModel {
  id: string;
  label: string;
  priceVersion: string;
  maxMilliBeans: string;
  inputMilliBeans: string;
  outputMilliBeans: string;
  demo: boolean;
  enabled: boolean;
}

export interface OfficialRun {
  runId: string;
  status: "open" | "closing" | "reconciling" | "settled";
  modelId: string;
  priceVersion: string;
  heldMilliBeans: string;
  chargedMilliBeans: string | null;
  releasedMilliBeans: string | null;
  calls: Array<{ callId: string; status: string; inputTokens: string | null; outputTokens: string | null }>;
}

export interface OfficialAsk {
  accountId: string;
  clientTurnId: string;
  question: string;
  modelId: string;
  priceVersion: string;
  maxMilliBeans: string;
}

export interface OfficialBridge {
  wallet(
    accountId: string,
    cursor?: string | null,
  ): Promise<Balance & { entries: OfficialEntry[]; nextCursor: string | null }>;
  redeem(accountId: string, code: string): Promise<Balance>;
  models(accountId: string): Promise<Balance & { aiInvited: boolean; models: OfficialModel[] }>;
  run(accountId: string, runId: string): Promise<OfficialRun>;
  ask(input: OfficialAsk): Promise<{ run: OfficialRun; warning?: string }>;
  stop(clientTurnId: string): Promise<void>;
  onDelta(callback: (delta: { clientTurnId: string; text: string }) => void): () => void;
}
