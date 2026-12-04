<p align="center"><img src="assets/images/ifpa-braganca.png" alt="IFPA Campus Bragança" width="180"></p>

<h1 align="center">BALANÇA SINALIZADORA</h1>
<p align="center"><strong>Projeto de IoT - Informática 2025</strong><br>Instituto Federal do Pará — Campus Bragança</p>

## Descrição
Sistema de monitoramento de peso com Internet das Coisas: um ESP32 lê uma célula de carga sob a maquete de um botijão de gás e envia os dados por MQTT a um aplicativo web instalável (PWA). Projeto destinado à exposição no SIEPE (Seminário Integrado de Ensino, Pesquisa, Extensão e Inovação) do IFPA.

> ⚠️ Maquete acadêmica de 5 kg. **Não é equipamento certificado** para botijões reais e não detecta vazamentos.

## Objetivos
- Medir o peso e estimar o nível em relação a 5 kg.
- Mostrar situação, histórico, gráfico e alertas em celular e computador.
- Demonstrar a cadeia sensor → microcontrolador → rede → interface.
- Deixar a arquitetura aberta a outros reservatórios.

## Justificativa
Acompanhar o consumo ajuda a evitar que um recipiente acabe sem aviso. O projeto integra eletrônica, programação, redes e design em um caso próximo do cotidiano.

## Funcionamento
![Sensor](assets/images/illustrations/sensor.svg)
![ESP32](assets/images/illustrations/esp32.svg)

Faixas: **Alto** 90–100% · **Estável** 16–89% · **Baixo** 0–15%.

## Recursos
- Cinco telas: Início, Monitoramento, Dispositivos, Alertas e Sobre.
- **Modo demonstração** identificado, com ajuste manual, subida, descida, pausa, reinício e testes de alerta.
- Modo ESP32 via MQTT/WebSocket, sem trocar para dados simulados em caso de queda.
- Histórico local com origem (real ou simulado) e exportação CSV.
- PWA com uso offline da interface.

## Tecnologias
HTML5, CSS3, JavaScript, Chart.js, MQTT.js, ESP32 com C++ (Arduino IDE), HX711, PubSubClient, GitHub Pages.

## Componentes físicos
ESP32 · célula de carga de 5 kg · módulo HX711 · estrutura com maquete · cabos e alimentação USB.

## Arquitetura
![Comunicação](assets/images/illustrations/comunicacao.svg)

```mermaid
flowchart LR
  C[Célula 5 kg] --> H[HX711] --> E[ESP32] -->|MQTT| B[(Broker)] -->|WebSocket| P[Painel PWA]
```

## Estrutura
```
balanca-sinalizadora/
├── index.html · manifest.json · sw.js · README.md · LICENSE · .gitignore · .nojekyll
├── assets/   images/ (logo, ícones, illustrations/) · fonts/
├── css/      style.css · responsive.css · animations.css
├── js/       app, dashboard, mqtt, simulation, charts, storage, alerts, config · vendor/
├── esp32/    balanca_sinalizadora.ino · config.example.h · README.md
├── docs/     arquitetura, funcionamento, calibracao, instalacao, mqtt, apresentacao-siepe
├── examples/ mqtt-payload.json
└── tests/    logica.test.js
```

## Instalação rápida
```
python -m http.server 8000
```
Abra <http://localhost:8000>. Detalhes em [docs/instalacao.md](docs/instalacao.md).

## Configuração
- **Painel:** ícone de ajustes → endereço, protocolo, porta WebSocket, caminho, usuário, senha, tópico e identificação.
- **ESP32:** copie `config.example.h` para `config.h` ([guia](esp32/README.md)).

## Calibração
O fator 420 é inicial, não definitivo. Siga [docs/calibracao.md](docs/calibracao.md).

## Comunicação MQTT
Tópico principal `ifpa/balanca/gas/telemetria` (JSON) e `ifpa/balanca/gas/conexao`. Detalhes em [docs/mqtt.md](docs/mqtt.md).

## Publicação no GitHub Pages
Settings → Pages → *Deploy from a branch* → `main` / `(root)`. [Passo a passo](docs/instalacao.md#publicar-no-github-pages).

## O que falta fornecer
- [ ] Logomarca oficial em `assets/images/logo-ifpa.jpg` (o arquivo atual é um aviso).
- [ ] Broker MQTT, credenciais e certificado.
- [ ] Dados do Wi-Fi.
- [ ] Compilação e teste do firmware na placa e calibração física.

## Testes realizados
Regras de negócio (Node), interface em larguras de 320 a 1366 px no Chromium, demonstração, alertas, CSV, MQTT com broker local e mensagens de teste, manifest/instalabilidade e recarga offline. **Não testados:** hardware, broker na nuvem, aparelhos físicos, Safari/Firefox e o site já publicado no GitHub Pages.

## Limitações
Peso bruto (sem tara de botijão real); histórico só no navegador; alertas apenas com o app aberto; um único dispositivo; QoS 0 na telemetria.

## Expansão
Caixa-d'água e reservatórios, vários dispositivos, notificações push, banco de dados em servidor, desconto de tara, estimativa de autonomia.

## Licença
Código sob [MIT](LICENSE). A logomarca do IFPA pertence à instituição e não é coberta por essa licença. Chart.js e MQTT.js (MIT) e as fontes Sora e Manrope (OFL) mantêm suas licenças nas respectivas pastas.
