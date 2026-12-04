# Instalação e publicação

## Executar no computador
Na pasta do projeto:

```
python -m http.server 8000
```

Abra <http://localhost:8000>. Abrir o `index.html` com duplo clique mostra a interface, mas sem instalação PWA nem uso offline.

## Testes
Com Node.js 18 ou superior: `node --test tests/*.test.js`

## Colocar a logomarca oficial
Substitua `assets/images/logo-ifpa.jpg` pela imagem oficial do IFPA Campus Bragança, **com esse mesmo nome**, em formato JPG. Hoje o arquivo é apenas um aviso de "inserir logomarca".

Arquivos que começam com ponto (`.gitignore`, `.nojekyll`) podem ficar ocultos no seu computador. Confira que `esp32/config.h` **não** foi enviado, principalmente no envio pelo site, que ignora o `.gitignore`.

## Instalar como aplicativo
- **Android / Chrome:** menu ⋮ → *Instalar app* (ou botão na tela Sobre).
- **iPhone / Safari:** Compartilhar → *Adicionar à Tela de Início*.
- **Computador / Chrome ou Edge:** ícone de instalação na barra de endereço.

## Atualizações
O Service Worker busca primeiro na rede. Ao publicar mudanças, recarregue a página. Se adicionar arquivos, inclua-os na lista do `sw.js` e mude o número em `CACHE`.

## Configurar
- Broker: ícone de ajustes no topo.
- Faixas, limite e tempos: `js/config.js` (altere também o firmware, se mudar o limite ou as faixas).
- Cores: variáveis no início de `css/style.css`.
