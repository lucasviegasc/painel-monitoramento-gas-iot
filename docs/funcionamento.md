# Funcionamento

![Etapas do ESP32](../assets/images/illustrations/esp32.svg)

## Cálculo

`percentual = arredondar(peso limitado entre 0 e 5 kg ÷ 5 × 100)`

| Percentual | Situação |
|---|---|
| 90 a 100% | NÍVEL ALTO |
| 16 a 89% | NÍVEL ESTÁVEL |
| 0 a 15% | NÍVEL BAIXO (com alerta) |

O painel recalcula percentual e status a partir do peso, para que os dois nunca se contradigam.

## Peso bruto × gás disponível

O valor medido é o **peso total sobre o sensor** (depois da zeragem). Em um botijão real, o recipiente de aço pesa bastante mesmo vazio. A conta correta seria:

`gás (%) = (peso bruto − tara do recipiente) ÷ capacidade nominal de gás × 100`

A tara costuma vir gravada no botijão. Essa adaptação **não está implementada** e exigiria outro sensor, estrutura mecânica adequada e cuidados de segurança. Uma célula de 5 kg não suporta um botijão doméstico.

Na maquete, a plataforma é descontada pela zeragem, mas continua ocupando parte da capacidade física da célula.

## Estados no modo ESP32

| Indicação | Significado |
|---|---|
| Não configurado | Falta informar o broker |
| Conectando | Tentando chegar ao broker |
| Aguardando ESP32 | Broker conectado, sem leitura |
| Recebendo dados | Leituras recentes |
| Dados antigos | Mais de 10 s sem leitura |
| Falha no sensor | ESP32 relatou problema no HX711 |
| ESP32 offline | Broker publicou a "última vontade" |
| Desconectado | Sem conexão com o broker |

## Alertas

Nível baixo, perda de conexão, falha de leitura, dados desatualizados, sobrecarga, mensagem inválida e recuperação. Eles só são gerados com o aplicativo aberto; não há notificações push.

## Histórico

Fica no navegador (até 3000 registros). Um registro é criado quando o status muda, o peso varia 0,05 kg ou passam 5 s. Cada um é marcado como **Real** ou **Simulado**. "Real" significa recebido por MQTT sem a marca `simulado`: o painel não tem como provar que o remetente é um equipamento físico. Proteja o broker com usuário e senha.
