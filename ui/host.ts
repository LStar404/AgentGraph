declare global {
  interface Window {
    agentGraphApp?: {
      platform: string;
      monitor: boolean;
      id: string;
      error: string;
      api: (route: string, body?: unknown) => Promise<any>;
      resize: (height: number) => void;
    };
  }
}
export const host = window.agentGraphApp;
const memory = new Map<string, string>();
export const prefs = host
  ? {
      getItem: (k: string) => memory.get(k),
      setItem: (k: string, v: string) => memory.set(k, v),
    }
  : window.localStorage;
export function selectProject(id: string) {
  if (!host) return;
  host.id = id;
  host.error = "";
  window.dispatchEvent(new Event("host-project"));
}
