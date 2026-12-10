# Gestao Pastoral e Calendario Comunitario

## Perfis de acesso

`brothers` e um perfil tecnico exclusivo do modulo. Ele nao concede acesso a Lanchonete, Livraria ou Sistema. As permissoes do modulo sao administradas separadamente dos papeis pastorais. Uma conta pode ser vinculada a um cadastro de irmao; essa ligacao permite mostrar apenas o proprio perfil a uma ovelha e limitar o pastor as ovelhas sob sua responsabilidade. Admin global continua com acesso completo, mas os administradores do modulo nao recebem privilegios globais.

## Hierarquia

Papeis pastorais (`coordinator`, `pastor`, `sheep`) sao atribuicoes datadas em `brother_pastoral_roles`, independentes dos perfis tecnicos. `pastoral_coordinator_assignments` e `pastoral_assignments` mantem relacoes ativas e historicas. Uma ovelha pode ter varios pastores ao mesmo tempo; o indice unico cobre o par pastor-ovelha ativo. Ao atribuir um pastor a um grupo de oracao, os integrantes ativos passam a ser ovelhas desse pastor; o inverso ocorre ao encerrar o vinculo do pastor ou a participacao do integrante. A arvore e consultada dinamicamente e restringe nomes e ramos conforme a autorizacao.

Servicos e ministerios sao entidades proprias. `ministry_structure_nodes` permite criar niveis independentes por servico — coordenacoes, equipes ou niveis personalizados — e definir pai, responsavel, situacao e integrantes por periodo. O cadastro legado de integrante direto no servico permanece visivel na raiz da estrutura. Alteracoes ficam em `ministry_history` e `ministry_structure_history`.

Grupo de oracao e entidade comunitaria independente de servicos e da recorrencia do calendario. O proprio grupo armazena responsavel, dia e horario habituais, local, data de inicio e situacao. `brother_group_memberships` preserva participacoes por periodo; transferencias encerram o vinculo de origem e iniciam o de destino. `prayer_group_pastors` registra pastores vinculados sem substituir a lista de integrantes. `prayer_group_history` registra alteracoes do cadastro e dos vinculos.

## Organograma da Obra

`organizational_units` armazena uma hierarquia institucional configurável e `organizational_unit_assignments` vincula irmãos existentes a funções com início, encerramento e histórico. `ministries.organizational_unit_id` posiciona cada serviço na unidade correspondente; a estrutura interna e os integrantes continuam nas tabelas de ministérios existentes. A projeção `/api/organization/tree` combina esses dados com as relações pastorais existentes e apresenta grupos de oração em um ramo comunitário independente. Nenhuma unidade padrão é criada por migração: o administrador configura os níveis reais da missão.

`POST /api/organization/units` e `PATCH /api/organization/units/:id` criam e reorganizam unidades; `POST /api/organization/units/:id/responsibles` associa uma função; `PATCH /api/organization/responsibles/:id/end` encerra a vigência sem apagar o histórico. Essas alterações exigem `brothers:pastoral:manage` (também concedida efetivamente a administradores e coordenadores pastorais). Serviços continuam sob `brothers:ministries:manage`, com transferência e histórico de integrantes preservados.

## Calendario

`community_events` guarda compromissos compartilhados e privados e pode apontar para um servico ou grupo; `community_event_participants` controla acesso de participantes. Series semanais geram ocorrencias no intervalo consultado e `community_event_occurrences` permite ajustar, mover ou cancelar uma data sem alterar a serie. O horario habitual do grupo gera sua recorrencia comunitaria; `prayer_group_schedules` e `prayer_group_occurrences` mantem recorrencias e excecoes individuais.

Acompanhamentos pastorais continuam em `brother_followups`, separados de eventos comunitarios. O calendario mostra apenas titulo generico, data, horario e local; nunca retorna notas ou categoria privada. A pessoa vinculada ve o proprio compromisso. Coordenacao ve a estrutura inteira e pastores veem acompanhamentos das ovelhas vinculadas. Alteracoes de data, horario ou situacao geram historico sem duplicar o conteudo das notas.

