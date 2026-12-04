/*  EXEMPLO DE CONFIGURAÇÃO
 *  1. Copie este arquivo com o nome  config.h  (na mesma pasta).
 *  2. Preencha com os seus dados.
 *  3. Nunca envie o config.h ao GitHub (ele já está no .gitignore).
 */
#pragma once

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
// Atenção: na placa ESP32 DevKit clássica o GPIO 3 é o RX da porta serial.
// Se o upload falhar, desconecte o fio DT durante a gravação ou use outro pino (ex.: 16).
#define HX711_PINO_DOUT   3
#define HX711_PINO_SCK    2
#define FATOR_CALIBRACAO  420.0f     // contagens por GRAMA. Valor inicial: CALIBRE a sua montagem.
#define PESO_MAXIMO_KG    5.0f       // referência da maquete
#define NUMERO_LEITURAS   5
#define INTERVALO_MS      1000UL

// ---------- Zeragem ----------
#define ZERAR_AO_LIGAR    1          // 1 = zera ao ligar (plataforma VAZIA)
#define OFFSET_FIXO       0L         // usado quando ZERAR_AO_LIGAR = 0 (valor mostrado no monitor serial)

// ---------- Relógio (NTP) ----------
#define FUSO_SEGUNDOS     (-3 * 3600)   // Pará: UTC-3
#define FUSO_TEXTO        "-03:00"
