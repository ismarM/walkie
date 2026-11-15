import { installShutdown } from './shutdown';
import { createApp } from './app';
const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535.');
const server = createApp().listen(port, '0.0.0.0', () => console.log(`Walkie API listening on port ${port} (${process.env.NODE_ENV ?? 'development'})`));

installShutdown(server);
