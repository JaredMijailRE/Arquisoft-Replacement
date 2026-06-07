const http = require('http');
const url = require('url');

let blackboardState = {
  text: "",
  language: null,
  sentiment: null,
  spamRisk: null,
  finalVerdict: null,
  status: "initial"
};

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

const server = http.createServer((req, res) => {
  setCorsHeaders(res);
  
  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  const parsedUrl = url.parse(req.url, true);
  const path = parsedUrl.pathname;

  console.log(`[Blackboard-DB] ${req.method} ${path}`);

  // GET /api/state - Retorna el estado de la pizarra
  if (path === '/api/state' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(blackboardState));
    return;
  }

  // POST /api/update - Actualiza una clave en la pizarra
  if (path === '/api/update' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
      try {
        const data = JSON.parse(body);
        if (data.key && data.key in blackboardState) {
          blackboardState[data.key] = data.value;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'success', state: blackboardState }));
        } else {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Clave inválida.' }));
        }
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'JSON malformado.' }));
      }
    });
    return;
  }

  // POST /api/reset - Reinicia el estado de la pizarra
  if (path === '/api/reset' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
      let text = '';
      try {
        if (body) {
          const data = JSON.parse(body);
          text = data.text || '';
        }
      } catch (e) {}

      blackboardState = {
        text: text,
        language: null,
        sentiment: null,
        spamRisk: null,
        finalVerdict: null,
        status: "initial"
      };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(blackboardState));
    });
    return;
  }

  // 404
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Ruta no encontrada.' }));
});

const PORT = 5000;
server.listen(PORT, () => {
  console.log(`Pizarra Central escuchando en el puerto ${PORT}`);
});
