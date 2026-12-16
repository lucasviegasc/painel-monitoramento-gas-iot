/* Configurações gerais e regras de negócio da Balança Sinalizadora.
   Este arquivo também é usado pelos testes (Node.js). */
(function (global) {
  'use strict';

  const CONFIG = Object.freeze({
    PESO_MAXIMO_KG: 28,         // peso equivalente exibido, não medição de GLP
    MASSA_MAXIMA_G: 300,        // escala real da miniatura
    LIMITE_ALTO: 90,            // acima de 90% (271–300 g inteiros)
    LIMITE_BAIXO: 16,           // abaixo de 16% (0–47 g inteiros)
    INTERVALO_MS: 1000,         // intervalo de atualização
    DADOS_ANTIGOS_MS: 10000,    // sem leitura por 10 s -> dados desatualizados
    HISTORICO_MAXIMO: 3000,     // registros guardados no navegador
    HISTORICO_INTERVALO_MS: 5000,
    HISTORICO_VARIACAO_KG: 0.05,
    PONTOS_GRAFICO: 60,
    MQTT_PADRAO: Object.freeze({
      endereco: '',             // preencha na tela de configurações
      porta: 8884,
      protocolo: 'wss',
      caminho: '/mqtt',
      usuario: '',
      topico: 'ifpa/balanca/gas/telemetria',
      dispositivo: 'balanca-gas-01'
    })
  });

  const STATUS = Object.freeze({
    ALTO: { codigo: 'ALTO', rotulo: 'NÍVEL ALTO', descricao: 'Peso próximo da referência máxima.' },
    ESTAVEL: { codigo: 'ESTAVEL', rotulo: 'NÍVEL ESTÁVEL', descricao: 'Peso dentro da faixa intermediária.' },
    BAIXO: { codigo: 'BAIXO', rotulo: 'NÍVEL BAIXO', descricao: 'Atenção: nível baixo na miniatura.' }
  });

  function limitarPeso(kg) {
    return Math.min(CONFIG.PESO_MAXIMO_KG, Math.max(0, kg));
  }

  function calcularPercentual(kg) {
    return Math.round((limitarPeso(kg) / CONFIG.PESO_MAXIMO_KG) * 10000) / 100;
  }

  function classificar(percentual) {
    if (percentual > CONFIG.LIMITE_ALTO) return 'ALTO';
    if (percentual < CONFIG.LIMITE_BAIXO) return 'BAIXO';
    return 'ESTAVEL';
  }

  // Converte a massa da miniatura, arredondada ao grama, para a escala didática.
  function massaParaPeso(g) {
    const massa = Math.round(Math.min(CONFIG.MASSA_MAXIMA_G, Math.max(0, g)));
    return massa * CONFIG.PESO_MAXIMO_KG / CONFIG.MASSA_MAXIMA_G;
  }

  /* Monta uma leitura padronizada a partir do peso equivalente. */
  function criarLeitura(pesoBruto, extras) {
    const peso = Math.round(limitarPeso(pesoBruto) * 1000) / 1000;
    const percentual = calcularPercentual(pesoBruto);
    return Object.assign({
      peso: peso,
      percentual: percentual,
      status: classificar(percentual),
      sobrecarga: pesoBruto > CONFIG.PESO_MAXIMO_KG,
      abaixoDeZero: pesoBruto < -0.1,
      pesoMaximoKg: CONFIG.PESO_MAXIMO_KG
    }, extras);
  }

  /* Interpreta a mensagem JSON de telemetria.
     Retorna { tipo: 'leitura' | 'falha' | 'ignorada' | 'invalida', ... } */
  function interpretarTelemetria(texto, dispositivoEsperado) {
    let d;
    try { d = JSON.parse(texto); } catch (e) { return { tipo: 'invalida', motivo: 'A mensagem não é um JSON válido.' }; }
    if (!d || typeof d !== 'object' || Array.isArray(d)) return { tipo: 'invalida', motivo: 'Formato inesperado.' };
    if (typeof d.dispositivo !== 'string' || !d.dispositivo) return { tipo: 'invalida', motivo: 'Campo "dispositivo" ausente.' };
    if (dispositivoEsperado && d.dispositivo !== dispositivoEsperado) return { tipo: 'ignorada', dispositivo: d.dispositivo };
    if (d.status === 'FALHA_SENSOR') {
      return { tipo: 'falha', dispositivo: d.dispositivo, motivo: String(d.erro || 'Falha no HX711').slice(0, 120) };
    }
    if (typeof d.peso !== 'number' || !Number.isFinite(d.peso)) return { tipo: 'invalida', motivo: 'Campo "peso" ausente ou não numérico.' };
    if (d.unidade !== undefined && d.unidade !== 'kg') return { tipo: 'invalida', motivo: 'Unidade diferente de kg.' };
    // Firmware novo: peso_real_g é a massa física; peso é a equivalência em kg.
    // Mensagens antigas (inclusive Wokwi V1.2) não têm escala explícita: usam 0–5 kg.
    const temMassa = d.peso_real_g !== undefined;
    if (temMassa && !Number.isFinite(d.peso_real_g)) return { tipo: 'invalida', motivo: 'Campo "peso_real_g" inválido.' };
    if (d.peso_maximo_kg !== undefined && d.peso_maximo_kg !== 5 && d.peso_maximo_kg !== 28)
      return { tipo: 'invalida', motivo: 'Escala de peso desconhecida.' };
    const legado = !temMassa && d.peso_maximo_kg !== 28;
    const pesoEquivalente = legado ? d.peso * CONFIG.PESO_MAXIMO_KG / 5 : d.peso;
    const leitura = criarLeitura(pesoEquivalente, {
      pesoRealG: temMassa ? d.peso_real_g : null,
      escalaAnterior: legado,
      dispositivo: d.dispositivo.slice(0, 60),
      simulado: d.simulado === true,
      timestampSensor: typeof d.timestamp === 'string' ? d.timestamp.slice(0, 40) : null,
      sinalWifi: Number.isFinite(d.rssi) ? d.rssi : null,
      firmware: typeof d.firmware === 'string' ? d.firmware.slice(0, 20) : null
    });
    if (d.sobrecarga === true || (temMassa && d.peso_real_g > CONFIG.MASSA_MAXIMA_G)) leitura.sobrecarga = true;
    if (temMassa && d.peso_real_g < -1) leitura.abaixoDeZero = true;
    return { tipo: 'leitura', leitura: leitura };
  }

  function montarUrlBroker(c) {
    const endereco = String(c.endereco || '').trim();
    if (!endereco) throw new Error('Informe o endereço do broker.');
    if (/[\/\s:@?#]/.test(endereco.replace(/^\[[0-9a-fA-F:]+\]$/, 'ipv6'))) {
      throw new Error('Informe somente o nome ou IP do broker, sem "wss://", porta ou caminho.');
    }
    const porta = Number(c.porta);
    if (!Number.isInteger(porta) || porta < 1 || porta > 65535) throw new Error('Porta WebSocket inválida.');
    const protocolo = c.protocolo === 'ws' ? 'ws' : 'wss';
    let caminho = String(c.caminho || '').trim();
    if (caminho && caminho[0] !== '/') caminho = '/' + caminho;
    return protocolo + '://' + endereco + ':' + porta + caminho;
  }

  function topicoConexao(topicoTelemetria) {
    const partes = String(topicoTelemetria).split('/');
    partes[partes.length - 1] = 'conexao';
    return partes.join('/');
  }

  const BS = global.BS || (global.BS = {});
  BS.CONFIG = CONFIG;
  BS.STATUS = STATUS;
  BS.logica = { limitarPeso, calcularPercentual, classificar, massaParaPeso, criarLeitura, interpretarTelemetria, montarUrlBroker, topicoConexao };
  if (typeof module !== 'undefined' && module.exports) module.exports = BS;
})(typeof window !== 'undefined' ? window : globalThis);

