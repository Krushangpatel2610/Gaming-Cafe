import { useEffect, useRef } from "react";
import { getStoredToken } from "../api/client";
import type { ApiPeripheralDevice, ApiPeripheralEvent } from "../api/types";

export interface PeripheralChangedPayload {
  event: ApiPeripheralEvent;
  systemId: string;
  systemName: string;
  stationNumber: number;
  peripherals: ApiPeripheralDevice[];
}

export interface PeripheralsSyncedPayload {
  systemId: string;
  peripherals: ApiPeripheralDevice[];
}

interface UseStoreLiveOptions {
  storeId: string | null | undefined;
  enabled?: boolean;
  onPeripheralChanged?: (payload: PeripheralChangedPayload) => void;
  onPeripheralsSynced?: (payload: PeripheralsSyncedPayload) => void;
}

function buildLiveWsUrl(storeId: string, token: string): string {
  const rawBase: string = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";
  const base = rawBase.replace(/\/+$/, "");
  const wsBase = base.startsWith("https://")
    ? `wss://${base.slice(8)}`
    : base.startsWith("http://")
      ? `ws://${base.slice(7)}`
      : base;
  return `${wsBase}/ws/stores/${storeId}/live?token=${encodeURIComponent(token)}`;
}

export function useStoreLive({
  storeId,
  enabled = true,
  onPeripheralChanged,
  onPeripheralsSynced,
}: UseStoreLiveOptions) {
  const handlersRef = useRef({ onPeripheralChanged, onPeripheralsSynced });
  handlersRef.current = { onPeripheralChanged, onPeripheralsSynced };

  useEffect(() => {
    if (!enabled || !storeId) return;
    const token = getStoredToken();
    if (!token) return;

    let closed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      if (closed) return;
      const latestToken = getStoredToken() || token;
      const url = buildLiveWsUrl(storeId, latestToken);

      try {
        ws = new WebSocket(url);
      } catch {
        reconnectTimer = setTimeout(connect, 5000);
        return;
      }

      ws.onopen = () => {
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, 25000);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as {
            event?: string;
            data?: unknown;
          };
          if (msg.event === "system.peripheral_changed" && msg.data) {
            handlersRef.current.onPeripheralChanged?.(msg.data as PeripheralChangedPayload);
          } else if (msg.event === "system.peripherals_synced" && msg.data) {
            handlersRef.current.onPeripheralsSynced?.(msg.data as PeripheralsSyncedPayload);
          }
        } catch {
          // ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!closed) {
          reconnectTimer = setTimeout(connect, 4000);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      ws?.close();
    };
  }, [storeId, enabled]);
}
