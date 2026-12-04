/* Alertas gerados a partir das condições observadas pelo sistema. */
(function (global) {
  'use strict';
  const BS = global.BS || (global.BS = {});
  let eventos = BS.storage.lerAlertas();
  // Alertas que ficaram abertos em uma sessão anterior são encerrados.
  eventos.forEach(e => { if (e.ativo) { e.ativo = false; e.nota = 'Sessão encerrada'; } });
  let aoMudar = function () {};

  function salvar() {
    eventos = eventos.slice(0, 100);
    BS.storage.gravarAlertas(eventos);
    aoMudar();
  }
  const ativo = chave => eventos.find(e => e.ativo && e.chave === chave);

  function abrir(chave, severidade, titulo, mensagem, origem) {
    if (ativo(chave)) return false;
    eventos.unshift({ chave, severidade, titulo, mensagem, origem, ts: Date.now(), ativo: true });
    salvar();
    return true;
  }
  function resolver(chave) {
    const e = ativo(chave);
    if (!e) return false;
    e.ativo = false; e.resolvidoEm = Date.now(); salvar();
    return true;
  }
  /* Registro pontual (ex.: conexão recuperada). */
  function informar(titulo, mensagem, origem) {
    eventos.unshift({ chave: 'info', severidade: 'ok', titulo, mensagem, origem, ts: Date.now(), ativo: false });
    salvar();
  }
  function encerrarTodos(nota) {
    eventos.forEach(e => { if (e.ativo) { e.ativo = false; e.nota = nota; } });
    salvar();
  }

  BS.alertas = {
    abrir, resolver, informar, encerrarTodos, ativo,
    todos: () => eventos.slice(),
    ativos: () => eventos.filter(e => e.ativo),
    limpar: () => { eventos = eventos.filter(e => e.ativo); salvar(); },
    observar: fn => { aoMudar = fn; }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = BS;
})(typeof window !== 'undefined' ? window : globalThis);
