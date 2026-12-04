# Roteiro para o SIEPE

## Fala curta (cerca de 3 minutos)
1. **Problema:** o gás costuma acabar sem aviso.
2. **Ideia:** acompanhar o peso e sinalizar o nível baixo.
3. **Maquete:** célula de carga → HX711 → ESP32 → MQTT → aplicativo.
4. **Demonstração:** colocar e retirar peso; mostrar o alerta abaixo de 15%.
5. **Limites:** protótipo acadêmico, 5 kg, sem certificação e sem detecção de vazamento.
6. **Futuro:** caixa-d'água, outros reservatórios, notificações.

## Perguntas prováveis
- **Para que serve o HX711?** Amplifica o sinal muito pequeno da célula e o converte em número.
- **Por que MQTT?** É um protocolo leve de publicação e inscrição, comum em IoT.
- **Por que média de 5 leituras?** Reduz oscilações.
- **Funciona em um botijão real?** Não nesta montagem: seriam necessários outra capacidade, desconto da tara, estrutura e certificação.
- **E sem internet?** O modo demonstração funciona offline após a primeira abertura. Dados reais precisam de rede até o broker.

## Checklist
- [ ] Logomarca oficial colocada
- [ ] Firmware compilado e testado na placa
- [ ] Balança calibrada com a estrutura final
- [ ] Broker testado na rede do evento (ou roteador próprio)
- [ ] Aplicativo instalado no celular e aberto uma vez com internet
- [ ] Histórico limpo antes de começar
- [ ] Carregador e cabos reservas

## Plano B
Se a rede falhar, use **Demonstração** e diga claramente ao público que os dados são simulados.
