import { io, type Socket } from 'socket.io-client';

export const socket: Socket = io({
  autoConnect: false,
});

export function connectSocket(token: string): Socket {
  socket.auth = { token };
  if (socket.connected) {
    socket.disconnect();
  }
  socket.connect();
  return socket;
}

export function disconnectSocket(): void {
  if (socket.connected) {
    socket.disconnect();
  }
}

export function getSocket(): Socket {
  return socket;
}
