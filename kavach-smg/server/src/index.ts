import { createServer } from 'node:http';
import { app } from './app';
import { env } from './env';
import { startInactivePoller } from './jobs/inactivePoller';
import { initSocket } from './services/socket';

const server = createServer(app);
initSocket(server);
startInactivePoller();

server.listen(env.PORT, () => {
  console.log(`CheckMitra server listening on port ${env.PORT}`);
});
