/*
 * BALANÇA SINALIZADORA - Projeto de IoT - Informática 2025
 * Instituto Federal do Pará (IFPA) - Campus Bragança
 *
 * ESP32 + célula de carga de 5 kg + HX711 -> MQTT
 *
 * Bibliotecas (Gerenciador de Bibliotecas da Arduino IDE):
 *   - "HX711 Arduino Library", de Bogdan Necula (bogde)
 *   - "PubSubClient", de Nick O'Leary
 *
 * Maquete acadêmica. Não é equipamento certificado para uso com gás real.
 */
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <HX711.h>
#include <time.h>
#include <math.h>

// Configuração única. Preencha seus dados de rede e calibre a balança aqui.


// ---------- Wi-Fi (o ESP32 usa redes de 2,4 GHz) ----------
#define WIFI_SSID        "NOME_DA_SUA_REDE"
#define WIFI_SENHA       "SENHA_DA_SUA_REDE"

// ---------- Broker MQTT ----------
#define MQTT_SERVIDOR    ""          // nome ou IP do broker (sem "mqtt://")
#define MQTT_PORTA       8883        // 8883 = TLS | 1883 = sem TLS (rede local)
#define MQTT_USUARIO     ""
#define MQTT_SENHA       ""
#define MQTT_USAR_TLS    1           // 1 = conexão criptografada
#define MQTT_TLS_INSEGURO 0          // 1 = NÃO valida o certificado (somente para teste)

// Certificado raiz (PEM) da autoridade que assinou o certificado do broker.
// Cole as linhas entre os delimitadores. Veja esp32/README.md.
static const char MQTT_CERTIFICADO_CA[] = R"PEM(
)PEM";

// ---------- Identificação e tópicos ----------
#define DISPOSITIVO_ID    "balanca-gas-01"
#define TOPICO_BASE       "ifpa/balanca/gas"
#define PUBLICAR_TOPICOS_INDIVIDUAIS 0   // 1 = publica também .../peso, .../percentual e .../status

// ---------- HX711 e célula de carga ----------
// Pinagem da placa física.
#define HX711_PINO_DOUT   16
#define HX711_PINO_SCK    4
#define LED_AZUL          21
#define LED_VERDE         22
#define LED_VERMELHO      23
#define FATOR_CALIBRACAO  420.0f     // contagens por GRAMA. Valor inicial: CALIBRE a sua montagem.
// Escalas da demonstração: 300 g reais -> 28 kg equivalentes (fixadas no sketch).
#define NUMERO_LEITURAS   5
#define INTERVALO_MS      1000UL

// ---------- Zeragem ----------
#define ZERAR_AO_LIGAR    1          // 1 = zera ao ligar (plataforma VAZIA)
#define OFFSET_FIXO       0L         // usado quando ZERAR_AO_LIGAR = 0 (valor mostrado no monitor serial)

// ---------- Relógio (NTP) ----------
#define FUSO_SEGUNDOS     (-3 * 3600)   // Pará: UTC-3
#define FUSO_TEXTO        "-03:00"



#define VERSAO_FIRMWARE "2.1.0-fisico"

// Pinagem exclusiva do ESP32 DevKit V1 físico.
constexpr float MAX_REAL_G = 300.0f;
constexpr float MAX_SITE_KG = 28.0f;

void apagarLEDs() {
  digitalWrite(LED_AZUL, LOW);
  digitalWrite(LED_VERDE, LOW);
  digitalWrite(LED_VERMELHO, LOW);
}

const char TOPICO_TELEMETRIA[] = TOPICO_BASE "/telemetria";
const char TOPICO_CONEXAO[]    = TOPICO_BASE "/conexao";

const unsigned long TEMPO_ESPERA_HX711_MS = 200;
const unsigned long RECONEXAO_WIFI_MS     = 10000;
const unsigned long RECONEXAO_MQTT_MS     = 5000;
const unsigned long AVISO_FALHA_MS        = 5000;