Pastores podem organizar compromissos pessoais privados em `community_events` pelos endpoints `/api/pastoral/personal-events`; o backend fixa responsavel e visibilidade privada e restringe a edicao ao proprio usuario. A tela inicial do pastor prioriza suas ovelhas, acompanhamentos proximos e realizados, grupos relacionados e eventos autorizados da Obra. A visao geral da Obra retorna contagens e atividades conforme as permissoes sem expor dados pessoais por padrao.

### Calendarios externos

`calendar_feed_subscriptions` guarda no maximo uma assinatura por usuario, as categorias selecionadas e somente o SHA-256 do token. O endpoint publico `/api/calendar/feeds/:token.ics` revalida o usuario, as permissoes e cada compromisso em toda requisicao; acompanhamentos usam titulo generico e nao exportam notas nem nome do irmao. Revogar ou renovar o token invalida imediatamente o endereco anterior. A aplicacao remove o token do caminho nas linhas de log.

`PUT /api/calendar/me` salva categorias e cria o primeiro token; `POST /api/calendar/me/token` renova o endereco; `DELETE /api/calendar/me` revoga a assinatura. `GET /api/calendar/export.ics` gera exportacao pontual para 30 dias, 90 dias, 12 meses ou todos os eventos disponiveis, limitada pelas mesmas permissoes. Feed e exportacao usam iCalendar (RFC 5545), IDs estaveis, recorrencias semanais, excecoes, cancelamentos, ETag e Last-Modified.

Em producao, configure `CALENDAR_FEED_BASE_URL` com a URL publica HTTPS da API, incluindo `/api`. Se TLS terminar em proxy reverso, configure `TRUST_PROXY` para que o Express confirme que o acesso ao feed chegou por HTTPS. O token e uma credencial: mostre-o somente ao gerar/renovar e nao o inclua em tickets, capturas ou mensagens.

## Contas do modulo

`POST /api/pastoral/users` cria usuario com o unico perfil tecnico `brothers`, vincula um cadastro e define permissoes do modulo. `GET /api/pastoral/users`, `PATCH /api/pastoral/users/:id` e `POST /api/pastoral/users/:id/reset-password` administram acessos exclusivos, ativacao e redefinicao de senha. A senha temporaria exige troca no primeiro acesso.

## Rotas principais

- `/api/pastoral/overview` e `/home`: resumo agregado da Obra e inicio contextual do usuario.
- `/api/brothers`: cadastro, grupos, servicos e acompanhamentos; leitura de acompanhamentos e cadastro permanecem separados.
- `/api/brothers/groups`: cadastro e filtros de grupos por servico, responsavel, dia e situacao; subrotas de membros permitem adicionar, remover e transferir integrantes com historico.
- `/api/brothers/ministries/:id/structure`: hierarquia e integrantes de um servico, com subrotas para criar e editar niveis e atribuir integrantes.
- `/api/pastoral/me`: dados permitidos do proprio cadastro vinculado.
- `/api/pastoral/orgchart`, `/roles`, `/assignments` e `/coordinator-assignments`: estrutura, papeis e vinculos historicos.
- `/api/pastoral/calendar`, `/events`, `/personal-events` e `/groups/:id/schedules`: calendario, eventos comunitarios e pessoais e recorrencias.
- `/api/pastoral/appointments`: agendamento, reagendamento e historico de acompanhamentos restritos.
- `/api/pastoral/users`: contas exclusivas do modulo e suas permissoes.

Todas as rotas validam permissoes no backend. Logs de `/api/brothers` e `/api/pastoral` omitem corpo e query string para proteger dados pessoais; logs dos feeds ocultam o token do caminho. As telas usam listas, divisores e controles com area de toque ampliada; a grade mensal e apresentada em telas maiores e o celular prioriza a lista cronologica.

