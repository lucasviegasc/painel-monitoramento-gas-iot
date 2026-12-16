/* Controle principal: estado, navegação, modos, PWA. */
(function (global) {
  'use strict';
  const BS = global.BS, P = BS.painel, $ = P.$, A = BS.alertas, S = BS.storage;
  const TELAS = ['inicio', 'monitoramento', 'dispositivos', 'alertas', 'sobre'];

  const estado = {
    modo: S.lerModo(), ultima: null, pontos: [],
    broker: 'desconectado', dispositivo: 'desconhecido',
    desde: Date.now(), jaConectou: false, perdeu: false, falha: false,
    demoOffline: false, demoSemDados: false, detalhe: ''
  };

  const origemAtual = () => estado.modo === 'demo' ? 'simulado' : 'real';
  // Na demonstração, uma pausa intencional não torna os dados "antigos".
  const antiga = () => !!estado.ultima && (
    estado.falha || estado.demoOffline ||
    ((estado.modo === 'mqtt' || estado.demoSemDados) && Date.now() - estado.ultima.ts > BS.CONFIG.DADOS_ANTIGOS_MS) ||
    (estado.modo === 'mqtt' && (estado.broker !== 'conectado' || estado.dispositivo === 'offline')));

  function descreverConexao() {
    if (estado.modo === 'demo') {
      if (estado.demoOffline) return { tom: 'erro', curto: 'Queda simulada', longo: 'Perda de conexão SIMULADA. Nenhum sensor físico está conectado.' };
      return { tom: 'demo', curto: 'Demonstração', longo: 'Simulação no navegador. Nenhum sensor físico está conectado.' };
    }
    const b = estado.broker;
    if (b === 'sem-config') return { tom: 'neutro', curto: 'Não configurado', longo: 'Abra as configurações e informe o broker MQTT.' };
    if (b === 'conectando' || b === 'reconectando') return { tom: 'aviso', curto: 'Conectando…', longo: 'Tentando conectar ao broker MQTT. ' + estado.detalhe };
    if (b !== 'conectado') return { tom: 'erro', curto: 'Desconectado', longo: 'Sem conexão com o broker. ' + estado.detalhe };
    if (estado.dispositivo === 'offline') return { tom: 'erro', curto: 'ESP32 offline', longo: 'Broker conectado, mas o ESP32 informou que está offline.' };
    if (estado.falha) return { tom: 'erro', curto: 'Falha no sensor', longo: 'O ESP32 informou falha de leitura no HX711.' };
    if (!estado.ultima) return { tom: 'aviso', curto: 'Aguardando ESP32', longo: 'Broker conectado. Ainda não chegou nenhuma leitura do sensor.' };
    if (antiga()) return { tom: 'aviso', curto: 'Dados antigos', longo: 'Broker conectado, mas o sensor parou de enviar leituras.' };
    return { tom: 'ok', curto: 'Recebendo dados', longo: 'Leituras chegando via MQTT do dispositivo ' + estado.ultima.dispositivo + '.' };
  }

  function desenhar() {
    P.conexao(descreverConexao());
    P.leitura(estado.ultima, antiga());
    const demo = estado.modo === 'demo';
    const faixa = $('faixa-modo');
    faixa.dataset.modo = estado.modo;
    faixa.textContent = demo ? 'MODO DEMONSTRAÇÃO — DADOS SIMULADOS'
      : (estado.ultima && estado.ultima.origem === 'simulado'
        ? 'MQTT — O REMETENTE MARCOU ESTES DADOS COMO SIMULADOS' : 'MODO ESP32 — DADOS RECEBIDOS VIA MQTT');
    $('controles-demo').hidden = !demo;
    $('modo-demo').setAttribute('aria-pressed', demo);
    $('modo-mqtt').setAttribute('aria-pressed', !demo);
    P.texto('info-origem', demo ? 'Simulador do navegador' : (estado.ultima ? estado.ultima.dispositivo : S.lerMqtt().dispositivo || 'qualquer'));
    P.texto('info-topico', demo ? 'Não utilizado na demonstração' : S.lerMqtt().topico);
    const u = !demo && estado.ultima;
    P.texto('info-firmware', u && u.firmware ? u.firmware : 'Não informado');
    P.texto('info-wifi', u && u.sinalWifi !== null ? u.sinalWifi + ' dBm' : 'Não informado');
    P.texto('info-sensor-hora', u && u.timestampSensor ? u.timestampSensor : 'Não informado');
  }

  function desenharDados() {
    P.tendencia(estado.pontos);
    BS.graficos.atualizar(estado.pontos);
    P.historico(S.listar($('filtro').value));
  }

  function receber(leitura) {
    leitura.ts = Date.now();
    leitura.origem = leitura.simulado ? 'simulado' : 'real';
    const origem = leitura.origem;
    estado.ultima = leitura;
    estado.falha = false;
    estado.pontos.push(leitura);
    if (estado.pontos.length > BS.CONFIG.PONTOS_GRAFICO) estado.pontos.shift();
    S.registrar(leitura);
    if (A.resolver('falha')) A.informar('Leitura restabelecida', 'O sensor voltou a enviar leituras válidas.', origem);
    if (A.resolver('antigos')) A.informar('Dados atualizados', 'As leituras voltaram a chegar.', origem);
    if (leitura.status === 'BAIXO') {
      A.abrir('baixo', 'critico', 'Nível baixo', 'Nível em ' + leitura.percentual + '% (' + P.kg(leitura.peso) + ' kg equivalentes). Verifique a miniatura.', origem);
    } else A.resolver('baixo');
    if (leitura.sobrecarga) A.abrir('sobrecarga', 'aviso', 'Sobrecarga', 'Peso acima da referência da demonstração: 300 g ou 28 kg equivalentes.', origem);
    else A.resolver('sobrecarga');
    desenhar(); desenharDados();
  }

  function falhaLeitura(motivo) {
    estado.falha = true;
    A.abrir('falha', 'critico', 'Falha de leitura', motivo, origemAtual());
    desenhar();
  }

  function perdaConexao(chave, mensagem) {
    A.abrir(chave, 'critico', 'Perda de conexão', mensagem, origemAtual());
  }
  function recuperacao(chave, mensagem) {
    if (A.resolver(chave)) A.informar('Conexão recuperada', mensagem, origemAtual());
  }

  function vigiar() {
    const referencia = estado.ultima ? estado.ultima.ts : estado.desde;
    const parado = Date.now() - referencia > BS.CONFIG.DADOS_ANTIGOS_MS;
    const observar = estado.modo === 'mqtt' ? estado.broker === 'conectado' : estado.demoSemDados;
    if (observar && parado && !estado.falha) {
      A.abrir('antigos', 'aviso', 'Dados desatualizados', 'Nenhuma leitura há mais de ' + BS.CONFIG.DADOS_ANTIGOS_MS / 1000 + ' segundos.', origemAtual());
    }
    desenhar();
  }

  function reiniciarSessao() {
    BS.simulacao.parar(); BS.mqttCliente.desconectar();
    A.encerrarTodos('Modo alterado');
    Object.assign(estado, { ultima: null, pontos: [], broker: 'desconectado', dispositivo: 'desconhecido',
      desde: Date.now(), jaConectou: false, perdeu: false, falha: false, demoOffline: false, demoSemDados: false, detalhe: '' });
    $('demo-queda').setAttribute('aria-pressed', 'false');
    $('demo-silencio').setAttribute('aria-pressed', 'false');
  }

  function leitorDemo(l) {
    if (!estado.demoOffline && !estado.demoSemDados) receber(l);
  }
  function refletirSimulacao(s) {
    $('demo-faixa').value = s.peso;
    if (document.activeElement !== $('demo-numero')) $('demo-numero').value = s.peso.toFixed(2);
    $('demo-pausa').textContent = s.pausado ? 'Retomar' : 'Pausar';
    $('demo-subir').setAttribute('aria-pressed', s.direcao === 'subindo');
    $('demo-descer').setAttribute('aria-pressed', s.direcao === 'descendo');
  }

  function conectarMqtt() {
    const config = S.lerMqtt();
    if (!config.endereco) { estado.broker = 'sem-config'; desenhar(); return; }
    try {
      BS.mqttCliente.conectar(config, {
        aoEstado(novo, detalhe) {
          if (detalhe) estado.detalhe = detalhe;
          if (novo === 'conectado') {
            estado.broker = 'conectado'; estado.detalhe = ''; estado.desde = Date.now(); estado.jaConectou = true;
            recuperacao('broker', 'A comunicação com o broker MQTT foi restabelecida.');
          } else if (novo === 'erro') {
            if (estado.broker === 'conectado') return;
            perdaConexao('broker', 'Não foi possível conectar ao broker. ' + (detalhe || ''));
          } else {
            if (novo === 'desconectado') {
              perdaConexao('broker', estado.jaConectou ? 'A conexão com o broker MQTT foi perdida.' : 'Não foi possível conectar ao broker MQTT.');
              estado.dispositivo = 'desconhecido';
            }
            estado.broker = novo;
          }
          desenhar();
        },
        aoDispositivo(valor) {
          estado.dispositivo = valor;
          if (valor === 'offline') perdaConexao('esp32', 'O ESP32 ficou offline.');
          else recuperacao('esp32', 'O ESP32 voltou a ficar online.');
          desenhar();
        },
        aoTelemetria(r) {
          if (r.tipo === 'leitura') {
            estado.dispositivo = 'online'; recuperacao('esp32', 'O ESP32 voltou a enviar dados.');
            receber(r.leitura);
          } else if (r.tipo === 'falha') {
            estado.dispositivo = 'online'; falhaLeitura('ESP32: ' + r.motivo);
          } else if (r.tipo === 'invalida') {
            A.abrir('formato', 'aviso', 'Mensagem inválida', r.motivo, 'real');
            global.setTimeout(() => A.resolver('formato'), 8000);
          }
        }
      });
    } catch (e) {
      estado.broker = 'erro'; estado.detalhe = e.message;
      A.abrir('broker', 'critico', 'Configuração MQTT', e.message, 'real');
      desenhar();
    }
  }

  function mudarModo(modo) {
    reiniciarSessao();
    estado.modo = modo; S.gravarModo(modo);
    $('filtro').value = modo === 'demo' ? 'simulado' : 'real';
    if (modo === 'demo') BS.simulacao.iniciar(leitorDemo, refletirSimulacao);
    else conectarMqtt();
    desenhar(); desenharDados();
  }

  function navegar() {
    const alvo = location.hash.slice(1);
    const tela = TELAS.includes(alvo) ? alvo : 'inicio';
    TELAS.forEach(t => { $('tela-' + t).hidden = t !== tela; });
    document.querySelectorAll('.menu a').forEach(a => {
      if (a.getAttribute('href') === '#' + tela) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    global.scrollTo(0, 0);
    if (tela === 'monitoramento') BS.graficos.redimensionar();
  }

  function baixarCSV() {
    const registros = S.listar($('filtro').value);
    if (!registros.length) { avisar('Não há registros para exportar.'); return; }
    const url = URL.createObjectURL(new Blob([S.gerarCSV(registros)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'balanca-historico-' + $('filtro').value + '.csv';
    document.body.append(a); a.click(); a.remove();
    global.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  let tempoAviso;
  function avisar(mensagem) {
    const t = $('toast'); t.textContent = mensagem; t.hidden = false;
    global.clearTimeout(tempoAviso);
    tempoAviso = global.setTimeout(() => { t.hidden = true; }, 3500);
  }

  function abrirConfig() {
    const c = S.lerMqtt(), f = $('form-mqtt');
    ['endereco', 'porta', 'protocolo', 'caminho', 'usuario', 'senha', 'topico', 'dispositivo']
      .forEach(n => { f.elements[n].value = c[n]; });
    $('erro-config').textContent = '';
    $('dialogo-config').showModal();
  }

  function ligarEventos() {
    global.addEventListener('hashchange', navegar);
    $('modo-demo').onclick = () => { if (estado.modo !== 'demo') mudarModo('demo'); };
    $('modo-mqtt').onclick = () => { if (estado.modo !== 'mqtt') { mudarModo('mqtt'); if (!S.lerMqtt().endereco) abrirConfig(); } };
    document.querySelectorAll('[data-abrir-config]').forEach(b => { b.onclick = abrirConfig; });
    $('fechar-config').onclick = () => $('dialogo-config').close();
    $('form-mqtt').onsubmit = ev => {
      ev.preventDefault();
      const d = Object.fromEntries(new FormData(ev.target));
      ['endereco', 'caminho', 'usuario', 'topico', 'dispositivo'].forEach(k => { d[k] = d[k].trim(); });
      d.porta = Number(d.porta);
      try {
        BS.logica.montarUrlBroker(d);
        if (d.senha && !d.usuario) throw new Error('Para usar senha, informe também o usuário.');
        if (!d.topico || /[#+]/.test(d.topico)) throw new Error('Informe o tópico completo, sem curingas.');
      } catch (e) { $('erro-config').textContent = e.message; return; }
      S.gravarMqtt(d); $('dialogo-config').close(); mudarModo('mqtt');
    };

    // Os controles seguem a mesma escala usada pelo simulador.
    ['demo-faixa', 'demo-numero'].forEach(id => {
      $(id).min = 0;
      $(id).max = BS.CONFIG.PESO_MAXIMO_KG;
    });
    $('demo-faixa').oninput = e => BS.simulacao.definirPeso(Number(e.target.value));
    $('demo-numero').onchange = e => {
      if (e.target.value !== '') BS.simulacao.definirPeso(Number(e.target.value.replace(',', '.')));
      e.target.value = BS.simulacao.estado().peso.toFixed(2);
    };
    $('demo-subir').onclick = () => BS.simulacao.definirDirecao(BS.simulacao.estado().direcao === 'subindo' ? 'parado' : 'subindo');
    $('demo-descer').onclick = () => BS.simulacao.definirDirecao(BS.simulacao.estado().direcao === 'descendo' ? 'parado' : 'descendo');
    $('demo-pausa').onclick = () => { BS.simulacao.alternarPausa(); desenhar(); };
    $('demo-reiniciar').onclick = () => {
      reiniciarSessao(); S.limpar('simulado');
      BS.simulacao.iniciar(leitorDemo, refletirSimulacao); BS.simulacao.reiniciar(); desenharDados();
      avisar('Simulação reiniciada. Registros reais foram preservados.');
    };
    $('demo-queda').onclick = e => {
      estado.demoOffline = !estado.demoOffline;
      e.currentTarget.setAttribute('aria-pressed', estado.demoOffline);
      if (estado.demoOffline) perdaConexao('demo-queda', 'Queda de conexão simulada para apresentação.');
      else { recuperacao('demo-queda', 'Recuperação de conexão simulada.'); BS.simulacao.definirPeso(BS.simulacao.estado().peso); }
      desenhar();
    };
    $('demo-falha').onclick = () => falhaLeitura('Falha de leitura simulada. A próxima leitura encerra o alerta.');
    $('demo-silencio').onclick = e => {
      estado.demoSemDados = !estado.demoSemDados;
      e.currentTarget.setAttribute('aria-pressed', estado.demoSemDados);
      if (estado.demoSemDados) avisar('Envio interrompido. O alerta aparece em ' + BS.CONFIG.DADOS_ANTIGOS_MS / 1000 + ' segundos.');
      else BS.simulacao.definirPeso(BS.simulacao.estado().peso);
    };

    document.querySelectorAll('[data-metrica]').forEach(b => {
      b.onclick = () => {
        document.querySelectorAll('[data-metrica]').forEach(x => x.setAttribute('aria-pressed', x === b));
        BS.graficos.escolher(b.dataset.metrica); BS.graficos.atualizar(estado.pontos);
      };
    });
    $('filtro').onchange = desenharDados;
    $('exportar').onclick = baixarCSV;
    $('limpar').onclick = () => {
      const f = $('filtro');
      if (global.confirm('Apagar o histórico (' + f.options[f.selectedIndex].text + ')? Esta ação não pode ser desfeita.')) {
        S.limpar(f.value); estado.pontos = []; desenharDados();
      }
    };
    $('limpar-alertas').onclick = () => A.limpar();

    document.querySelectorAll('[data-dispositivo]').forEach(b => {
      b.onclick = () => {
        document.querySelectorAll('[data-dispositivo]').forEach(x => x.setAttribute('aria-pressed', x === b));
        const gas = b.dataset.dispositivo === 'gas';
        $('detalhe-gas').hidden = !gas; $('detalhe-futuro').hidden = gas;
        if (!gas) P.texto('futuro-nome', b.querySelector('strong').textContent);
      };
    });
  }

  function prepararPWA() {
    let convite = null;
    const instalado = global.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    global.addEventListener('beforeinstallprompt', e => { e.preventDefault(); convite = e; $('instalar').hidden = false; });
    $('instalar').onclick = async () => {
      if (!convite) return;
      convite.prompt(); await convite.userChoice; convite = null; $('instalar').hidden = true;
    };
    global.addEventListener('appinstalled', () => { $('instalar').hidden = true; avisar('Aplicativo instalado.'); });
    if (instalado) P.texto('como-instalar', 'O aplicativo já está instalado neste aparelho.');
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('./sw.js').catch(e => console.warn('Service Worker não registrado:', e));
    }
  }

  function iniciar() {
    BS.graficos.criar($('grafico'));
    A.observar(() => P.alertas(A.todos()));
    ligarEventos(); prepararPWA(); navegar();
    P.alertas(A.todos());
    mudarModo(estado.modo);
    global.setInterval(vigiar, BS.CONFIG.INTERVALO_MS);
    global.setTimeout(() => $('carregamento').classList.add('saiu'), 600);
  }

  iniciar();
})(window);