HX711 balanca;
#if MQTT_USAR_TLS
WiFiClientSecure clienteRede;
#else
WiFiClient clienteRede;
#endif
PubSubClient mqtt(clienteRede);

float fatorCalibracao = FATOR_CALIBRACAO;
bool zeroDefinido = false;
unsigned long ultimoCiclo = 0;
unsigned long ultimaTentativaWifi = 0;
unsigned long ultimaTentativaMqtt = 0;
unsigned long ultimoAvisoFalha = 0;

// ------------------------------------------------------------ HX711
// Faz "quantidade" leituras e calcula a média. Retorna false em caso de falha.
bool lerMedia(int quantidade, long &media) {
  long long soma = 0;
  int zeros = 0;
  for (int i = 0; i < quantidade; i++) {
    if (!balanca.wait_ready_timeout(TEMPO_ESPERA_HX711_MS)) return false;  // HX711 não responde
    long valor = balanca.read();
    // Valores nos extremos de 24 bits indicam célula desligada ou ligação errada.
    if (valor >= 8388607L || valor <= -8388608L) return false;
    if (valor == 0 || valor == -1) zeros++;
    soma += valor;
    mqtt.loop();
  }
  if (zeros == quantidade) return false;   // linha de dados presa em um nível
  media = (long)(soma / quantidade);
  return true;
}

void iniciarSensor() {
  balanca.begin(HX711_PINO_DOUT, HX711_PINO_SCK);
  // Com pull-up, um HX711 desconectado nunca aparece como "pronto".
  pinMode(HX711_PINO_DOUT, INPUT_PULLUP);
  balanca.set_gain(128);
}

bool zerarBalanca() {
  apagarLEDs();
  zeroDefinido = false;
  Serial.println(F("Zerando... mantenha a plataforma vazia e parada."));
  long media;
  if (!lerMedia(15, media)) {
    Serial.println(F("Não foi possível zerar: HX711 sem leitura válida."));
    return false;
  }
  balanca.set_offset(media);
  zeroDefinido = true;
  Serial.printf("Zero definido. Offset = %ld\n", media);
  return true;
}

// Comandos pelo monitor serial:  t = zerar  |  c 200 = calibrar com 200 g sobre a plataforma
void tratarSerial() {
  if (!Serial.available()) return;
  String comando = Serial.readStringUntil('\n');
  comando.trim();
  if (comando == "t") {
    zerarBalanca();
  } else if (comando.startsWith("c ")) {
    float gramas = comando.substring(2).toFloat();
    long media;
    if (gramas <= 0 || gramas > MAX_REAL_G) {
      Serial.println(F("Informe a massa conhecida em gramas (até 300)."));
    } else if (!zeroDefinido || !lerMedia(15, media)) {
      Serial.println(F("Zere a balança e verifique o sensor antes de calibrar."));
    } else {
      float novo = (media - balanca.get_offset()) / gramas;
      if (fabsf(novo) < 1.0f) {
        Serial.println(F("Variação muito pequena. A massa está sobre a plataforma?"));
      } else {
        fatorCalibracao = novo;
        Serial.printf("Novo fator: %.3f  -> copie para FATOR_CALIBRACAO neste sketch\n", novo);
      }
    }
  }
}

// ------------------------------------------------------------ Rede
void manterWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  if (ultimaTentativaWifi != 0 && millis() - ultimaTentativaWifi < RECONEXAO_WIFI_MS) return;
  ultimaTentativaWifi = millis();
  Serial.println(F("Conectando ao Wi-Fi..."));
  WiFi.disconnect();
  WiFi.begin(WIFI_SSID, WIFI_SENHA);
}

