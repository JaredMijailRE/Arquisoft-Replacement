const http = require('http');
const url = require('url');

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

  console.log(`[KS-Spam] ${req.method} ${path}`);

  if (path === '/analyze' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', async () => {
      try {
        const data = JSON.parse(body);
        const text = (data.text || '').toLowerCase();

        // Simular retardo de procesamiento de 1.2 segundos
        await new Promise(resolve => setTimeout(resolve, 1200));

        const spamPatterns = [
          "gratis", "ganaste", "premio", "clic aquí", "click aquí", 
          "free", "won", "prize", "click here", "money", "dinero",
          "compre ahora", "buy now", "oferta", "offer", "http://", "https://", "www."
        ];

        let matches = 0;
        spamPatterns.forEach(pattern => {
          if (text.includes(pattern)) {
            matches++;
          }
        });

        let spamRisk = "Bajo";
        if (matches >= 3) {
          spamRisk = "Alto";
        } else if (matches >= 1) {
          spamRisk = "Medio";
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ spamRisk }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'JSON malformado o error interno.' }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Ruta no encontrada.' }));
});

const PORT = 5003;
server.listen(PORT, () => {
  console.log(`KS Spam Detector escuchando en el puerto ${PORT}`);
});
