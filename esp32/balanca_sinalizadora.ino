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

// 1. Edite aqui, só na sua cópia da Arduino IDE. Não publique suas senhas.
// Use o nome e a senha do Wi-Fi de 2,4 GHz que a placa vai usar.
#define WIFI_SSID  "NOME_DA_SUA_REDE"
#define WIFI_SENHA "SENHA_DA_SUA_REDE"

// 2. Este é o servidor que repassa os dados da balança para o site.
// No HiveMQ público, deixe os dois campos de login abaixo vazios.
// Qualquer pessoa pode ler ou enviar dados. Use só para testar a maquete.
#define MQTT_SERVIDOR "broker.hivemq.com"
#define MQTT_PORTA 8883
#define MQTT_USUARIO ""
#define MQTT_SENHA ""
// O site entra pelo navegador com wss, porta 8884, caminho /mqtt.
// O nome do dispositivo tem que ser igual nos dois lados.
// No site, coloque o tópico completo: ifpa/balanca/gas/telemetria.
// Aqui embaixo, o programa acrescenta /telemetria sozinho.

// ---------- Identificação e tópicos ----------
#define DISPOSITIVO_ID    "balanca-gas-01"
#define TOPICO_BASE       "ifpa/balanca/gas"
#define PUBLICAR_TOPICOS_INDIVIDUAIS 0   // 1 = publica também .../peso, .../percentual e .../status

// ---------- HX711 e célula de carga ----------
// 3. Ligações do ESP32 DevKit V1 físico. DT vai no RX2 e SCK no D4.
// Cada saída vai a um resistor e ao lado positivo do LED.
// A perna negativa de cada LED vai ao GND comum do ESP32.
#define HX711_PINO_DOUT   16
#define HX711_PINO_SCK    4
#define LED_AZUL          21
#define LED_VERDE         22
#define LED_VERMELHO      23
// 4. Troque 420 pelo fator da sua balança. Para descobrir o seu,
// abra o Monitor Serial em 115200 com "Nova linha". Envie t com a
// plataforma vazia. Coloque 200 g conhecidos e envie c 200.
// Copie o número mostrado, inclusive o sinal, e grave o programa outra vez.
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



#define VERSAO_FIRMWARE "2.2.0-fisico"

// Uma miniatura de 300 g representa 28 kg no painel.
// Os certificados públicos no fim do arquivo permitem verificar o servidor.
extern const char MQTT_CERTIFICADO_CA[];
constexpr float MAX_REAL_G = 300.0f;
constexpr float MAX_SITE_KG = 28.0f;

void apagarLEDs() {
  digitalWrite(LED_AZUL, LOW);
  digitalWrite(LED_VERDE, LOW);
  digitalWrite(LED_VERMELHO, LOW);
}

// Este teste funciona mesmo sem Wi-Fi ou sem sensor. Envie l para repetir.
void testarLEDs() {
  apagarLEDs();
  const int pinos[] = {LED_AZUL, LED_VERDE, LED_VERMELHO};
  const char *cores[] = {"azul", "verde", "vermelho"};
  for (int i = 0; i < 3; ++i) {
    Serial.printf("Teste do LED %s no GPIO %d\n", cores[i], pinos[i]);
    digitalWrite(pinos[i], HIGH);
    delay(750);
    digitalWrite(pinos[i], LOW);
  }
}

const char TOPICO_TELEMETRIA[] = TOPICO_BASE "/telemetria";
const char TOPICO_CONEXAO[]    = TOPICO_BASE "/conexao";

const unsigned long TEMPO_ESPERA_HX711_MS = 200;
const unsigned long RECONEXAO_WIFI_MS     = 10000;
const unsigned long RECONEXAO_MQTT_MS     = 5000;
const unsigned long AVISO_FALHA_MS        = 5000;

HX711 balanca;
WiFiClientSecure clienteRede;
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
  if (comando == "l") {
    testarLEDs();
  } else if (comando == "t") {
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
  // Quando o Wi-Fi cai, a balança continua lendo e tenta voltar à rede.
  static bool avisou = false;
  if (WiFi.status() == WL_CONNECTED) {
    if (!avisou) {
      Serial.print("Wi-Fi conectado. IP da placa: ");
      Serial.println(WiFi.localIP());
      configTime(FUSO_SEGUNDOS, 0, "pool.ntp.org", "time.nist.gov");
      avisou = true;
    }
    return;
  }
  avisou = false;
  if (ultimaTentativaWifi != 0 && millis() - ultimaTentativaWifi < RECONEXAO_WIFI_MS) return;
  ultimaTentativaWifi = millis();
  Serial.println(F("Sem Wi-Fi. Tentando conectar. Confira o nome e a senha da rede de 2,4 GHz."));
  WiFi.disconnect();
  WiFi.begin(WIFI_SSID, WIFI_SENHA);
}

