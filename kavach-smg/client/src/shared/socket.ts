import { io, type Socket } from 'socket.io-client';
import { API_BASE } from './api';

const reconnectListeners = new Set<() => void>();
let hasConnectedOnce = false;

function createSocketInstance(token = ''): Socket {
  const options = {
    auth: { token },
    autoConnect: false,
  };
  const s = API_BASE ? io(API_BASE, options) : io(options);

  s.on('connect', () => {
    if (hasConnectedOnce) {
      for (const cb of reconnectListeners) cb();
    }
    hasConnectedOnce = true;
  });

  s.io.on('reconnect', () => {
    for (const cb of reconnectListeners) cb();
  });

  return s;
}

export const socket: Socket = createSocketInstance();

export function connectSocket(token: string): Socket {
  hasConnectedOnce = false;
  socket.auth = { token };
  if (socket.connected) {
    socket.disconnect();
  }
  socket.connect();
  return socket;
}

export function disconnectSocket(): void {
  hasConnectedOnce = false;
  if (socket.connected) {
    socket.disconnect();
  }
}

export function onSocketReconnect(listener: () => void): () => void {
  reconnectListeners.add(listener);
  return () => {
    reconnectListeners.delete(listener);
  };
}

export function getSocket(): Socket {
  return socket;
}
