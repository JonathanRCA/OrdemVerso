# OrdemVerso

**Sua jornada por HQs, mangás e animes, em ordem.**

Biblioteca pessoal para organizar títulos, acompanhar progresso, marcar favoritos e guardar links oficiais. Esta primeira versão é um site estático, sem dependências de instalação.

## Como executar

1. Clone o repositório:
   ```bash
   git clone https://github.com/JonathanRCA/OrdemVerso.git
   cd OrdemVerso
   ```
2. Abra `index.html` no navegador. Também funciona com a extensão Live Server no VS Code.

## Funcionalidades

- Catálogo pessoal de HQs, mangás e animes.
- Pesquisa por título, universo/franquia e autor ou estúdio.
- Filtros por tipo e status.
- Estatísticas de títulos concluídos, em andamento e planejados.
- Cadastro e edição de títulos.
- Acompanhamento de progresso e favoritos.
- Links externos para páginas oficiais.
- Tema escuro e alternância para tema claro.
- Layout responsivo para celular e computador.
- Salvamento local no navegador via `localStorage`.

## Estrutura

- `index.html` — estrutura da interface.
- `styles.css` — identidade visual e responsividade.
- `app.js` — biblioteca, filtros e persistência local.

## Observação

Os dados ficam salvos no navegador e aparelho em que o site é utilizado; ainda não existe sincronização entre dispositivos. O site não hospeda capítulos, volumes ou episódios. Use links de fontes oficiais.

## Próximas etapas

1. Catálogo detalhado por universos e franquias.
2. Ordens recomendadas por cronologia, publicação, saga e autor.
3. Relações entre continuações, especiais, OVAs e crossovers.
4. Integração com bases externas para enriquecer os títulos.
5. Contas e sincronização em nuvem, se necessário.
