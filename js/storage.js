/* Armazenamento local (localStorage): histórico, alertas e preferências. */
(function (global) {
  'use strict';
  const BS = global.BS || (global.BS = {});
  const CHAVES = { historico: 'bs.historico.v2-28kg', alertas: 'bs.alertas.v1', mqtt: 'bs.mqtt.v1', modo: 'bs.modo.v1' };
  const memoria = {};   // usado se o navegador bloquear o localStorage

  function ler(chave, padrao) {
    try {
      const bruto = global.localStorage.getItem(chave);
      return bruto === null ? (chave in memoria ? memoria[chave] : padrao) : JSON.parse(bruto);
    } catch (e) { return chave in memoria ? memoria[chave] : padrao; }
  }
  function gravar(chave, valor) {
    memoria[chave] = valor;
    try { global.localStorage.setItem(chave, JSON.stringify(valor)); return true; }
    catch (e) { return false; }
  }

  let historico = ler(CHAVES.historico, null);
  if (historico === null) {
    // Preserva a chave v1 original como cópia. Mostra os registros convertidos e identificados.
    const anterior = ler('bs.historico.v1', []);
    historico = Array.isArray(anterior) ? anterior.filter(r => r && Number.isFinite(r.peso)).map(r =>
      Object.assign({}, r, BS.logica.criarLeitura(r.peso * BS.CONFIG.PESO_MAXIMO_KG / 5), { escalaAnterior: true })
    ) : [];
    gravar(CHAVES.historico, historico);
  }
  if (!Array.isArray(historico)) historico = [];

  /* Evita gravar um registro por segundo: grava quando o status muda,
     quando o peso varia o suficiente ou após o intervalo mínimo. */
  function deveRegistrar(anterior, nova) {
    if (!anterior) return true;
    return anterior.status !== nova.status ||
      Math.abs(anterior.peso - nova.peso) >= BS.CONFIG.HISTORICO_VARIACAO_KG - 1e-9 ||
      nova.ts - anterior.ts >= BS.CONFIG.HISTORICO_INTERVALO_MS;
  }

  function ultimoDaOrigem(origem) {
    for (let i = historico.length - 1; i >= 0; i--) if (historico[i].origem === origem) return historico[i];
    return null;
  }

  function registrar(leitura) {
    if (!deveRegistrar(ultimoDaOrigem(leitura.origem), leitura)) return false;
    historico.push({
      ts: leitura.ts, peso: leitura.peso, percentual: leitura.percentual,
      status: leitura.status, origem: leitura.origem, dispositivo: leitura.dispositivo,
      escalaAnterior: !!leitura.escalaAnterior
    });
    if (historico.length > BS.CONFIG.HISTORICO_MAXIMO) historico = historico.slice(-BS.CONFIG.HISTORICO_MAXIMO);
    gravar(CHAVES.historico, historico);
    return true;
  }

  function listar(origem) {
    return !origem || origem === 'todos' ? historico.slice() : historico.filter(r => r.origem === origem);
  }

  function limpar(origem) {
    historico = !origem || origem === 'todos' ? [] : historico.filter(r => r.origem !== origem);
    gravar(CHAVES.historico, historico);
  }

  function celula(valor) {
    let t = String(valor);
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;            // impede fórmulas em planilhas
    return /[";\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }
  const dois = n => String(n).padStart(2, '0');

  /* CSV no padrão brasileiro: separador ";" e vírgula decimal. */
  function gerarCSV(registros) {
    const linhas = [['Data', 'Hora', 'Peso equivalente (kg)', 'Percentual (%)', 'Status', 'Origem', 'Dispositivo', 'Escala']];
    registros.forEach(r => {
      const d = new Date(r.ts);
      linhas.push([
        dois(d.getDate()) + '/' + dois(d.getMonth() + 1) + '/' + d.getFullYear(),
        dois(d.getHours()) + ':' + dois(d.getMinutes()) + ':' + dois(d.getSeconds()),
        r.peso.toFixed(3).replace('.', ','), String(r.percentual).replace('.', ','),
        BS.STATUS[r.status] ? BS.STATUS[r.status].rotulo : r.status,
        r.origem === 'simulado' ? 'SIMULADO' : 'REAL (MQTT)', r.dispositivo || '', r.escalaAnterior ? 'Anterior (0–5 kg) convertida' : '300 g / 28 kg'
      ]);
    });
    return '﻿' + linhas.map(l => l.map(celula).join(';')).join('\r\n') + '\r\n';
  }

  /* A senha MQTT fica apenas na sessão (some ao fechar o navegador). */
  function lerMqtt() {
    const c = Object.assign({}, BS.CONFIG.MQTT_PADRAO, ler(CHAVES.mqtt, {}));
    try { c.senha = global.sessionStorage.getItem('bs.senha') || ''; } catch (e) { c.senha = ''; }
    return c;
  }
  function gravarMqtt(c) {
    const copia = Object.assign({}, c);
    delete copia.senha;
    gravar(CHAVES.mqtt, copia);
    try { global.sessionStorage.setItem('bs.senha', c.senha || ''); } catch (e) { /* sem sessão */ }
  }

  BS.storage = {
    registrar, listar, limpar, gerarCSV, deveRegistrar, lerMqtt, gravarMqtt,
    lerModo: () => ler(CHAVES.modo, 'demo') === 'mqtt' ? 'mqtt' : 'demo',
    gravarModo: m => gravar(CHAVES.modo, m),
    lerAlertas: () => { const a = ler(CHAVES.alertas, []); return Array.isArray(a) ? a : []; },
    gravarAlertas: a => gravar(CHAVES.alertas, a)
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = BS;
})(typeof window !== 'undefined' ? window : globalThis);