void manterMqtt() {
  if (WiFi.status() != WL_CONNECTED || mqtt.connected()) return;
  if (strlen(MQTT_SERVIDOR) == 0) return;
  if (ultimaTentativaMqtt != 0 && millis() - ultimaTentativaMqtt < RECONEXAO_MQTT_MS) return;
  ultimaTentativaMqtt = millis();
#if MQTT_USAR_TLS
  // A validação do certificado precisa de data e hora corretas.
  if (!MQTT_TLS_INSEGURO && time(nullptr) < 1700000000) {
    Serial.println(F("Aguardando o relógio (NTP) para validar o certificado..."));
    return;
  }
#endif
  Serial.println(F("Conectando ao broker MQTT..."));
  char idCliente[48];
  snprintf(idCliente, sizeof(idCliente), "%s-%06llX", DISPOSITIVO_ID, ESP.getEfuseMac() & 0xFFFFFFULL);
  const char *usuario = strlen(MQTT_USUARIO) ? MQTT_USUARIO : nullptr;
  const char *senha   = strlen(MQTT_USUARIO) ? MQTT_SENHA : nullptr;
  // "Última vontade": se o ESP32 cair, o broker publica "offline".
  if (mqtt.connect(idCliente, usuario, senha, TOPICO_CONEXAO, 1, true, "offline")) {
    Serial.println(F("MQTT conectado."));
    mqtt.publish(TOPICO_CONEXAO, "online", true);
  } else {
    Serial.printf("Falha MQTT, código %d. Nova tentativa em breve.\n", mqtt.state());
  }
}

// Preenche o texto com a data e hora; retorna false se o relógio ainda não foi ajustado.
bool horaAtual(char *texto, size_t tamanho) {
  time_t agora = time(nullptr);
  if (agora < 1700000000) return false;
  struct tm partes;
  localtime_r(&agora, &partes);
  char base[24];
  strftime(base, sizeof(base), "%Y-%m-%dT%H:%M:%S", &partes);
  snprintf(texto, tamanho, "%s%s", base, FUSO_TEXTO);
  return true;
}

// ------------------------------------------------------------ Envio
const char *classificar(int massaG) {
  if (massaG >= 271) return "ALTO";
  if (massaG >= 48) return "ESTAVEL";
  return "BAIXO";
}

void publicarLeitura(float massaBrutaG) {
  // O fator de calibração existente é em contagens por GRAMA.
  // Arredondamos ao grama para definir exatamente as faixas solicitadas.
  int massaG = (int)lroundf(constrain(massaBrutaG, 0.0f, MAX_REAL_G));
  float peso = massaG * MAX_SITE_KG / MAX_REAL_G;
  float percentual = massaG * 100.0f / MAX_REAL_G;
  const char *status = classificar(massaG);

  digitalWrite(LED_AZUL, massaG >= 271 ? HIGH : LOW);
  digitalWrite(LED_VERDE, massaG >= 48 && massaG <= 270 ? HIGH : LOW);
  digitalWrite(LED_VERMELHO, massaG < 48 ? HIGH : LOW);

  char quando[40] = "";
  char campoHora[56] = "";
  if (horaAtual(quando, sizeof(quando))) snprintf(campoHora, sizeof(campoHora), ",\"timestamp\":\"%s\"", quando);

  char json[384];
  snprintf(json, sizeof(json),
    "{\"dispositivo\":\"%s\",\"peso\":%.3f,\"peso_real_g\":%.3f,\"peso_maximo_kg\":28,"
    "\"percentual\":%.2f,\"status\":\"%s\",\"unidade\":\"kg\","
    "\"sobrecarga\":%s,\"rssi\":%d,\"firmware\":\"%s\",\"simulado\":false%s}",
    DISPOSITIVO_ID, peso, massaBrutaG, percentual, status,
    massaBrutaG > MAX_REAL_G ? "true" : "false", WiFi.RSSI(), VERSAO_FIRMWARE, campoHora);

  Serial.printf("Massa medida: %.3f g | Nivel: %s | Peso equivalente: %.3f kg\n", massaBrutaG, status, peso);
  Serial.println(json);
  if (!mqtt.connected()) return;
  if (!mqtt.publish(TOPICO_TELEMETRIA, json)) Serial.println(F("Falha ao publicar a telemetria."));
#if PUBLICAR_TOPICOS_INDIVIDUAIS
  char valor[16];
  snprintf(valor, sizeof(valor), "%.3f", peso);
  mqtt.publish(TOPICO_BASE "/peso", valor);
  snprintf(valor, sizeof(valor), "%.2f", percentual);
  mqtt.publish(TOPICO_BASE "/percentual", valor);
  mqtt.publish(TOPICO_BASE "/status", status);
#endif
}

