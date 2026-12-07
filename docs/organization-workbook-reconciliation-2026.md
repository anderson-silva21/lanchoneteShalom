# Reconciliação da planilha Quadrante 2026

## Escopo e fonte

A planilha `Quadrante Difusão de São José dos Campos - 2026.xlsx` é a referência usada para a carga local. O arquivo permanece fora do Git pelo `.gitignore`. O banco auditado foi `database/lanchonete.dev.sqlite`; nenhum banco remoto foi acessado.

## Estrutura inspecionada

| Aba | Linhas usadas | Colunas | Mesclagens | Comentários | Fórmulas | Imagens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| OBRA | 101 | 26 | 0 | 0 | 97 | 79 |
| ANIVERSÁRIOS | 115 | 26 | 0 | 0 | 0 | 0 |
| PRIMEIRO ANÚNCIO | 29 | 5 | 2 | 0 | 0 | 0 |
| PASTOREIO | 18 | 3 | 0 | 0 | 0 | 0 |
| CEV | 7 | 3 | 0 | 0 | 0 | 0 |
| PROVIDÊNCIA | 16 | 5 | 2 | 0 | 0 | 0 |

`OBRA` tem 100 ocorrências e 98 nomes distintos. Uma pessoa aparece em três linhas com serviços distintos. Os nomes completos distintos dessa aba têm correspondência no cadastro local.

## Divergências e alterações aplicadas

- 94 datas de nascimento divergiam da data Excel por um dia. A conversão anterior interpretava a data civil como horário local. As 98 pessoas da aba principal agora usam a data UTC do valor Excel; os campos sem data na planilha permanecem sem data.
- 83 vínculos atuais de grupo da aba `OBRA` correspondem aos vínculos no banco. O banco tem um vínculo adicional vindo da aba `PASTOREIO`.
- Os 98 vínculos de serviço da aba principal estão representados. As funções `Núcleo` e `Acompanhador` permanecem identificadas no serviço correspondente; `Gestor Financeiro` está ligado à responsabilidade da unidade financeira.
- Registros abreviados de Igor e Marcelo foram inativados após correspondência contextual com nomes completos da planilha. O registro de Theresa, ausente das abas, também foi inativado e sua responsabilidade encerrada. `Heleana` permanece como aparece na aba `PASTOREIO`.
- Adrielle foi registrada como coordenadora do Pastoreio. Os nove vínculos do serviço sem função definida receberam o rótulo explícito `Pastoreio`; as funções existentes de coordenação e núcleo foram preservadas. Não há atribuições pastor–ovelha ativas porque as abreviações da coluna `Acompanhador` não permitem identificar todas as pessoas com segurança suficiente.

## Fotos e LGPD

As 79 imagens foram conferidas pelas âncoras da aba `OBRA`: 76 estão na coluna `Foto` e três na coluna anterior; quatro âncoras da coluna `Foto` não têm nome na linha. As três imagens fora da coluna `Foto` e as quatro sem pessoa identificável não foram vinculadas. Das imagens associadas a linhas nomeadas, 63 pessoas tiveram vínculo único por nome completo normalizado e contexto de grupo.

Os arquivos foram convertidos para WebP em `database/uploads/brothers/`, ignorado pelo Git. O mapa com nomes e caminhos públicos foi removido. A API serve cada imagem apenas a usuários autenticados com `brothers:read`, sem cache compartilhado. O avatar usa iniciais se o arquivo não estiver disponível.

## Divergências da própria fonte que continuam pendentes

- A coordenação da Lanchonete difere entre `OBRA` e `PROVIDÊNCIA`.
- A coordenação da Livraria difere entre `OBRA` e `PROVIDÊNCIA`; a segunda aba fornece apenas o primeiro nome para essa pessoa.
- `PASTOREIO` e `CEV` incluem grupos e participantes com nomes abreviados que não coincidem com a classificação de grupos em `OBRA`. As abas também variam a grafia de um grupo. Esses vínculos não foram criados por aproximação.
- A aba `ANIVERSÁRIOS` diverge de `OBRA` em duas datas. `OBRA` foi usada para as datas do cadastro principal, conforme a regra da fonte única.

Esses casos dependem de uma decisão sobre qual registro da própria planilha prevalece ou de nomes completos que a planilha não fornece. O banco local preserva os vínculos existentes que não foram substituídos por uma correspondência segura.
