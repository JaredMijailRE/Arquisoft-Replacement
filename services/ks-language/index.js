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

  console.log(`[KS-Language] ${req.method} ${path}`);

  if (path === '/analyze' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', async () => {
      try {
        const data = JSON.parse(body);
        const text = (data.text || '').toLowerCase();

        // Simular retardo de red/procesamiento de 1.2 segundos
        await new Promise(resolve => setTimeout(resolve, 1200));

        const spanishKeywords = ["hola", "buenos", "días", "gratis", "ganaste", "premio", "clic", "amor", "feliz", "malo", "terrible", "excelente", "gran", "este", "un", "con", "para"];
        const englishKeywords = ["hello", "good", "morning", "free", "won", "prize", "click", "love", "happy", "bad", "terrible", "excellent", "great", "this", "a", "with", "for"];

        let esCount = 0;
        let enCount = 0;

        spanishKeywords.forEach(w => {
          const regex = new RegExp(`\\b${w}\\b`, 'g');
          const matches = text.match(regex);
          if (matches) esCount += matches.length;
        });

        englishKeywords.forEach(w => {
          const regex = new RegExp(`\\b${w}\\b`, 'g');
          const matches = text.match(regex);
          if (matches) enCount += matches.length;
        });

        const language = (enCount > esCount) ? "Inglés" : "Español";

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ language }));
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

const PORT = 5001;
server.listen(PORT, () => {
  console.log(`KS Language Detector escuchando en el puerto ${PORT}`);
});