void manterMqtt() {
  if (WiFi.status() != WL_CONNECTED || mqtt.connected()) return;
  if (strlen(MQTT_SERVIDOR) == 0) return;
  if (ultimaTentativaMqtt != 0 && millis() - ultimaTentativaMqtt < RECONEXAO_MQTT_MS) return;
  ultimaTentativaMqtt = millis();
  // A placa precisa saber a hora para conferir a validade do certificado.
  if (time(nullptr) < 1700000000) {
    Serial.println("Aguardando a hora pela internet (NTP). Se persistir, confira a rede.");
    return;
  }
  IPAddress ip;
  if (!WiFi.hostByName(MQTT_SERVIDOR, ip)) {
    Serial.println("Falha de DNS. A rede não encontrou o endereço do broker.");
    return;
  }
  Serial.printf("Conectando a %s na porta %d...\n", MQTT_SERVIDOR, MQTT_PORTA);
  char idCliente[48];
  snprintf(idCliente, sizeof(idCliente), "%s-%06llX", DISPOSITIVO_ID, ESP.getEfuseMac() & 0xFFFFFFULL);
  const char *usuario = strlen(MQTT_USUARIO) ? MQTT_USUARIO : nullptr;
  const char *senha   = strlen(MQTT_USUARIO) ? MQTT_SENHA : nullptr;
  // "Última vontade": se o ESP32 cair, o broker publica "offline".
  if (mqtt.connect(idCliente, usuario, senha, TOPICO_CONEXAO, 1, true, "offline")) {
    Serial.printf("MQTT conectado. Tópico: %s | Dispositivo: %s\n", TOPICO_TELEMETRIA, DISPOSITIVO_ID);
    mqtt.publish(TOPICO_CONEXAO, "online", true);
  } else {
    Serial.printf("Falha MQTT, código %d. Nova tentativa em breve.\n", mqtt.state());
    if (mqtt.state() == -2) {
      char detalhe[160] = {};
      int erro = clienteRede.lastError(detalhe, sizeof(detalhe));
      if (erro) Serial.printf("Detalhe da conexão segura (%d): %s\n", erro, detalhe);
      Serial.println("Confira a porta 8883, os certificados e o acesso à internet da rede.");
    }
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
  // Exemplo: 150 g na balança viram 14 kg no painel. A conversão ocorre uma vez.
  float peso = massaG * MAX_SITE_KG / MAX_REAL_G;
  float percentual = massaG * 100.0f / MAX_REAL_G;
  const char *status = classificar(massaG);

  // O peso em gramas escolhe uma única luz, mesmo com o site desconectado.
  digitalWrite(LED_AZUL, massaG >= 271 ? HIGH : LOW);
  digitalWrite(LED_VERDE, massaG >= 48 && massaG <= 270 ? HIGH : LOW);
  digitalWrite(LED_VERMELHO, massaG < 48 ? HIGH : LOW);

  char quando[40] = "";
  char campoHora[56] = "";
  if (horaAtual(quando, sizeof(quando))) snprintf(campoHora, sizeof(campoHora), ",\"timestamp\":\"%s\"", quando);

  // O site lê "peso" em kg. "peso_real_g" guarda a leitura original para conferência.
  char json[384];
  snprintf(json, sizeof(json),
    "{\"dispositivo\":\"%s\",\"peso\":%.3f,\"peso_real_g\":%.3f,\"peso_maximo_kg\":28,"
    "\"percentual\":%.2f,\"status\":\"%s\",\"unidade\":\"kg\","
    "\"sobrecarga\":%s,\"rssi\":%d,\"firmware\":\"%s\",\"simulado\":false%s}",
    DISPOSITIVO_ID, peso, massaBrutaG, percentual, status,
    massaBrutaG > MAX_REAL_G ? "true" : "false", WiFi.RSSI(), VERSAO_FIRMWARE, campoHora);

  Serial.printf("Massa medida: %.3f g | Nivel: %s | Peso equivalente: %.3f kg\n", massaBrutaG, status, peso);
  // Ver o peso no monitor só confirma a leitura local.
  // O envio ao site depende da conexão com o HiveMQ.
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

// Sem leitura confiável, apagamos as luzes para evitar mostrar um nível errado.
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
  testarLEDs();
  Serial.println("Deixe a plataforma vazia para zerar. Envie l (letra L) para testar as luzes.");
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
  // Mantém a verificação do certificado ligada. Nunca envie sua senha de Wi-Fi ao broker.
  clienteRede.setCACert(MQTT_CERTIFICADO_CA);
  mqtt.setServer(MQTT_SERVIDOR, MQTT_PORTA);
  mqtt.setBufferSize(512);
  mqtt.setSocketTimeout(5);
  if (strlen(MQTT_SERVIDOR) == 0) Serial.println(F("MQTT_SERVIDOR vazio: leituras apenas no monitor serial."));
}

void loop() {
  tratarSerial();
  manterWifi();
  manterMqtt();
  mqtt.loop();

  if (millis() - ultimoCiclo < INTERVALO_MS) {
    delay(2);
    return;
  }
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


// Raízes públicas ISRG X1 e X2, Amazon Root CA 1 e DigiCert Global Root G2.
// Se o servidor mudar de autoridade, atualize esta lista com a raiz do provedor.
const char MQTT_CERTIFICADO_CA[] = R"PEM(-----BEGIN CERTIFICATE-----
MIIFazCCA1OgAwIBAgIRAIIQz7DSQONZRGPgu2OCiwAwDQYJKoZIhvcNAQELBQAw
TzELMAkGA1UEBhMCVVMxKTAnBgNVBAoTIEludGVybmV0IFNlY3VyaXR5IFJlc2Vh
cmNoIEdyb3VwMRUwEwYDVQQDEwxJU1JHIFJvb3QgWDEwHhcNMTUwNjA0MTEwNDM4
WhcNMzUwNjA0MTEwNDM4WjBPMQswCQYDVQQGEwJVUzEpMCcGA1UEChMgSW50ZXJu
ZXQgU2VjdXJpdHkgUmVzZWFyY2ggR3JvdXAxFTATBgNVBAMTDElTUkcgUm9vdCBY
MTCCAiIwDQYJKoZIhvcNAQEBBQADggIPADCCAgoCggIBAK3oJHP0FDfzm54rVygc
h77ct984kIxuPOZXoHj3dcKi/vVqbvYATyjb3miGbESTtrFj/RQSa78f0uoxmyF+
0TM8ukj13Xnfs7j/EvEhmkvBioZxaUpmZmyPfjxwv60pIgbz5MDmgK7iS4+3mX6U
A5/TR5d8mUgjU+g4rk8Kb4Mu0UlXjIB0ttov0DiNewNwIRt18jA8+o+u3dpjq+sW
T8KOEUt+zwvo/7V3LvSye0rgTBIlDHCNAymg4VMk7BPZ7hm/ELNKjD+Jo2FR3qyH
B5T0Y3HsLuJvW5iB4YlcNHlsdu87kGJ55tukmi8mxdAQ4Q7e2RCOFvu396j3x+UC
B5iPNgiV5+I3lg02dZ77DnKxHZu8A/lJBdiB3QW0KtZB6awBdpUKD9jf1b0SHzUv
KBds0pjBqAlkd25HN7rOrFleaJ1/ctaJxQZBKT5ZPt0m9STJEadao0xAH0ahmbWn
OlFuhjuefXKnEgV4We0+UXgVCwOPjdAvBbI+e0ocS3MFEvzG6uBQE3xDk3SzynTn
jh8BCNAw1FtxNrQHusEwMFxIt4I7mKZ9YIqioymCzLq9gwQbooMDQaHWBfEbwrbw
qHyGO0aoSCqI3Haadr8faqU9GY/rOPNk3sgrDQoo//fb4hVC1CLQJ13hef4Y53CI
rU7m2Ys6xt0nUW7/vGT1M0NPAgMBAAGjQjBAMA4GA1UdDwEB/wQEAwIBBjAPBgNV
HRMBAf8EBTADAQH/MB0GA1UdDgQWBBR5tFnme7bl5AFzgAiIyBpY9umbbjANBgkq
hkiG9w0BAQsFAAOCAgEAVR9YqbyyqFDQDLHYGmkgJykIrGF1XIpu+ILlaS/V9lZL
ubhzEFnTIZd+50xx+7LSYK05qAvqFyFWhfFQDlnrzuBZ6brJFe+GnY+EgPbk6ZGQ
3BebYhtF8GaV0nxvwuo77x/Py9auJ/GpsMiu/X1+mvoiBOv/2X/qkSsisRcOj/KK
NFtY2PwByVS5uCbMiogziUwthDyC3+6WVwW6LLv3xLfHTjuCvjHIInNzktHCgKQ5
ORAzI4JMPJ+GslWYHb4phowim57iaztXOoJwTdwJx4nLCgdNbOhdjsnvzqvHu7Ur
TkXWStAmzOVyyghqpZXjFaH3pO3JLF+l+/+sKAIuvtd7u+Nxe5AW0wdeRlN8NwdC
jNPElpzVmbUq4JUagEiuTDkHzsxHpFKVK7q4+63SM1N95R1NbdWhscdCb+ZAJzVc
oyi3B43njTOQ5yOf+1CceWxG1bQVs5ZufpsMljq4Ui0/1lvh+wjChP4kqKOJ2qxq
4RgqsahDYVvTH9w7jXbyLeiNdd8XM2w9U/t7y0Ff/9yi0GE44Za4rF2LN9d11TPA
mRGunUHBcnWEvgJBQl9nJEiU0Zsnvgc/ubhPgXRR4Xq37Z0j4r7g1SgEEzwxA57d
emyPxgcYxn/eR44/KJ4EBs+lVDR3veyJm+kXQ99b21/+jh5Xos1AnX5iItreGCc=
-----END CERTIFICATE-----
-----BEGIN CERTIFICATE-----
MIICGzCCAaGgAwIBAgIQQdKd0XLq7qeAwSxs6S+HUjAKBggqhkjOPQQDAzBPMQsw
CQYDVQQGEwJVUzEpMCcGA1UEChMgSW50ZXJuZXQgU2VjdXJpdHkgUmVzZWFyY2gg
R3JvdXAxFTATBgNVBAMTDElTUkcgUm9vdCBYMjAeFw0yMDA5MDQwMDAwMDBaFw00
MDA5MTcxNjAwMDBaME8xCzAJBgNVBAYTAlVTMSkwJwYDVQQKEyBJbnRlcm5ldCBT
ZWN1cml0eSBSZXNlYXJjaCBHcm91cDEVMBMGA1UEAxMMSVNSRyBSb290IFgyMHYw
EAYHKoZIzj0CAQYFK4EEACIDYgAEzZvVn4CDCuwJSvMWSj5cz3es3mcFDR0HttwW
+1qLFNvicWDEukWVEYmO6gbf9yoWHKS5xcUy4APgHoIYOIvXRdgKam7mAHf7AlF9
ItgKbppbd9/w+kHsOdx1ymgHDB/qo0IwQDAOBgNVHQ8BAf8EBAMCAQYwDwYDVR0T
AQH/BAUwAwEB/zAdBgNVHQ4EFgQUfEKWrt5LSDv6kviejM9ti6lyN5UwCgYIKoZI
zj0EAwMDaAAwZQIwe3lORlCEwkSHRhtFcP9Ymd70/aTSVaYgLXTWNLxBo1BfASdW
tL4ndQavEi51mI38AjEAi/V3bNTIZargCyzuFJ0nN6T5U6VR5CmD1/iQMVtCnwr1
/q4AaOeMSQ+2b1tbFfLn
-----END CERTIFICATE-----
-----BEGIN CERTIFICATE-----
MIIDQTCCAimgAwIBAgITBmyfz5m/jAo54vB4ikPmljZbyjANBgkqhkiG9w0BAQsF
ADA5MQswCQYDVQQGEwJVUzEPMA0GA1UEChMGQW1hem9uMRkwFwYDVQQDExBBbWF6
b24gUm9vdCBDQSAxMB4XDTE1MDUyNjAwMDAwMFoXDTM4MDExNzAwMDAwMFowOTEL
MAkGA1UEBhMCVVMxDzANBgNVBAoTBkFtYXpvbjEZMBcGA1UEAxMQQW1hem9uIFJv
b3QgQ0EgMTCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBALJ4gHHKeNXj
ca9HgFB0fW7Y14h29Jlo91ghYPl0hAEvrAIthtOgQ3pOsqTQNroBvo3bSMgHFzZM
9O6II8c+6zf1tRn4SWiw3te5djgdYZ6k/oI2peVKVuRF4fn9tBb6dNqcmzU5L/qw
IFAGbHrQgLKm+a/sRxmPUDgH3KKHOVj4utWp+UhnMJbulHheb4mjUcAwhmahRWa6
VOujw5H5SNz/0egwLX0tdHA114gk957EWW67c4cX8jJGKLhD+rcdqsq08p8kDi1L
93FcXmn/6pUCyziKrlA4b9v7LWIbxcceVOF34GfID5yHI9Y/QCB/IIDEgEw+OyQm
jgSubJrIqg0CAwEAAaNCMEAwDwYDVR0TAQH/BAUwAwEB/zAOBgNVHQ8BAf8EBAMC
AYYwHQYDVR0OBBYEFIQYzIU07LwMlJQuCFmcx7IQTgoIMA0GCSqGSIb3DQEBCwUA
A4IBAQCY8jdaQZChGsV2USggNiMOruYou6r4lK5IpDB/G/wkjUu0yKGX9rbxenDI
U5PMCCjjmCXPI6T53iHTfIUJrU6adTrCC2qJeHZERxhlbI1Bjjt/msv0tadQ1wUs
N+gDS63pYaACbvXy8MWy7Vu33PqUXHeeE6V/Uq2V8viTO96LXFvKWlJbYK8U90vv
o/ufQJVtMVT8QtPHRh8jrdkPSHCa2XV4cdFyQzR1bldZwgJcJmApzyMZFo6IQ6XU
5MsI+yMRQ+hDKXJioaldXgjUkK642M4UwtBV8ob2xJNDd2ZhwLnoQdeXeGADbkpy
rqXRfboQnoZsG4q5WTP468SQvvG5
-----END CERTIFICATE-----
-----BEGIN CERTIFICATE-----
MIIDjjCCAnagAwIBAgIQAzrx5qcRqaC7KGSxHQn65TANBgkqhkiG9w0BAQsFADBh
MQswCQYDVQQGEwJVUzEVMBMGA1UEChMMRGlnaUNlcnQgSW5jMRkwFwYDVQQLExB3
d3cuZGlnaWNlcnQuY29tMSAwHgYDVQQDExdEaWdpQ2VydCBHbG9iYWwgUm9vdCBH
MjAeFw0xMzA4MDExMjAwMDBaFw0zODAxMTUxMjAwMDBaMGExCzAJBgNVBAYTAlVT
MRUwEwYDVQQKEwxEaWdpQ2VydCBJbmMxGTAXBgNVBAsTEHd3dy5kaWdpY2VydC5j
b20xIDAeBgNVBAMTF0RpZ2lDZXJ0IEdsb2JhbCBSb290IEcyMIIBIjANBgkqhkiG
9w0BAQEFAAOCAQ8AMIIBCgKCAQEAuzfNNNx7a8myaJCtSnX/RrohCgiN9RlUyfuI
2/Ou8jqJkTx65qsGGmvPrC3oXgkkRLpimn7Wo6h+4FR1IAWsULecYxpsMNzaHxmx
1x7e/dfgy5SDN67sH0NO3Xss0r0upS/kqbitOtSZpLYl6ZtrAGCSYP9PIUkY92eQ
q2EGnI/yuum06ZIya7XzV+hdG82MHauVBJVJ8zUtluNJbd134/tJS7SsVQepj5Wz
tCO7TG1F8PapspUwtP1MVYwnSlcUfIKdzXOS0xZKBgyMUNGPHgm+F6HmIcr9g+UQ
vIOlCsRnKPZzFBQ9RnbDhxSJITRNrw9FDKZJobq7nMWxM4MphQIDAQABo0IwQDAP
BgNVHRMBAf8EBTADAQH/MA4GA1UdDwEB/wQEAwIBhjAdBgNVHQ4EFgQUTiJUIBiV
5uNu5g/6+rkS7QYXjzkwDQYJKoZIhvcNAQELBQADggEBAGBnKJRvDkhj6zHd6mcY
1Yl9PMWLSn/pvtsrF9+wX3N3KjITOYFnQoQj8kVnNeyIv/iPsGEMNKSuIEyExtv4
NeF22d+mQrvHRAiGfzZ0JFrabA0UWTW98kndth/Jsw1HKj2ZL7tcu7XUIOGZX1NG
Fdtom/DzMNU+MeKNhJ7jitralj41E6Vf8PlwUHBHQRFXGU7Aj64GxJUTFy8bJZ91
8rGOmaFvE7FBcf6IKshPECBV1/MUReXgRPTqh5Uykw7+U0b6LJ3/iyK5S9kJRaTe
pLiaWN0bfVKfjllDiIGknibVb63dDcY3fe0Dkhvld1927jyNxF1WW6LZZm6zNTfl
MrY=
-----END CERTIFICATE-----
)PEM";
