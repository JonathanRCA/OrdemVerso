# OrdemVerso

**Sua jornada por HQs, mangás e animes, em ordem.**

Biblioteca pessoal para organizar títulos, acompanhar progresso, marcar favoritos e consultar guias de leitura e maratona. Site estático com Supabase para contas e sincronização em nuvem.

## Como executar

1. Clone o repositório:
   ```bash
   git clone https://github.com/JonathanRCA/OrdemVerso.git
   cd OrdemVerso
   ```
2. Abra `index.html` no navegador ou use a extensão Live Server no VS Code.

## Funcionalidades

- Biblioteca de HQs, mangás e animes.
- Pesquisa por título, universo/franquia e autor ou estúdio.
- Filtros por tipo e status.
- Cadastro e edição de títulos.
- Progresso individual e favoritos.
- Links externos para páginas de editoras e referências.
- Tema escuro e alternância para tema claro.
- Layout responsivo para celular e computador.
- Guias de leitura com etapas agrupadas por era/saga.
- Identificação de etapas essenciais, complementares e crossovers.
- Checklist e progresso de cada guia, sincronizados com a nuvem quando conectado.

## Estrutura

- `index.html` — estrutura da interface.
- `styles.css` — identidade visual e responsividade.
- `app.js` — biblioteca, filtros e progresso.
- `orders-data.js` — dados dos guias de leitura.
- Supabase — autenticação, biblioteca e progresso sincronizados.

## Guia inicial incluído

A primeira ordem catalogada é **Lanterna Verde — Era Geoff Johns (2004–2013)**, da minissérie *Rebirth* até a continuação nos Novos 52. Ela destaca histórias principais, material complementar e eventos que cruzam mais de uma série. A ordem é uma recomendação editorial; em eventos com várias revistas, o detalhe edição a edição pode variar conforme o guia consultado.

## Dados e privacidade

O site usa Supabase Auth para contas e PostgreSQL para sincronizar biblioteca e progresso entre dispositivos. Cada usuário acessa apenas seus próprios registros por políticas Row Level Security (RLS). O navegador mantém uma cópia local para uso sem login. O site não hospeda capítulos, volumes ou episódios; os links externos apontam para referências e páginas de editoras.

## Próximas evoluções

1. Acrescentar mais universos e franquias.
2. Expandir ordens com cronologia, publicação, sagas e autores.
3. Adicionar guias de anime com temporadas, filmes especiais, OVAs e episódios especiais.
4. Relacionar continuações, universos paralelos e crossovers.
5. Criar contas e sincronização em nuvem, se necessário.
