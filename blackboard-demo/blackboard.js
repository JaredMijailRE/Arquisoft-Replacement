/**
 * Implementación del Cliente del Patrón Pizarra (Blackboard)
 * 
 * Se conecta a través de peticiones HTTP fetch() reales a la Pizarra Central (puerto 5000)
 * y a los microservicios de las Fuentes de Conocimiento (puertos 5001-5004) corriendo en Docker.
 */

class Blackboard {
  constructor(baseUrl = 'http://localhost:5000') {
    this.baseUrl = baseUrl;
    this.data = {
      text: "",
      language: null,
      sentiment: null,
      spamRisk: null,
      finalVerdict: null,
      status: "initial"
    };
    this.listeners = [];
    this.connected = false;
    this.startPolling();
  }

  startPolling() {
    this.poll();
    this.pollingInterval = setInterval(() => this.poll(), 150);
  }

  stopPolling() {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
    }
  }

  async poll() {
    try {
      const res = await fetch(`${this.baseUrl}/api/state`);
      if (!res.ok) throw new Error('Servidor Pizarra desconectado.');
      const state = await res.json();
      
      const changed = JSON.stringify(state) !== JSON.stringify(this.data) || !this.connected;
      this.data = state;

      if (!this.connected) {
        this.connected = true;
        if (typeof window.onServerStatus === 'function') {
          window.onServerStatus(true);
        }
      }

      if (changed) {
        this.notify();
      }
    } catch (err) {
      if (this.connected) {
        this.connected = false;
        if (typeof window.onServerStatus === 'function') {
          window.onServerStatus(false);
        }
      }
    }
  }

  onChange(listener) {
    this.listeners.push(listener);
    // Disparar inmediatamente con datos actuales
    listener(this.data);
  }

  notify() {
    this.listeners.forEach(fn => fn(this.data));
  }

  async update(key, value) {
    try {
      const res = await fetch(`${this.baseUrl}/api/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, value })
      });
      if (res.ok) {
        const data = await res.json();
        this.data = data.state;
        this.notify();
      }
    } catch (err) {
      console.error('Error al actualizar pizarra remota:', err);
    }
  }

  async reset(text = "") {
    try {
      const res = await fetch(`${this.baseUrl}/api/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text })
      });
      if (res.ok) {
        const data = await res.json();
        this.data = data;
        this.notify();
      }
    } catch (err) {
      console.error('Error al reiniciar pizarra remota:', err);
    }
  }
}

class KnowledgeSource {
  constructor(name, description, serviceUrl) {
    this.name = name;
    this.description = description;
    this.serviceUrl = serviceUrl;
  }

  canContribute(blackboard) {
    throw new Error("canContribute() debe ser implementado.");
  }

  async contribute(blackboard) {
    throw new Error("contribute() debe ser implementado.");
  }
}

// 1. Fuente de Conocimiento: Detector de Idioma (Docker puerto 5001)
class LanguageDetectorKS extends KnowledgeSource {
  constructor() {
    super("LanguageDetectorKS", "Detecta si el texto está en Español o Inglés.", "http://localhost:5001");
  }

  canContribute(blackboard) {
    return blackboard.data.language === null && blackboard.data.text.trim() !== "";
  }

  async contribute(blackboard) {
    const res = await fetch(`${this.serviceUrl}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: blackboard.data.text })
    });
    if (!res.ok) throw new Error('Fallo en el microservicio ks-language');
    const data = await res.json();
    await blackboard.update("language", data.language);
  }
}

// 2. Fuente de Conocimiento: Analizador de Sentimientos (Docker puerto 5002)
class SentimentAnalyzerKS extends KnowledgeSource {
  constructor() {
    super("SentimentAnalyzerKS", "Analiza el tono del mensaje (positivo o negativo) según el idioma.", "http://localhost:5002");
  }

  canContribute(blackboard) {
    return blackboard.data.language !== null && blackboard.data.sentiment === null;
  }

  async contribute(blackboard) {
    const res = await fetch(`${this.serviceUrl}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        text: blackboard.data.text,
        language: blackboard.data.language
      })
    });
    if (!res.ok) throw new Error('Fallo en el microservicio ks-sentiment');
    const data = await res.json();
    await blackboard.update("sentiment", data.sentiment);
  }
}

