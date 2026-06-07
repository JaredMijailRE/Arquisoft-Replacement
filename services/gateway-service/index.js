const http = require('http');
const url = require('url');

class Semaphore {
  constructor(name, maxConcurrency) {
    this.name = name;
    this.max = maxConcurrency;
    this.activeList = []; // Almacena tipos ('catalog' | 'payment')
    this.queueList = [];  // Almacena tipos
    this.queue = [];      // Almacena resolvers de promesas
  }

  acquire(type, res, queueLimit) {
    return new Promise((resolve) => {
      if (this.activeList.length < this.max) {
        this.activeList.push(type);
        resolve(true);
        return;
      }

      if (this.queueList.length < queueLimit) {
        this.queueList.push(type);
        
        this.queue.push((success) => {
          if (success) {
            const idx = this.queueList.indexOf(type);
            if (idx > -1) this.queueList.splice(idx, 1);
            this.activeList.push(type);
            resolve(true);
          } else {
            const idx = this.queueList.indexOf(type);
            if (idx > -1) this.queueList.splice(idx, 1);
            resolve(false);
          }
        });
      } else {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ 
          error: `503 Service Unavailable: El mamparo '${this.name}' y su cola están saturados.` 
        }));
        resolve(false);
      }
    });
  }

  release(type) {
    const idx = this.activeList.indexOf(type);
    if (idx > -1) {
      this.activeList.splice(idx, 1);
    }
    
    if (this.queue.length > 0) {
      const nextResolve = this.queue.shift();
      nextResolve(true);
    }
  }

  reset() {
    this.queue.forEach(resolve => resolve(false));
    this.queue = [];
    this.queueList = [];
    this.activeList = [];
  }
}

// Configuración de Arquitectura en el Gateway
let serverMode = 'no-bulkhead';

// Semáforos Reales
const sharedSemaphore = new Semaphore('Pool Compartido', 2);
const catalogSemaphore = new Semaphore('Mamparo Catálogo', 1);
const paymentSemaphore = new Semaphore('Mamparo Pagos', 1);

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  const parsedUrl = url.parse(req.url, true);
  const path = parsedUrl.pathname;

  console.log(`[Gateway] ${req.method} ${path} - Modo: ${serverMode}`);

  // Redirigir a Catálogo Backend
  if (path === '/api/catalog') {
    const sem = (serverMode === 'no-bulkhead') ? sharedSemaphore : catalogSemaphore;
    const limit = 2;
    
    const acquired = await sem.acquire('catalog', res, limit);
    if (!acquired) return; // Rechazado por 503

    // Realizar proxy HTTP real al microservicio catalog-service dentro de Docker Compose
    const proxyReq = http.get('http://catalog-service:3001/api/catalog', (proxyRes) => {
      res.writeHead(proxyRes.statusCode, proxyRes.headers);
      proxyRes.pipe(res);
      sem.release('catalog');
    });

    proxyReq.on('error', (err) => {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `502 Bad Gateway: Conexión fallida al catalog-service. ${err.message}` }));
      sem.release('catalog');
    });
    return;
  }

  // Redirigir a Pago Backend
  if (path === '/api/payment') {
    const sem = (serverMode === 'no-bulkhead') ? sharedSemaphore : paymentSemaphore;
    const limit = (serverMode === 'no-bulkhead') ? 2 : 1;
    
    const acquired = await sem.acquire('payment', res, limit);
    if (!acquired) return;

    // Realizar proxy HTTP real al microservicio payment-service dentro de Docker Compose
    const proxyReq = http.get('http://payment-service:3002/api/payment', (proxyRes) => {
      res.writeHead(proxyRes.statusCode, proxyRes.headers);
      proxyRes.pipe(res);
      sem.release('payment');
    });

    proxyReq.on('error', (err) => {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `502 Bad Gateway: Conexión fallida al payment-service. ${err.message}` }));
      sem.release('payment');
    });
    return;
  }

  // GET /api/status - Consulta estado para la UI
  if (path === '/api/status' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      mode: serverMode,
      shared: {
        activeList: sharedSemaphore.activeList,
        queueList: sharedSemaphore.queueList,
        max: sharedSemaphore.max,
        maxQueue: 2
      },
      catalog: {
        activeList: catalogSemaphore.activeList,
        queueList: catalogSemaphore.queueList,
        max: catalogSemaphore.max,
        maxQueue: 2
      },
      payment: {
        activeList: paymentSemaphore.activeList,
        queueList: paymentSemaphore.queueList,
        max: paymentSemaphore.max,
        maxQueue: 1
      }
    }));
    return;
  }

  // POST /api/config - Cambiar modo
  if (path === '/api/config' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', () => {
      try {
        const data = JSON.parse(body);
        if (data.mode === 'no-bulkhead' || data.mode === 'with-bulkhead') {
          serverMode = data.mode;
          sharedSemaphore.reset();
          catalogSemaphore.reset();
          paymentSemaphore.reset();
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'success', mode: serverMode }));
        } else {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Modo inválido.' }));
        }
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'JSON malformado.' }));
      }
    });
    return;
  }

  // POST /api/reset - Reiniciar pools
  if (path === '/api/reset' && req.method === 'POST') {
    sharedSemaphore.reset();
    catalogSemaphore.reset();
    paymentSemaphore.reset();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'success' }));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Endpoint no encontrado.' }));
});

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`Gateway Proxy escuchando en el puerto ${PORT}`);
});
