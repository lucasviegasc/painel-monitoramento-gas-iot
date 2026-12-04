# Calibração

O fator `420.0` é apenas um **ponto de partida**. Cada célula e montagem tem o seu.

## Você vai precisar
- Montagem final já fixada (célula presa por um lado em cada placa, com folga para fletir; a seta indica o sentido da força).
- Um peso conhecido entre 1 e 4 kg (ex.: pacote fechado, conferido em outra balança). A embalagem também pesa.

## Método A — pela conta (funciona com qualquer pino)
1. Deixe a plataforma **vazia** e ligue o ESP32 (`ZERAR_AO_LIGAR 1`).
2. Abra o monitor serial (115200).
3. Coloque o peso conhecido e espere estabilizar.
4. Anote `Contagens (sem o zero)`.
5. Calcule: **fator = contagens ÷ massa em gramas**.
   Exemplo fictício, só para mostrar a conta: 840000 ÷ 2000 g = 420.
6. Escreva o resultado em `FATOR_CALIBRACAO` no `config.h` e grave novamente.

Fator negativo é normal quando a célula está invertida ou A+/A− trocados.

## Método B — por comando serial
Disponível quando DT **não** está no GPIO 3 da ESP32 clássica.
1. Plataforma vazia: envie `t`.
2. Coloque o peso e envie `c 2000` (massa em gramas).
3. Copie o novo fator para o `config.h` (ele não fica salvo na placa).

Configure o monitor serial para enviar "Nova linha".

## Verificação
| Massa de referência | Leitura | Erro |
|---|---|---|
| 0 g | | |
| 500 g | | |
| 1000 g | | |
| 2000 g | | |
| 4000 g | | |

Preencha com as **suas** medições (é um bom material para o banner). Repita a calibração se mudar a estrutura.

## Zeragem sem retirar o botijão
Com `ZERAR_AO_LIGAR 1`, reiniciar com peso sobre a plataforma zera esse peso. Para evitar: zere vazia uma vez, copie o `Offset` mostrado para `OFFSET_FIXO` e use `ZERAR_AO_LIGAR 0`.

## Cuidado
Nunca passe de 5 kg (plataforma + maquete + carga). O limite do software não protege a célula fisicamente.
