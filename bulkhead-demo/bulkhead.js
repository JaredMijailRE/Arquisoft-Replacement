/**
 * Cliente HTTP para el Simulador del Patrón Mamparo (Bulkhead)
 * 
 * Este script se comunica vía HTTP fetch() real con el servidor backend local (localhost:3000)
 * para realizar stress tests de concurrencia y medir tiempos de respuesta verdaderos.
 */

class BulkheadClient {
  constructor(baseUrl = 'http://localhost:3000') {
    this.baseUrl = baseUrl;
    this.stats = {
      catalog: { sent: 0, success: 0, rejected: 0, totalLatency: 0 },
      payment: { sent: 0, success: 0, rejected: 0, totalLatency: 0 }
    };
    this.connected = false;
    this.onLogCallback = null;
    this.onUpdateCallback = null;
    this.pollingInterval = null;
    this.pollingInProgress = false;
  }

  onLog(callback) {
    this.onLogCallback = callback;
  }

  onUpdate(callback) {
    this.onUpdateCallback = callback;
  }

  log(msg, type = 'info') {
    if (this.onLogCallback) {
      this.onLogCallback(msg, type);
    }
  }

  start() {
    this.pollStatus();
    // Realizar polling periódico cada 150ms para graficar hilos activos del servidor
    this.pollingInterval = setInterval(() => this.pollStatus(), 150);
  }

  stop() {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
    }
  }

  /**
   * Consulta el estado en tiempo real de los semáforos del servidor backend.
   */
  async pollStatus() {
    if (this.pollingInProgress) return;
    this.pollingInProgress = true;
    try {
      const res = await fetch(`${this.baseUrl}/api/status?_cb=${Date.now()}`, { cache: 'no-cache' });
      if (!res.ok) throw new Error('Error al obtener estado');
      const statusData = await res.json();
      
      if (!this.connected) {
        this.connected = true;
        this.log('Cliente: Conexión establecida con el servidor backend real.', 'system');
      }

      if (this.onUpdateCallback) {
        this.onUpdateCallback({
          connected: true,
          mode: statusData.mode,
          shared: statusData.shared,
          catalog: statusData.catalog,
          payment: statusData.payment,
          stats: this.stats
        });
      }
    } catch (err) {
      if (this.connected) {
        this.connected = false;
        this.log('ERROR: Servidor backend desconectado. Ejecute \'node server.js\' en la terminal.', 'error');
      }
      if (this.onUpdateCallback) {
        this.onUpdateCallback({
          connected: false,
          stats: this.stats
        });
      }
    } finally {
      this.pollingInProgress = false;
    }
  }

  /**
   * Modifica la configuración de arquitectura en el servidor.
   */
  async setMode(mode) {
    try {
      const res = await fetch(`${this.baseUrl}/api/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode })
      });
      if (res.ok) {
        const data = await res.json();
        this.log(`Servidor: Cambiado a modo '${data.mode === 'with-bulkhead' ? 'CON BULKHEAD' : 'SIN BULKHEAD'}'.`, 'system');
        this.pollStatus();
      }
    } catch (err) {
      this.log('ERROR: No se pudo enviar el cambio de modo al servidor.', 'error');
    }
  }

  /**
   * Limpia las estadísticas del cliente y los semáforos del servidor.
   */
  async reset() {
    try {
      await fetch(`${this.baseUrl}/api/reset`, { method: 'POST' });
      this.stats = {
        catalog: { sent: 0, success: 0, rejected: 0, totalLatency: 0 },
        payment: { sent: 0, success: 0, rejected: 0, totalLatency: 0 }
      };
      this.log('Cliente: Historial local y pools de servidor reiniciados.', 'system');
      this.pollStatus();
    } catch (err) {
      this.log('ERROR: No se pudo reiniciar el servidor.', 'error');
    }
  }

  /**
   * Envía una petición real de catálogo (Carga rápida: 200ms)
   */
  async sendCatalogRequest() {
    const type = 'catalog';
    this.stats[type].sent++;
    const startTime = Date.now();
    const id = ++BulkheadClient.reqCounter;

    this.log(`[HTTP GET] Enviando consulta de Catálogo (Req #${id})...`, 'info');

    try {
      const res = await fetch(`${this.baseUrl}/api/catalog?_cb=${Date.now()}_${id}`, { cache: 'no-cache' });
      const latency = Date.now() - startTime;
      this.stats[type].totalLatency += latency;

      if (res.status === 200) {
        this.stats[type].success++;
        this.log(`Petición #${id} (/api/catalog) exitosa en ${latency}ms (200 OK).`, 'success');
      } else if (res.status === 503) {
        this.stats[type].rejected++;
        const data = await res.json();
        this.log(`Petición #${id} (/api/catalog) RECHAZADA en ${latency}ms: ${data.error}`, 'error');
      } else {
        this.stats[type].rejected++;
        this.log(`Petición #${id} (/api/catalog) falló con código HTTP ${res.status}.`, 'error');
      }
    } catch (err) {
      this.stats[type].rejected++;
      this.log(`Petición #${id} (/api/catalog) falló por error de red/servidor caído.`, 'error');
    }
  }

  /**
   * Envía una petición real de pago (Carga lenta: 3000ms)
   */
  async sendPaymentRequest() {
    const type = 'payment';
    this.stats[type].sent++;
    const startTime = Date.now();
    const id = ++BulkheadClient.reqCounter;

    this.log(`[HTTP GET] Enviando Procesar Pago Lento (Req #${id})...`, 'info');

    try {
      const res = await fetch(`${this.baseUrl}/api/payment?_cb=${Date.now()}_${id}`, { cache: 'no-cache' });
      const latency = Date.now() - startTime;
      this.stats[type].totalLatency += latency;

      if (res.status === 200) {
        this.stats[type].success++;
        this.log(`Petición #${id} (/api/payment) exitosa en ${latency}ms (200 OK).`, 'success');
      } else if (res.status === 503) {
        this.stats[type].rejected++;
        const data = await res.json();
        this.log(`Petición #${id} (/api/payment) RECHAZADA en ${latency}ms: ${data.error}`, 'error');
      } else {
        this.stats[type].rejected++;
        this.log(`Petición #${id} (/api/payment) falló con código HTTP ${res.status}.`, 'error');
      }
    } catch (err) {
      this.stats[type].rejected++;
      this.log(`Petición #${id} (/api/payment) falló por error de red/servidor caído.`, 'error');
    }
  }
}

BulkheadClient.reqCounter = 0;
// Exportar para el navegador
window.BulkheadClient = BulkheadClient;
