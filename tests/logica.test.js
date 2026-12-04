// Execute na raiz do projeto:  node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const BS = require('../js/config.js');
require('../js/storage.js');
const L = BS.logica;

test('respeita o limite de 0 a 5 kg', () => {
  assert.strictEqual(L.limitarPeso(7), 5);
  assert.strictEqual(L.limitarPeso(-1), 0);
  assert.strictEqual(L.criarLeitura(6).sobrecarga, true);
});
test('calcula o percentual', () => {
  assert.strictEqual(L.calcularPercentual(3.2), 64);
  assert.strictEqual(L.calcularPercentual(5), 100);
});
test('classifica as faixas', () => {
  assert.deepStrictEqual([0, 15, 16, 89, 90, 100].map(L.classificar), ['BAIXO', 'BAIXO', 'ESTAVEL', 'ESTAVEL', 'ALTO', 'ALTO']);
});
test('interpreta o exemplo de payload', () => {
  const texto = require('fs').readFileSync(__dirname + '/../examples/mqtt-payload.json', 'utf8');
  const r = L.interpretarTelemetria(texto, 'balanca-gas-01');
  assert.strictEqual(r.tipo, 'leitura');
  assert.strictEqual(r.leitura.percentual, 64);
});
test('rejeita mensagens inválidas e de outros dispositivos', () => {
  for (const m of ['abc', 'null', '[]', '{"dispositivo":"a"}', '{"dispositivo":"a","peso":"3"}']) {
    assert.strictEqual(L.interpretarTelemetria(m, 'a').tipo, 'invalida', m);
  }
  assert.strictEqual(L.interpretarTelemetria('{"dispositivo":"b","peso":1}', 'a').tipo, 'ignorada');
  assert.strictEqual(L.interpretarTelemetria('{"dispositivo":"a","status":"FALHA_SENSOR"}', 'a').tipo, 'falha');
});
test('monta a URL do broker', () => {
  assert.strictEqual(L.montarUrlBroker({ endereco: 'exemplo.local', porta: 9001, protocolo: 'ws', caminho: '' }), 'ws://exemplo.local:9001');
  assert.throws(() => L.montarUrlBroker({ endereco: '', porta: 1 }));
  assert.throws(() => L.montarUrlBroker({ endereco: 'wss://x', porta: 1 }));
  assert.strictEqual(L.topicoConexao('ifpa/balanca/gas/telemetria'), 'ifpa/balanca/gas/conexao');
});
test('CSV identifica a origem e neutraliza fórmulas', () => {
  const csv = BS.storage.gerarCSV([{ ts: 0, peso: 1.5, percentual: 30, status: 'ESTAVEL', origem: 'simulado', dispositivo: '=1+1' }]);
  assert.match(csv, /1,500;30;NÍVEL ESTÁVEL;SIMULADO;'=1\+1/);
});
