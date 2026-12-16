/* Desenha o estado do sistema na tela. Todo texto externo entra via textContent. */
(function (global) {
  'use strict';
  const BS = global.BS || (global.BS = {});
  const $ = id => document.getElementById(id);
  const texto = (id, v) => { const e = $(id); if (e && e.textContent !== String(v)) e.textContent = v; };
  const kg = n => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = n => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const hora = ts => new Date(ts).toLocaleTimeString('pt-BR');
  const dataHora = ts => new Date(ts).toLocaleDateString('pt-BR') + ' ' + hora(ts);
  function el(tag, classe, conteudo) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (conteudo !== undefined) e.textContent = conteudo;
    return e;
  }

  function conexao(info) {
    texto('conexao-texto', info.curto);
    $('conexao').dataset.estado = info.tom;
    texto('estado-sensor', info.longo);
  }

  function leitura(l, antiga) {
    const painel = $('painel-leitura');
    if (!l) {
      painel.dataset.status = 'SEM';
      texto('peso', '—'); texto('percentual', '—');
      texto('status-rotulo', 'SEM LEITURA');
      texto('status-descricao', 'Aguardando dados do sensor.');
      texto('ultima', 'Nenhuma leitura recebida');
      $('nivel-liquido').style.transform = 'scaleY(0)';
      $('medidor').setAttribute('aria-label', 'Indicador de nível sem leitura');
      $('aviso-baixo').hidden = true; $('aviso-faixa').hidden = true;
      painel.classList.remove('antiga');
      return;
    }
    const s = BS.STATUS[l.status];
    painel.dataset.status = l.status;
    painel.classList.toggle('antiga', antiga);
    texto('peso', kg(l.peso)); texto('percentual', pct(l.percentual));
    texto('status-rotulo', s.rotulo);
    texto('status-descricao', antiga ? 'Última leitura conhecida (desatualizada).' : s.descricao + (l.escalaAnterior ? ' Escala anterior convertida.' : ''));
    texto('ultima', dataHora(l.ts) + (l.origem === 'simulado' ? ' · simulado' : ' · via MQTT'));
    $('nivel-liquido').style.transform = 'scaleY(' + (l.percentual / 100) + ')';
    $('medidor').setAttribute('aria-label', 'Nível ' + l.percentual + ' por cento');
    $('aviso-baixo').hidden = l.status !== 'BAIXO';
    const faixa = l.sobrecarga ? 'Acima da escala de demonstração (300 g / 28 kg equivalentes). Valor limitado.'
      : l.abaixoDeZero ? 'Leitura negativa: zere a balança com a plataforma vazia.' : '';
    texto('aviso-faixa', faixa); $('aviso-faixa').hidden = !faixa;
  }

  function tendencia(pontos) {
    const vazio = pontos.length < 2;
    let rotulo = 'Sem dados', variacao = '—', nivel = '—';
    if (!vazio) {
      const recentes = pontos.slice(-10);
      const delta = recentes[recentes.length - 1].peso - recentes[0].peso;
      rotulo = delta > 0.03 ? '↗ Subindo' : delta < -0.03 ? '↘ Descendo' : '→ Estável';
      variacao = (delta > 0 ? '+' : '') + kg(delta) + ' kg';
      const dn = pontos[pontos.length - 1].percentual - pontos[0].percentual;
      nivel = (dn > 0 ? '+' : '') + pct(dn) + ' p.p.';
    }
    texto('tendencia', rotulo); texto('variacao', variacao); texto('variacao-nivel', nivel);
    texto('media', pontos.length ? kg(pontos.reduce((a, p) => a + p.peso, 0) / pontos.length) + ' kg' : '—');
    texto('extremos', pontos.length ? kg(Math.min(...pontos.map(p => p.peso))) + ' / ' + kg(Math.max(...pontos.map(p => p.peso))) + ' kg' : '—');
    $('grafico-vazio').hidden = pontos.length > 0;
  }

  function historico(registros) {
    const corpo = $('historico-corpo');
    corpo.replaceChildren();
    registros.slice(-50).reverse().forEach(r => {
      const tr = el('tr');
      const quando = el('td');
      quando.append(el('strong', '', hora(r.ts)), el('small', '', new Date(r.ts).toLocaleDateString('pt-BR')));
      const st = el('td'); st.append(el('span', 'etiqueta st-' + r.status, BS.STATUS[r.status] ? BS.STATUS[r.status].rotulo.replace('NÍVEL ', '') : r.status));
      const or = el('td'); or.append(el('span', 'etiqueta or-' + r.origem, (r.origem === 'simulado' ? 'Simulado' : 'Real') + (r.escalaAnterior ? ' · escala anterior' : '')));
      tr.append(quando, el('td', 'num', kg(r.peso) + ' kg'), el('td', 'num', pct(r.percentual) + '%'), st, or);
      corpo.append(tr);
    });
    $('historico-vazio').hidden = registros.length > 0;
    texto('historico-total', registros.length ? registros.length + ' registro(s). A tabela mostra os 50 mais recentes.' : '');
  }

  function itemAlerta(a) {
    const li = el('li', 'alerta sev-' + a.severidade + (a.ativo ? ' ativo' : ''));
    const topo = el('div', 'alerta-topo');
    topo.append(el('strong', '', a.titulo), el('span', 'etiqueta or-' + a.origem, a.origem === 'simulado' ? 'Simulado' : 'Real'));
    let rodape = dataHora(a.ts);
    if (a.ativo) rodape += ' · ativo';
    else if (a.resolvidoEm) rodape += ' · resolvido às ' + hora(a.resolvidoEm);
    else if (a.nota) rodape += ' · ' + a.nota.toLowerCase();
    li.append(topo, el('p', '', a.mensagem), el('small', '', rodape));
    return li;
  }

  function alertas(todos) {
    const ativos = todos.filter(a => a.ativo), passados = todos.filter(a => !a.ativo);
    $('alertas-ativos').replaceChildren(...ativos.map(itemAlerta));
    $('alertas-passados').replaceChildren(...passados.slice(0, 40).map(itemAlerta));
    $('sem-ativos').hidden = ativos.length > 0;
    $('sem-passados').hidden = passados.length > 0;
    const selo = $('selo-alertas');
    selo.textContent = ativos.length; selo.hidden = ativos.length === 0;
  }

  BS.painel = { $, texto, conexao, leitura, tendencia, historico, alertas, kg, hora };
})(window);