void publicarFalha() {
  apagarLEDs();
  if (ultimoAvisoFalha != 0 && millis() - ultimoAvisoFalha < AVISO_FALHA_MS) return;
  ultimoAvisoFalha = millis();
  Serial.println(F("ERRO: HX711 sem leitura válida. Verifique VCC, GND, DT, SCK e a célula de carga."));
  if (mqtt.connected()) {
    char json[160];
    snprintf(json, sizeof(json),
      "{\"dispositivo\":\"%s\",\"status\":\"FALHA_SENSOR\",\"erro\":\"HX711 sem leitura válida\"}", DISPOSITIVO_ID);
    mqtt.publish(TOPICO_TELEMETRIA, json);
  }
  // Tenta recuperar o módulo.
  balanca.power_down();
  delay(2);
  balanca.power_up();
}

// ------------------------------------------------------------ Programa principal
void setup() {
#if defined(CONFIG_IDF_TARGET_ESP32) && (HX711_PINO_DOUT == 3)
  Serial.begin(115200, SERIAL_8N1, -1, 1);   // GPIO 3 ocupado pelo HX711: serial só transmite
#else
  Serial.begin(115200);
#endif
  Serial.setTimeout(50);
  delay(500);
  Serial.println(F("\nBalança Sinalizadora - IFPA Campus Bragança"));

  pinMode(LED_AZUL, OUTPUT);
  pinMode(LED_VERDE, OUTPUT);
  pinMode(LED_VERMELHO, OUTPUT);
  apagarLEDs();
  iniciarSensor();
  if (!balanca.wait_ready_timeout(2000)) Serial.println(F("HX711 não detectado. O sistema continuará tentando."));
  else Serial.println(F("HX711 detectado."));

  balanca.set_scale(fatorCalibracao);
#if ZERAR_AO_LIGAR
  delay(1500);            // estabilização
  zerarBalanca();
#else
  balanca.set_offset(OFFSET_FIXO);
  zeroDefinido = true;
#endif

  WiFi.mode(WIFI_STA);
  configTime(FUSO_SEGUNDOS, 0, "pool.ntp.org", "time.nist.gov");

#if MQTT_USAR_TLS
  if (MQTT_TLS_INSEGURO) clienteRede.setInsecure();
  else clienteRede.setCACert(MQTT_CERTIFICADO_CA);
#endif
  mqtt.setServer(MQTT_SERVIDOR, MQTT_PORTA);
  mqtt.setBufferSize(512);
  mqtt.setSocketTimeout(5);
  if (strlen(MQTT_SERVIDOR) == 0) Serial.println(F("MQTT_SERVIDOR vazio: leituras apenas no monitor serial."));
}

void loop() {
  manterWifi();
  manterMqtt();
  mqtt.loop();
  tratarSerial();

  if (millis() - ultimoCiclo < INTERVALO_MS) return;
  ultimoCiclo = millis();

  // Se o sensor não estava presente ao ligar, zera assim que aparecer.
  if (!zeroDefinido) {
    if (!zerarBalanca()) publicarFalha();
    return;
  }

  long media;
  if (!lerMedia(NUMERO_LEITURAS, media)) {
    publicarFalha();
    return;
  }
  long liquido = media - balanca.get_offset();
  if (!isfinite(fatorCalibracao) || fabsf(fatorCalibracao) < 1.0f) {
    publicarFalha();
    return;
  }
  float massaG = liquido / fatorCalibracao;
  Serial.printf("Contagens (sem o zero): %ld\n", liquido);
  publicarLeitura(massaG);
}