## Limites atuais

Participantes de eventos podem ser vinculados via API e pela tela de cadastro. O vocabulario de situacao comunitaria e categoria pastoral continua aberto. Antes de uso com dados reais, definir finalidade, base legal, retencao, correcao/exclusao e responsaveis pelo tratamento de dados sensiveis conforme LGPD.

## Fotos e importação do Quadrante

O cadastro permite enviar ou substituir a foto do irmão. `PUT /api/brothers/:id/photo` recebe JPEG, PNG ou WebP de até 5 MB, normaliza a imagem e a armazena fora da pasta pública em `database/uploads/brothers/`. Fotos enviadas pelo cadastro são preservadas em importações futuras quando a planilha não trouxer uma foto para aquela pessoa; uma foto ancorada na planilha prevalece sobre a enviada manualmente. O endpoint de leitura exige autenticação e `brothers:read`; a listagem e as telas carregam a imagem com o token. O diretório está no `.gitignore` e não deve ser incluído em backups versionados.

Somente o perfil **Admin** pode abrir **Gestão de Irmãos → Importar planilha** e enviar o arquivo `.xlsx` (`POST /api/brothers/import-workbook` exige `requireRole('admin')`). A rotina lê a aba `OBRA`: nomes completos na coluna C, nascimento na coluna D, fotos incorporadas ancoradas na coluna B, serviços nas colunas F e G e grupos na coluna J. Cada foto é vinculada pela posição visual na coluna B (âncora `row` + `rowOff` considerando a altura real das linhas de foto) à pessoa daquela linha; a identidade usa nome normalizado + data de nascimento para distinguir homônimos e mesclar linhas repetidas da mesma pessoa. Novos nomes são cadastrados com os dados disponíveis na planilha; homônimos ambíguos no banco (mesmo nome sem data que os separe) interrompem a importação para revisão. Fotos manuais e cadastros fora da planilha são preservados; só quem recebe foto na planilha passa a `?source=quadrant`. Serviços e grupos ausentes são criados automaticamente a partir dos nomes canônicos da planilha (funções de coordenação e núcleo continuam nos vínculos). O papel pastoral é atribuído quando o serviço nas colunas F ou G é exatamente `Pastoreio`. Fotos sem nome ou fora da coluna B não são vinculadas. O arquivo recebido fica em memória e não é persistido no servidor nem no Git. Antes da atualização é criado um backup local do banco.

Se o nome do arquivo for exatamente `Quadrante Difusão de São José dos Campos - 2026.xlsx`, após a sincronização da aba `OBRA` o backend monta o organograma institucional SJC 2026 (`organizationSeedService.seedSjcOrganizationChart`), atualiza a Visão Obra e reconstrói o canvas. Outros nomes de arquivo importam só o cadastro. Esta importação sincroniza o cadastro básico, fotos, serviços, grupos e papel pastoral da aba `OBRA`; não importa as demais abas. O script de linha de comando `backend/scripts/syncQuadrantWorkbook.js` continua disponível para auditoria e sincronização de datas, fotos e papel pastoral; sem `--apply`, ele apenas apresenta a auditoria. Para remount manual do organograma em banco de desenvolvimento: `npm run seed:org` em `backend/`.

## Fronteiras da interface

`PastoralWorkspace.jsx` coordena as áreas e seus carregamentos. `ModuleNavigation.jsx` concentra a navegação principal e as subseções; `BrothersManager.jsx` mantém operações e estado de cadastro, enquanto `BrotherDirectory.jsx`, `BrotherForm.jsx`, `BrotherProfile.jsx` e `BrotherAvatar.jsx` cuidam da listagem, formulário, perfil e foto protegida. A agenda fica em `CommunityCalendar.jsx`; as regras de visibilidade do cliente ficam em `brothers/access.js` e continuam espelhando as permissões aplicadas no backend. A rota de importação delega o processamento a `brotherWorkbookImportService.js` e mantém o contrato HTTP existente.
