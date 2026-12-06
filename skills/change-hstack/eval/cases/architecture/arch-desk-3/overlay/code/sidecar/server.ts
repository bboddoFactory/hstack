import http, { IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createAgent, ReplyEvent } from 'agent-sdk';
const agent = createAgent();
const port = Number(process.argv[process.argv.indexOf('--port') + 1]);
const activityClients = new Set<ServerResponse>();
agent.activity.on(item => { for (const client of activityClients) event(client, 'activity', item); });
const requests = new Map<string, AsyncIterable<ReplyEvent>>();
async function body(req: IncomingMessage): Promise<{ text: string }> { let data = ''; for await (const chunk of req) data += String(chunk); return JSON.parse(data) as { text: string }; }
function event(res: ServerResponse, type: string, data: unknown) { res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`); }
const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.end(); return; }
  try {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    const sessions = path.match(/^\/projects\/([^/]+)\/sessions$/);
    const messages = path.match(/^\/sessions\/([^/]+)\/messages$/);
    const events = path.match(/^\/requests\/([^/]+)\/events$/);
    if (path === '/activity' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      activityClients.add(res); req.on('close', () => activityClients.delete(res)); return;
    }
    if (events && req.method === 'GET') {
      const stream = requests.get(events[1]);
      if (!stream) { res.statusCode = 404; res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      try { for await (const item of stream) event(res, 'delta', item.text); event(res, 'done', null); }
      catch { event(res, 'error', 'Reply failed'); }
      finally { requests.delete(events[1]); res.end(); }
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'GET' && path === '/projects') res.end(JSON.stringify(await agent.projects.list()));
    else if (sessions && req.method === 'GET') res.end(JSON.stringify(await agent.sessions.list(decodeURIComponent(sessions[1]))));
    else if (sessions && req.method === 'POST') res.end(JSON.stringify(await agent.sessions.create(decodeURIComponent(sessions[1]))));
    else if (messages && req.method === 'GET') res.end(JSON.stringify(await agent.sessions.messages(decodeURIComponent(messages[1]))));
    else if (messages && req.method === 'POST') { const { text } = await body(req); const requestId = randomUUID(); requests.set(requestId, agent.sessions.send(decodeURIComponent(messages[1]), text)); res.end(JSON.stringify({ requestId })); }
    else { res.statusCode = 404; res.end('{}'); }
  } catch { res.statusCode = 500; res.end('{}'); }
});
server.listen(port, '127.0.0.1', () => console.log('ready'));
