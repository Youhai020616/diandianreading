export interface CloudAccount {
  id: string;
  email: string;
  aiInvited: boolean;
}
export interface AccountProviders {
  browser: boolean;
  email: boolean;
}
export type AccountWebSection = "account" | "devices" | "wallet";

export interface AccountBridge {
  current(): Promise<CloudAccount | null>;
  providers(): Promise<AccountProviders>;
  openWeb(section?: AccountWebSection): Promise<void>;
  canRemember(): Promise<boolean>;
  browser(remember: boolean): Promise<{ user: CloudAccount; saved: boolean }>;
  cancelBrowser(): Promise<void>;
  code(email: string): Promise<{ canRemember: boolean }>;
  verify(email: string, code: string, remember: boolean): Promise<{ user: CloudAccount; saved: boolean }>;
  logout(): Promise<boolean>;
  onChange(callback: () => void): () => void;
}
