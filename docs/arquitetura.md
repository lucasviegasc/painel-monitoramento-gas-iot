# Arquitetura

```mermaid
flowchart LR
  M[Maquete 0–300 g] --> C[Célula de carga 5 kg]
  C --> H[HX711]
  H -->|DT / SCK| E[ESP32]
  E -->|GPIO 21/22/23| D[LEDs]
  E -->|Wi-Fi · MQTT TCP/TLS| B[(Broker MQTT)]
  B -->|MQTT sobre WebSocket| W[Painel 0–28 kg / PWA]
  W --> L[(localStorage: histórico)]
  W --> V[Arquivo CSV]
```

![Comunicação](../assets/images/illustrations/comunicacao.svg)

## Módulos da interface

| Arquivo | Responsabilidade |
|---|---|
| `js/config.js` | Constantes e regras (limite, percentual, faixas, validação das mensagens) |
| `js/storage.js` | Histórico, preferências e CSV |
| `js/alerts.js` | Abertura e resolução de alertas |
| `js/mqtt.js` | Conexão com o broker |
| `js/simulation.js` | Gerador de dados simulados |
| `js/charts.js` | Gráfico (Chart.js) |
| `js/dashboard.js` | Desenho da tela |
| `js/app.js` | Estado, navegação, eventos e PWA |

`alerts.js` foi acrescentado à estrutura pedida para isolar a lógica de alertas. `js/vendor/` guarda Chart.js e MQTT.js localmente, para o aplicativo funcionar sem depender de CDN. `tests/` contém os testes das regras.

## Novos dispositivos (futuro)

1. Definir um tópico base (ex.: `ifpa/balanca/agua`).
2. Reaproveitar o formato JSON de telemetria.
3. Criar as regras próprias do dispositivo (capacidade e faixas).
4. Separar estado e histórico por dispositivo (hoje há um único estado).

Caixa-d'água e outros dispositivos **não estão implementados**.

