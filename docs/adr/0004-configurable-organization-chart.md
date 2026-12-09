# 0004 - Organograma institucional configuravel

## Status

Aceito

## Contexto

A Obra precisa de uma visualizacao hierarquica que possa refletir comunidades, missoes e outros niveis institucionais sem pressupor uma estrutura universal. Irmaos, servicos, equipes, grupos de oracao e relacoes pastorais ja possuem cadastros e historicos proprios. Duplicar essas pessoas ou relacionamentos no organograma criaria divergencia e tornaria transferencias dificeis de auditar.

## Decisao

Manter `organizational_units` como hierarquia institucional configuravel, com responsaveis ligados a irmaos existentes por atribuicoes datadas. Associar servicos a uma unidade organizacional sem mover seus cadastros, integrantes ou niveis internos para uma tabela paralela. Compor a arvore de leitura a partir dos dados existentes de servicos, grupos e relacoes pastorais.

Grupos de oracao permanecem independentes de servicos. A arvore os apresenta em um ramo comunitario proprio. Unidades nao sao pre-populadas por migracao, pois a configuracao deve corresponder a realidade da Obra. Alteracoes com varias relacoes de dados devem usar transacoes e manter o historico/auditoria existente.

## Consequencias

- A hierarquia institucional pode ser criada e reorganizada sem migracoes para cada novo nivel.
- Cada pessoa continua tendo um unico cadastro de irmao; os vinculos e funcoes mantem vigencia e historico.
- Servicos sem unidade continuam visiveis em uma lista separada ate serem posicionados.
- A API verifica permissao antes de retornar ou alterar os ramos da arvore.
- O frontend monta a navegacao a partir da projecao da API, sem criar entidades locais duplicadas.
