const http = require('http');
const url = require('url');

const server = http.createServer((req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const path = parsedUrl.pathname;

  console.log(`[Payment-Backend] ${req.method} ${path}`);

  if (path === '/api/payment' && req.method === 'GET') {
    // Retardo artificial de 3000ms para simular procesamiento lento en la pasarela externa
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ 
        status: 'success', 
        message: 'Respuesta del servicio de pago: Transacción procesada correctamente.' 
      }));
    }, 3000);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Endpoint no encontrado.' }));
});

const PORT = 3002;
server.listen(PORT, () => {
  console.log(`Servicio Backend de Pago escuchando en el puerto ${PORT}`);
});
