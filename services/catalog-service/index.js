const http = require('http');
const url = require('url');

const server = http.createServer((req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const path = parsedUrl.pathname;

  console.log(`[Catalog-Backend] ${req.method} ${path}`);

  if (path === '/api/catalog' && req.method === 'GET') {
    // Retardo artificial de 200ms para simular acceso a base de datos de catálogo
    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ 
        status: 'success', 
        message: 'Respuesta del servicio de catálogo: Datos de productos devueltos correctamente.' 
      }));
    }, 200);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Endpoint no encontrado.' }));
});

const PORT = 3001;
server.listen(PORT, () => {
  console.log(`Servicio Backend de Catálogo escuchando en el puerto ${PORT}`);
});
