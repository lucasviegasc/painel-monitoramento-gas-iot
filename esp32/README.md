# Firmware do ESP32

> Situação de testes: o código passou apenas por checagem de sintaxe com bibliotecas simuladas. **Ainda não foi compilado com o núcleo ESP32 nem testado em hardware.** Faça isso antes da exposição.

## Componentes e ligações

Célula de carga → HX711 (cores usuais; **confira a folha de dados**):

| Fio da célula | HX711 |
|---|---|
| Vermelho | E+ |
| Preto | E− |
| Branco | A− |
| Verde | A+ |

HX711 → ESP32:

| HX711 | ESP32 |
|---|---|
| VCC | 3V3 |
| GND | GND |
| DT (DOUT) | RX2 / GPIO 16 |
| SCK | D4 / GPIO 4 |

![Ligação do sensor](../assets/images/illustrations/sensor.svg)

### LEDs (placa física)

| LED | GPIO | Nível da miniatura |
|---|---|---|
| Azul | 21 | 271–300 g |
| Verde | 22 | 48–270 g |
| Vermelho | 23 | 0–47 g |

Use resistor em série para cada LED e cátodo no GND comum. Confira os nomes dos pinos na sua placa. Esta pinagem é exclusiva do ESP32 DevKit V1 físico; as ligações anteriores do Wokwi são independentes.

O firmware envia a equivalência de 0–28 kg e a massa real da miniatura (0–300 g na faixa nominal). Ao atualizar, mantenha as configurações de Wi-Fi, broker, tópico, TLS e identificação do seu `config.h`. Atualize os pinos conforme a tabela e calibre o fator em contagens por grama.

## Instalação

1. Instale a [Arduino IDE](https://www.arduino.cc/en/software).
2. Em **Arquivo → Preferências → URLs adicionais**, adicione `https://espressif.github.io/arduino-esp32/package_esp32_index.json`.
3. Em **Gerenciador de placas**, instale **esp32 (Espressif Systems)**.
4. Em **Gerenciador de bibliotecas**, instale:
   - **HX711 Arduino Library** (Bogdan Necula / bogde)
   - **PubSubClient** (Nick O'Leary)
5. A Arduino IDE exige que a pasta tenha o mesmo nome do sketch. Copie `balanca_sinalizadora.ino` e `config.example.h` para uma pasta chamada **`balanca_sinalizadora`**.
6. Nessa pasta, copie `config.example.h` como **`config.h`** e preencha.
7. Selecione a placa (ex.: *ESP32 Dev Module*) e a porta, e clique em **Carregar**.
8. Abra o monitor serial em **115200**.

## Certificado TLS

Com `MQTT_USAR_TLS 1`, cole em `MQTT_CERTIFICADO_CA` o certificado **raiz** (formato PEM, de `-----BEGIN CERTIFICATE-----` até `-----END CERTIFICATE-----`) da autoridade indicada pelo seu provedor de broker.
`MQTT_TLS_INSEGURO 1` desliga a validação: use apenas para diagnosticar problemas.

## Calibração e erros

Procedimento: [../docs/calibracao.md](../docs/calibracao.md).

| Mensagem | O que verificar |
|---|---|
| `HX711 sem leitura válida` | Alimentação, GND, DT, SCK, fios da célula |
| `Falha MQTT, código -2` | Servidor, porta, TLS, certificado, rede |
| `Falha MQTT, código 4` ou `5` | Usuário, senha e permissões |
| `Aguardando o relógio (NTP)` | A rede precisa permitir acesso à internet (NTP) |

Nem todo defeito da célula de carga é detectável por software: se o peso variar sozinho, revise as ligações.
O Wi-Fi e o MQTT reconectam automaticamente. Redes com tela de login (portal cativo) não funcionam com o ESP32; para a exposição, considere um roteador próprio ou o ponto de acesso do celular.

