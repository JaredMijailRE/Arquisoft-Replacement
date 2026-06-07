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

  console.log(`[KS-Sentiment] ${req.method} ${path}`);

  if (path === '/analyze' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', async () => {
      try {
        const data = JSON.parse(body);
        const text = (data.text || '').toLowerCase();
        const language = data.language;

        if (!language) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Se requiere el idioma (language).' }));
          return;
        }

        // Simular retardo de procesamiento de 1.2 segundos
        await new Promise(resolve => setTimeout(resolve, 1200));

        let score = 0;
        if (language === "Español") {
          const positiveWords = ["excelente", "gran", "maravilloso", "feliz", "amor", "bueno", "alegría", "espectacular", "buena", "bien"];
          const negativeWords = ["malo", "terrible", "triste", "odio", "horrible", "fallo", "problema", "peor", "mal"];
          positiveWords.forEach(w => { if (text.includes(w)) score++; });
          negativeWords.forEach(w => { if (text.includes(w)) score--; });
        } else { // Inglés
          const positiveWords = ["excellent", "great", "wonderful", "happy", "love", "good", "joy", "spectacular", "nice", "well"];
          const negativeWords = ["bad", "terrible", "sad", "hate", "horrible", "fail", "problem", "worst", "ill"];
          positiveWords.forEach(w => { if (text.includes(w)) score++; });
          negativeWords.forEach(w => { if (text.includes(w)) score--; });
        }

        let sentiment = "Neutro";
        if (score > 0) sentiment = "Positivo";
        if (score < 0) sentiment = "Negativo";

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ sentiment }));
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

const PORT = 5002;
server.listen(PORT, () => {
  console.log(`KS Sentiment Analyzer escuchando en el puerto ${PORT}`);
});
