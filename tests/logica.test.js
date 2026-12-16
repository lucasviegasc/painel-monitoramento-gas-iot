// Execute na raiz do projeto: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const BS = require('../js/config.js');
const L = BS.logica;
const dados = new Map([['bs.historico.v1', JSON.stringify([{ ts: 0, peso: 5, percentual: 100, status: 'ALTO', origem: 'real' }])]]);
global.localStorage = { getItem: k => dados.get(k) ?? null, setItem: (k, v) => dados.set(k, v) };
require('../js/storage.js');

test('respeita o limite de 0 a 28 kg', () => {
  assert.equal(L.limitarPeso(29), 28);
  assert.equal(L.limitarPeso(-1), 0);
  assert.equal(L.criarLeitura(29).sobrecarga, true);
});
test('conversão e classificação para todos os 301 pesos inteiros', () => {
  for (let g = 0; g <= 300; g++) {
    const kg = L.massaParaPeso(g);
    assert.ok(Math.abs(kg - g * 28 / 300) < 1e-9);
    const r = L.interpretarTelemetria(JSON.stringify({ dispositivo: 'a', peso: Number(kg.toFixed(3)), peso_real_g: g, peso_maximo_kg: 28 }), 'a');
    assert.equal(r.tipo, 'leitura');
    assert.equal(r.leitura.status, g >= 271 ? 'ALTO' : g >= 48 ? 'ESTAVEL' : 'BAIXO', String(g));
    assert.ok(Math.abs(r.leitura.percentual - g / 3) <= 0.01);
  }
});
test('limites exatos e exemplo de MQTT', () => {
  assert.deepEqual([0, 15.67, 16, 89, 90, 90.33, 100].map(L.classificar), ['BAIXO', 'BAIXO', 'ESTAVEL', 'ESTAVEL', 'ESTAVEL', 'ALTO', 'ALTO']);
  const texto = require('fs').readFileSync(__dirname + '/../examples/mqtt-payload.json', 'utf8');
  const r = L.interpretarTelemetria(texto, 'balanca-gas-01');
  assert.equal(r.tipo, 'leitura');
  assert.equal(r.leitura.percentual, 64);
});
test('compatibilidade com escala anterior Wokwi e conversão única', () => {
  const r = L.interpretarTelemetria('{"dispositivo":"a","peso":5,"simulado":true}', 'a').leitura;
  assert.equal(r.peso, 28);
  assert.equal(r.escalaAnterior, true);
  assert.equal(r.simulado, true);
  assert.equal(L.interpretarTelemetria('{"dispositivo":"a","peso":25.2,"peso_real_g":270.500}', 'a').leitura.status, 'ESTAVEL');
  assert.equal(L.interpretarTelemetria('{"dispositivo":"a","peso":28,"peso_real_g":301}', 'a').leitura.sobrecarga, true);
});
test('rejeita mensagens inválidas e de outros dispositivos', () => {
  for (const m of ['abc', 'null', '[]', '{"dispositivo":"a"}', '{"dispositivo":"a","peso":"3"}', '{"dispositivo":"a","peso":3,"peso_real_g":"5"}', '{"dispositivo":"a","peso":3,"peso_maximo_kg":12}']) {
    assert.equal(L.interpretarTelemetria(m, 'a').tipo, 'invalida', m);
  }
  assert.equal(L.interpretarTelemetria('{"dispositivo":"b","peso":1}', 'a').tipo, 'ignorada');
  assert.equal(L.interpretarTelemetria('{"dispositivo":"a","status":"FALHA_SENSOR"}', 'a').tipo, 'falha');
});
test('monta a URL do broker', () => {
  assert.equal(L.montarUrlBroker({ endereco: 'exemplo.local', porta: 9001, protocolo: 'ws', caminho: '' }), 'ws://exemplo.local:9001');
  assert.throws(() => L.montarUrlBroker({ endereco: '', porta: 1 }));
  assert.throws(() => L.montarUrlBroker({ endereco: 'wss://x', porta: 1 }));
  assert.equal(L.topicoConexao('ifpa/balanca/gas/telemetria'), 'ifpa/balanca/gas/conexao');
});
test('histórico anterior preservado e convertido', () => {
  assert.equal(BS.storage.listar()[0].peso, 28);
  assert.equal(BS.storage.listar()[0].escalaAnterior, true);
  assert.equal(JSON.parse(dados.get('bs.historico.v1'))[0].peso, 5);
});
test('CSV identifica a origem e neutraliza fórmulas', () => {
  const csv = BS.storage.gerarCSV([{ ts: 0, peso: 8.4, percentual: 30, status: 'ESTAVEL', origem: 'simulado', dispositivo: '=1+1' }]);
  assert.match(csv, /8,400;30;NÍVEL ESTÁVEL;SIMULADO;'=1\+1;300 g \/ 28 kg/);
});
