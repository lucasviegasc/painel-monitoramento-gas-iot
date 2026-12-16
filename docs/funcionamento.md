# Funcionamento

![Etapas do ESP32](../assets/images/illustrations/esp32.svg)

## Cálculo

Na miniatura, o ESP32 arredonda a massa medida ao grama e limita a escala entre 0 e 300 g. O painel apresenta o peso equivalente:

`peso equivalente (kg) = massa (g) × 28 ÷ 300`

`percentual = massa (g) ÷ 300 × 100`

| Massa medida | Percentual | Situação | LED |
|---|---|---|---|
| 271 a 300 g | acima de 90% até 100% | NÍVEL ALTO | Azul |
| 48 a 270 g | 16% a 90% | NÍVEL ESTÁVEL | Verde |
| 0 a 47 g | abaixo de 16% | NÍVEL BAIXO | Vermelho |

O painel recalcula o percentual pelo peso equivalente enviado pelo firmware. O firmware informa a massa medida no campo `peso_real_g`, inclusive para diagnosticar sobrecarga. Mensagens antigas (0–5 kg) são convertidas proporcionalmente e identificadas; seus limites locais podem diferir da lógica atual.

## Escala didática

Use somente miniaturas impressas em 3D com pesos inertes. Os 28 kg são uma equivalência visual da demonstração, não uma medição de GLP. A plataforma é descontada pela zeragem; a massa da miniatura e seu preenchimento entram na leitura.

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

