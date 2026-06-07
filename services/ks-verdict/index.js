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

  console.log(`[KS-Verdict] ${req.method} ${path}`);

  if (path === '/analyze' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', async () => {
      try {
        const data = JSON.parse(body);
        const { language, sentiment, spamRisk } = data;

        if (!language || !sentiment || !spamRisk) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Se requieren language, sentiment y spamRisk.' }));
          return;
        }

        // Simular retardo de procesamiento de 1.2 segundos
        await new Promise(resolve => setTimeout(resolve, 1200));

        let decision = "APROBADO";
        let explanation = "";

        if (spamRisk === "Alto") {
          decision = "RECHAZADO";
          explanation = "El contenido contiene múltiples elementos de spam o enlaces sospechosos.";
        } else if (spamRisk === "Medio") {
          decision = "REVISIÓN MANUAL";
          explanation = "Se detectó riesgo moderado de spam; requiere validación por un moderador.";
        } else if (sentiment === "Negativo") {
          decision = "APROBADO (ALERTA DE TONO)";
          explanation = "El mensaje es seguro (no es spam), pero tiene un tono marcadamente negativo o agresivo.";
        } else {
          decision = "APROBADO";
          explanation = "Publicación segura. Tono del mensaje neutral o positivo.";
        }

        const finalVerdict = `[${decision}] Idioma: ${language} | Sentimiento: ${sentiment} | Riesgo Spam: ${spamRisk}. Motivo: ${explanation}`;

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ finalVerdict }));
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

const PORT = 5004;
server.listen(PORT, () => {
  console.log(`KS Verdict Generator escuchando en el puerto ${PORT}`);
});
