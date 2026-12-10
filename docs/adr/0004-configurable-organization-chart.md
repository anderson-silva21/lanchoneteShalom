# 0004 - Organograma institucional configuravel

## Status

Aceito

## Contexto

A Obra precisa de uma visualizacao hierarquica que possa refletir comunidades, missoes e outros niveis institucionais sem pressupor uma estrutura universal. Irmaos, servicos, equipes, grupos de oracao e relacoes pastorais ja possuem cadastros e historicos proprios. Duplicar essas pessoas ou relacionamentos no organograma criaria divergencia e tornaria transferencias dificeis de auditar. Outras difusoes e missoes precisam montar o organograma delas na mesma instalacao, com aparencia propria e exportacao para impressao/compartilhamento.

## Decisao

Manter `organizational_units` como hierarquia institucional configuravel, com responsaveis ligados a irmaos existentes por atribuicoes datadas. Associar servicos a uma unidade organizacional sem mover seus cadastros, integrantes ou niveis internos para uma tabela paralela. Compor a arvore de leitura a partir dos dados existentes de servicos, grupos e relacoes pastorais.

Persistir a aparencia da Visao Obra nas proprias unidades (`board_accent`, `board_soft`, `board_icon`, `board_order`) e o branding textual em `organization_board_settings` (eyebrow, titulo, rodape), com um organograma por instalacao. A Visao Obra edita estrutura e aparencia; a Edicao livre permanece como canvas de posicoes e ligacoes. Exportacao PNG/PDF e feita no cliente a partir do DOM do board.

Grupos de oracao permanecem independentes de servicos. A arvore os apresenta em um ramo comunitario proprio. Unidades nao sao pre-populadas por migracao, pois a configuracao deve corresponder a realidade da Obra. Alteracoes com varias relacoes de dados devem usar transacoes e manter o historico/auditoria existente.

## Consequencias

- A hierarquia institucional pode ser criada e reorganizada sem migracoes para cada novo nivel.
- Cada pessoa continua tendo um unico cadastro de irmao; os vinculos e funcoes mantem vigencia e historico.
- Servicos sem unidade continuam visiveis em uma lista separada ate serem posicionados.
- A API verifica permissao antes de retornar ou alterar os ramos da arvore.
- O frontend monta a navegacao a partir da projecao da API, sem criar entidades locais duplicadas.
- O organograma visual e um canvas persistido (`organization_chart_*`) com posicoes e ligacoes funcionais; ligacoes hierarquicas no canvas disparam as mesmas mutacoes canonicas de unidades, servicos e responsaveis.
- Cores, icones e ordem dos setores na Visao Obra sao editaveis e sobrevivem a recargas.
- Qualquer missao/difusao na instalacao pode montar o organograma dela sem hardcode de SJC.
- Importacao Admin do arquivo exatamente nomeado `Quadrante Difusão de São José dos Campos - 2026.xlsx` dispara um seed opcional (`organizationSeedService`) que monta a estrutura SJC 2026; outros arquivos nao alteram o organograma.
- PNG e PDF sao gerados no navegador a partir do board renderizado.
