import { WebSocketServer, WebSocket } from 'ws';
import { Server } from 'http';

export type WSEventType =
  | 'TIME_UPDATED'
  | 'TIMETABLE_UPDATED'
  | 'SESSION_STARTED'
  | 'SESSION_STATE_CHANGED'
  | 'SESSION_ACTIVE'
  | 'SESSION_PAUSED'
  | 'SESSION_CLOSED'
  | 'ATTENDANCE_MARKED'
  | 'ATTENDANCE_COUNTER_UPDATED'
  | 'ADMIN_OVERRIDE_STARTED'
  | 'ADMIN_OVERRIDE_EXTENDED'
  | 'ADMIN_OVERRIDE_CLOSED'
  | 'ESP32_STATUS_UPDATED'
  | 'DEVICE_STATUS'
  | 'CONNECTED'
  | 'PING'
  | 'PONG'
  | string;

export interface WSMessage {
  type: WSEventType;
  payload: any;
  timestamp: string;
}

let wss: WebSocketServer | null = null;
const clients = new Set<WebSocket>();

export function getConnectedClientCount(): number {
  return clients.size;
}

export function initWebSocketServer(server: Server): WebSocketServer {
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: WebSocket, req) => {
    clients.add(ws);

    // Send initial connection ack
    ws.send(JSON.stringify({
      type: 'CONNECTED',
      payload: { message: 'Connected to Smart Attendance local event stream' },
      timestamp: new Date().toISOString()
    }));

    ws.on('message', (message: string) => {
      try {
        const parsed = JSON.parse(message.toString());
        if (parsed.type === 'PING') {
          ws.send(JSON.stringify({ type: 'PONG', payload: {}, timestamp: new Date().toISOString() }));
        }
      } catch (err) {
        // Ignore unparseable messages
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
    });

    ws.on('error', () => {
      clients.delete(ws);
    });
  });

  return wss;
}

export function broadcastWS(type: WSMessage['type'], payload: any): void {
  if (!wss) return;
  const messageStr = JSON.stringify({
    type,
    payload,
    timestamp: new Date().toISOString()
  });

  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) {
      try {
        client.send(messageStr);
      } catch (err) {
        console.error('Error sending WS message:', err);
      }
    }
  }
}
