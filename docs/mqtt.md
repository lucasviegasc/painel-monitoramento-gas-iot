# Comunicação MQTT

## Tópicos

| Tópico | Conteúdo | Retido | Uso |
|---|---|---|---|
| `ifpa/balanca/gas/telemetria` | JSON | não | principal |
| `ifpa/balanca/gas/conexao` | `online` / `offline` | sim | estado do ESP32 (última vontade) |
| `ifpa/balanca/gas/peso` | número | não | opcional |
| `ifpa/balanca/gas/percentual` | número | não | opcional |
| `ifpa/balanca/gas/status` | `ALTO`, `ESTAVEL`, `BAIXO` | não | opcional |

Os três últimos repetem o que já está no JSON. Por isso ficam desligados (`PUBLICAR_TOPICOS_INDIVIDUAIS 0`) e o painel não depende deles.

## Telemetria

Veja [`examples/mqtt-payload.json`](../examples/mqtt-payload.json).

| Campo | Obrigatório | Observação |
|---|---|---|
| `dispositivo` | sim | deve coincidir com o configurado no painel |
| `peso` | sim | peso equivalente em kg (0–28) |
| `peso_real_g` | no novo firmware | massa física em gramas |
| `peso_maximo_kg` | recomendado | 28 na nova escala; 5 na anterior |
| `unidade` | não | se presente, deve ser `kg` |
| `percentual`, `status` | não | o painel recalcula pelo peso |
| `timestamp` | não | enviado quando o relógio NTP está ajustado |
| `sobrecarga`, `rssi`, `firmware` | não | informações extras |
| `simulado` | não | `true` marca a leitura como simulada |

Para compatibilidade, sem os campos de escala, o painel interpreta `peso` como valor na escala anterior de 0–5 kg e converte por 28/5. O modo Wokwi anterior não precisa alterar a pinagem nem o firmware.

Falha do sensor:

```json
{ "dispositivo": "balanca-gas-01", "status": "FALHA_SENSOR", "erro": "HX711 sem leitura válida" }
```

## Escolhendo o broker
Este projeto **não inclui servidor nem credenciais**. Você precisa de um broker que ofereça MQTT (para o ESP32) **e** WebSocket (para o navegador).

- **Publicado no GitHub Pages (HTTPS):** o navegador exige `wss://` com certificado válido. Um serviço gerenciado (por exemplo, HiveMQ Cloud) ou um servidor próprio com TLS atende. Copie do painel do serviço o endereço, as portas e o caminho; os valores iniciais da tela (8884, `/mqtt`) são apenas um padrão comum.
- **Rede local (teste):** Mosquitto, com o painel servido por HTTP no computador.

Exemplo de `mosquitto.conf` local:

```
listener 1883
listener 9001
protocol websockets
allow_anonymous false
password_file CAMINHO/DO/ARQUIVO_DE_SENHAS
```

Crie o usuário com `mosquitto_passwd -c ARQUIVO_DE_SENHAS nome`. No painel: protocolo `ws`, porta `9001`, caminho vazio.

## Testar sem ESP32
Em um broker seu, publique com a marca de simulação:

```
mosquitto_pub -h SEU_BROKER -t ifpa/balanca/gas/telemetria -m '{"dispositivo":"balanca-gas-01","peso":14,"peso_real_g":150,"peso_maximo_kg":28,"unidade":"kg","simulado":true}'
```

(acrescente porta, usuário, senha e TLS conforme o seu broker).

## Segurança
- Use usuário e senha; dê ao usuário do painel permissão **somente de leitura**.
- Qualquer pessoa com a senha do painel consegue usá-la: não a coloque no código nem em slides.
- Em broker público sem senha, qualquer um pode publicar nos seus tópicos.

