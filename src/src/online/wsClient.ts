import { ClientWsMessage, ServerWsMessage } from './netTypes';

type MessageListener = (msg: ServerWsMessage) => void;
type StatusListener = (status: 'disconnected' | 'connecting' | 'connected') => void;

export class OnlineWsClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<MessageListener>();
  private statusListeners = new Set<StatusListener>();
  private status: 'disconnected' | 'connecting' | 'connected' = 'disconnected';
  private queue: ClientWsMessage[] = [];
  private pingTimer: number | null = null;

  public getStatus() {
    return this.status;
  }

  public onMessage(cb: MessageListener): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  public onStatus(cb: StatusListener): () => void {
    this.statusListeners.add(cb);
    cb(this.status);
    return () => this.statusListeners.delete(cb);
  }

  private setStatus(next: 'disconnected' | 'connecting' | 'connected') {
    this.status = next;
    for (const cb of this.statusListeners) cb(next);
  }

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.setStatus('connecting');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.setStatus('connected');
      while (this.queue.length > 0 && ws.readyState === WebSocket.OPEN) {
        const next = this.queue.shift()!;
        ws.send(JSON.stringify(next));
      }
      if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 20000);
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      try {
        const parsed = JSON.parse(ev.data) as ServerWsMessage;
        for (const cb of this.listeners) cb(parsed);
      } catch {
        // ignore malformed frames
      }
    };

    ws.onclose = () => {
      if (this.ws === ws) {
        this.ws = null;
        if (this.pingTimer !== null) {
          window.clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.setStatus('disconnected');
      }
    };

    ws.onerror = () => {
      // onclose fires right after
    };
  }

  public send(msg: ClientWsMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    } else if (msg.type === 'auth' || msg.type === 'lobby:create' || msg.type === 'lobby:join' || msg.type === 'lobby:quickmatch') {
      this.queue.push(msg);
      this.connect();
    }
  }

  public disconnect(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.queue = [];
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      ws.close();
    }
    this.setStatus('disconnected');
  }
}

export const wsClient = new OnlineWsClient();
