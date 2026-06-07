const http = require('http');
const url = require('url');

class Semaphore {
  constructor(name, maxConcurrency) {
    this.name = name;
    this.max = maxConcurrency;
    this.activeList = []; // Almacena los tipos ('catalog' | 'payment') de peticiones activas
    this.queueList = [];  // Almacena los tipos de peticiones encoladas
    this.queue = [];      // Almacena los resolvers de promesas
  }

  /**
   * Intenta adquirir un hilo de ejecución para un tipo de petición específico.
   */
  acquire(type, res, queueLimit) {
    return new Promise((resolve) => {
      if (this.activeList.length < this.max) {
        this.activeList.push(type);
        resolve(true);
        return;
      }

      if (this.queueList.length < queueLimit) {
        this.queueList.push(type);
        
        // Encolar el resolver de la promesa
        this.queue.push((success) => {
          if (success) {
            // Remover de la cola de tipos y pasar a activos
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

  /**
   * Libera un hilo ocupado por una petición del tipo especificado y avanza la cola.
   */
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

// Estado del Servidor
let serverMode = 'no-bulkhead';

// Inicialización de Semáforos Reales
const sharedSemaphore = new Semaphore('Pool Compartido', 5);
const catalogSemaphore = new Semaphore('Mamparo Catálogo', 3);
const paymentSemaphore = new Semaphore('Mamparo Pagos', 2);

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

  console.log(`[HTTP] ${req.method} ${path} - Modo: ${serverMode}`);

  // Endpoint de Catálogo (Rápido: 200ms)
  if (path === '/api/catalog') {
    const sem = (serverMode === 'no-bulkhead') ? sharedSemaphore : catalogSemaphore;
    const limit = 5; // Límite cola catálogo
    
    const acquired = await sem.acquire('catalog', res, limit);
    if (!acquired) return; // Rechazado por 503

    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'success', type: 'catalog', message: 'Catálogo cargado correctamente.' }));
      sem.release('catalog');
    }, 200);
    return;
  }

  // Endpoint de Pagos (Lento: 3000ms)
  if (path === '/api/payment') {
    const sem = (serverMode === 'no-bulkhead') ? sharedSemaphore : paymentSemaphore;
    const limit = (serverMode === 'no-bulkhead') ? 5 : 3; // Límite cola pagos
    
    const acquired = await sem.acquire('payment', res, limit);
    if (!acquired) return;

    setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'success', type: 'payment', message: 'Pago procesado exitosamente.' }));
      sem.release('payment');
    }, 3000);
    return;
  }

  // Endpoint de Estado (Polling de UI)
  if (path === '/api/status' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      mode: serverMode,
      shared: {
        activeList: sharedSemaphore.activeList,
        queueList: sharedSemaphore.queueList,
        max: sharedSemaphore.max,
        maxQueue: 5
      },
      catalog: {
        activeList: catalogSemaphore.activeList,
        queueList: catalogSemaphore.queueList,
        max: catalogSemaphore.max,
        maxQueue: 5
      },
      payment: {
        activeList: paymentSemaphore.activeList,
        queueList: paymentSemaphore.queueList,
        max: paymentSemaphore.max,
        maxQueue: 3
      }
    }));
    return;
  }

  // Endpoint para configurar el modo de arquitectura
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

  // Endpoint para reiniciar semáforos
  if (path === '/api/reset' && req.method === 'POST') {
    sharedSemaphore.reset();
    catalogSemaphore.reset();
    paymentSemaphore.reset();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'success' }));
    return;
  }

  // Ruta por defecto: 404 Not Found
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Endpoint no encontrado.' }));
});

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`===================================================`);
  console.log(` Servidor de Simulación de Mamparos (Bulkhead)      `);
  console.log(` Iniciado en: http://localhost:${PORT}             `);
  console.log(`===================================================`);
});