// 3. Fuente de Conocimiento: Detector de Spam (Docker puerto 5003)
class SpamDetectorKS extends KnowledgeSource {
  constructor() {
    super("SpamDetectorKS", "Inspecciona el texto para identificar enlaces sospechosos o spam.", "http://localhost:5003");
  }

  canContribute(blackboard) {
    return blackboard.data.spamRisk === null && blackboard.data.text.trim() !== "";
  }

  async contribute(blackboard) {
    const res = await fetch(`${this.serviceUrl}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: blackboard.data.text })
    });
    if (!res.ok) throw new Error('Fallo en el microservicio ks-spam');
    const data = await res.json();
    await blackboard.update("spamRisk", data.spamRisk);
  }
}

// 4. Fuente de Conocimiento: Generador de Veredicto (Docker puerto 5004)
class VerdictKS extends KnowledgeSource {
  constructor() {
    super("VerdictKS", "Consolida las métricas y publica un dictamen definitivo.", "http://localhost:5004");
  }

  canContribute(blackboard) {
    return blackboard.data.language !== null &&
           blackboard.data.sentiment !== null &&
           blackboard.data.spamRisk !== null &&
           blackboard.data.finalVerdict === null;
  }

  async contribute(blackboard) {
    const res = await fetch(`${this.serviceUrl}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        language: blackboard.data.language,
        sentiment: blackboard.data.sentiment,
        spamRisk: blackboard.data.spamRisk
      })
    });
    if (!res.ok) throw new Error('Fallo en el microservicio ks-verdict');
    const data = await res.json();
    await blackboard.update("finalVerdict", data.finalVerdict);
    await blackboard.update("status", "completed");
  }
}

// Componente de Control (Control Shell)
class ControlShell {
  constructor(blackboard, sources) {
    this.blackboard = blackboard;
    this.sources = sources;
    this.logCallback = null;
    this.running = false;
  }

  onLog(callback) {
    this.logCallback = callback;
  }

  log(message) {
    if (this.logCallback) {
      this.logCallback(message);
    }
  }

  getEnabledContributors() {
    return this.sources.filter(source => source.canContribute(this.blackboard));
  }

  async step() {
    const enabledKS = this.getEnabledContributors();
    if (enabledKS.length === 0) {
      this.log("Control Shell: Ninguna fuente de conocimiento puede contribuir en este estado.");
      if (this.blackboard.data.finalVerdict === null) {
        await this.blackboard.update("status", "completed");
        await this.blackboard.update("finalVerdict", "INCONCLUSO - No se pudo converger a una solución.");
      }
      return false;
    }

    const names = enabledKS.map(ks => `'${ks.name}'`).join(", ");
    this.log(`Control Shell: Habilitando fuentes en paralelo: ${names}.`);

    enabledKS.forEach(ks => {
      if (typeof window.onKSActive === 'function') {
        window.onKSActive(ks.name);
      }
    });

    await Promise.all(enabledKS.map(async (ks) => {
      try {
        await ks.contribute(this.blackboard);
        this.log(`Control Shell: '${ks.name}' completó su ejecución.`);
      } catch (err) {
        this.log(`Control Shell: ERROR en '${ks.name}': ${err.message}`);
      } finally {
        if (typeof window.onKSInactive === 'function') {
          window.onKSInactive(ks.name);
        }
      }
    }));

    return true;
  }

  async runAll() {
    if (this.running) return;
    this.running = true;
    await this.blackboard.update("status", "running");
    this.log("Control Shell: Iniciando ciclo de ejecución colaborativa (Blackboard)...");

    let active = true;
    while (active) {
      await new Promise(resolve => setTimeout(resolve, 300));
      active = await this.step();
    }

    this.running = false;
    this.log("Control Shell: Ciclo finalizado. Estado estable alcanzado.");
  }
}

// Exportar para el navegador
window.Blackboard = Blackboard;
window.LanguageDetectorKS = LanguageDetectorKS;
window.SentimentAnalyzerKS = SentimentAnalyzerKS;
window.SpamDetectorKS = SpamDetectorKS;
window.VerdictKS = VerdictKS;
window.ControlShell = ControlShell;
