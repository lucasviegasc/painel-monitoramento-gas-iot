/* Modo demonstração: gera dados SIMULADOS no próprio navegador. */
(function (global) {
  'use strict';
  const BS = global.BS || (global.BS = {});
  const INICIAL = BS.CONFIG.PESO_MAXIMO_KG * 0.64;
  const PASSO = BS.CONFIG.PESO_MAXIMO_KG * 0.016;   // kg por segundo nas simulações de subida e descida
  let peso = INICIAL, direcao = 'parado', pausado = false, temporizador = null;
  let aoLer = function () {}, aoMudar = function () {};

  function estado() { return { peso, direcao, pausado }; }
  function emitir() {
    aoLer(BS.logica.criarLeitura(peso, { dispositivo: 'simulador', simulado: true }));
  }
  function passo() {
    if (pausado) return;
    if (direcao !== 'parado') {
      peso = BS.logica.limitarPeso(peso + (direcao === 'subindo' ? PASSO : -PASSO));
      peso = Math.round(peso * 1000) / 1000;
      if (peso === 0 || peso === BS.CONFIG.PESO_MAXIMO_KG) direcao = 'parado';
      aoMudar(estado());
    }
    emitir();
  }

  BS.simulacao = {
    iniciar(leitor, observador) {
      aoLer = leitor; aoMudar = observador || aoMudar;
      this.parar(); pausado = false;
      temporizador = global.setInterval(passo, BS.CONFIG.INTERVALO_MS);
      aoMudar(estado()); emitir();
    },
    parar() { if (temporizador) global.clearInterval(temporizador); temporizador = null; },
    definirPeso(kg) {
      if (!Number.isFinite(kg)) return;
      peso = BS.logica.limitarPeso(kg); direcao = 'parado';
      aoMudar(estado()); emitir();   // ajuste manual vale mesmo em pausa
    },
    definirDirecao(d) { direcao = d; if (d !== 'parado') pausado = false; aoMudar(estado()); },
    alternarPausa() { pausado = !pausado; aoMudar(estado()); if (!pausado) emitir(); },
    reiniciar() { peso = INICIAL; direcao = 'parado'; pausado = false; aoMudar(estado()); emitir(); },
    estado
  };
})(window);

