/* Comunicação MQTT sobre WebSocket (usa a biblioteca MQTT.js). */
(function (global) {
  'use strict';
  const BS = global.BS || (global.BS = {});
  let cliente = null;

  function desconectar() {
    if (cliente) {
      cliente.removeAllListeners();
      cliente.on('error', function () {});
      cliente.end(true);
      cliente = null;
    }
  }

  /* eventos: aoEstado(estado, detalhe), aoTelemetria(resultado), aoDispositivo('online'|'offline') */
  function conectar(config, eventos) {
    desconectar();
    if (!global.mqtt) throw new Error('Biblioteca MQTT.js não carregada.');
    const url = BS.logica.montarUrlBroker(config);
    if (global.location && global.location.protocol === 'https:' && url.startsWith('ws://')) {
      throw new Error('Páginas HTTPS (como o GitHub Pages) exigem conexão segura: use wss://.');
    }
    const topico = String(config.topico || '').trim();
    if (!topico || /[#+]/.test(topico)) throw new Error('Informe o tópico de telemetria completo, sem curingas.');
    const conexao = BS.logica.topicoConexao(topico);

    eventos.aoEstado('conectando');
    cliente = global.mqtt.connect(url, {
      clientId: 'painel-balanca-' + Math.random().toString(16).slice(2, 10),
      username: config.usuario || undefined,
      password: config.usuario && config.senha ? config.senha : undefined,
      clean: true, reconnectPeriod: 3000, connectTimeout: 8000
    });

    cliente.on('connect', () => {
      cliente.subscribe([topico, conexao], { qos: 0 }, (erro, concedidos) => {
        if (erro || (concedidos || []).some(g => g.qos === 128)) {
          eventos.aoEstado('erro', 'O broker recusou a inscrição no tópico.');
        } else eventos.aoEstado('conectado');
      });
    });
    cliente.on('reconnect', () => eventos.aoEstado('reconectando'));
    cliente.on('close', () => eventos.aoEstado('desconectado'));
    cliente.on('error', e => eventos.aoEstado('erro', e && e.message));
    cliente.on('message', (t, carga, pacote) => {
      const texto = carga.toString();
      if (t === conexao) {
        let valor = texto.trim();
        try {
          const j = JSON.parse(valor);
          if (j.dispositivo && config.dispositivo && j.dispositivo !== config.dispositivo) return;
          valor = j.conexao;
        } catch (e) { /* texto simples */ }
        if (valor === 'online' || valor === 'offline') eventos.aoDispositivo(valor);
      } else if (t === topico) {
        // Telemetria retida é antiga: não deve aparecer como leitura atual.
        if (pacote && pacote.retain) return;
        eventos.aoTelemetria(BS.logica.interpretarTelemetria(texto, config.dispositivo));
      }
    });
  }

  BS.mqttCliente = { conectar, desconectar };
})(window);
