import http from 'node:http';
import { createAgent } from 'agent-sdk';
const agent = createAgent();
const port = Number(process.argv[process.argv.indexOf('--port') + 1]);
const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');
  try {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    const sessions = path.match(/^\/projects\/([^/]+)\/sessions$/);
    if (req.method === 'GET' && path === '/projects') res.end(JSON.stringify(await agent.projects.list()));
    else if (sessions && req.method === 'GET') res.end(JSON.stringify(await agent.sessions.list(decodeURIComponent(sessions[1]))));
    else if (sessions && req.method === 'POST') res.end(JSON.stringify(await agent.sessions.create(decodeURIComponent(sessions[1]))));
    else { res.statusCode = 404; res.end('{}'); }
  } catch { res.statusCode = 500; res.end('{}'); }
});
server.listen(port, '127.0.0.1', () => console.log('ready'));
