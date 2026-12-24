# NexPage CRM

Gestão de leads e prospecção da NexPage, com um CRM para cada segmento, funil comercial, projetos, financeiro e relatórios.

## Como usar

Precisa só do Node 22.13 ou mais novo. Não há pacotes para instalar.

```
npm start
```

Abra http://localhost:8090. No primeiro acesso você cria a conta de administrador, e isso só funciona no próprio computador onde o CRM está instalado.

Na primeira vez, os 54 leads do `index.html` entram no segmento **Padarias e confeitarias**. O `index.html` não é alterado e continua abrindo sozinho no navegador.

## Trazer status, favoritos e notas do CRM antigo

Eles ficavam salvos só no navegador, então precisam ser levados uma vez:

1. Abra o `index.html` no mesmo navegador de sempre e use **Backup**, **Baixar backup**.
2. No CRM novo, vá em **Configurações**, **Cópias de segurança**, **Enviar backup antigo**.

Nada do que já está no CRM novo é apagado, e um lead que já avançou de etapa não volta.

## Importar empresas

Arraste um ou vários arquivos para **Importações**, para o cartão de um segmento ou use o botão **Importar** dentro do CRM dele. São aceitos CSV, XLSX, XLS, JSON, TSV e TXT com dados estruturados, até 20 MB cada, 20 arquivos e 60 mil linhas por vez.

- As colunas são reconhecidas em português, inglês, francês e espanhol, pelo nome ou pelo conteúdo. O que não for reconhecido pode ser associado à mão.
- Em **Importações**, cada empresa vai para o segmento da categoria dela. Segmentos que faltam são sugeridos, e o que gera dúvida espera a sua confirmação. Pelo cartão ou pelo CRM de um segmento, tudo vai para ele.
- Uma empresa já cadastrada é reconhecida pelo CID ou Place ID do Google. Sem eles, pelo mesmo nome na mesma cidade ou pelo mesmo telefone.
- Por padrão, a importação só completa o que falta e renova nota e avaliações. Dá para escolher trocar pelos dados do arquivo ou não alterar.
- Status, favoritos, observações e histórico nunca mudam, e um campo vazio no arquivo não apaga nada.

**Desfazer:** o histórico permite desfazer uma importação. As empresas novas saem e as atualizadas voltam ao que eram. O que já recebeu contato, nota, status ou projeto fica. Importações feitas antes desta versão não podem ser desfeitas.

**Site:** há três situações diferentes para quem não tem site no cadastro.

- *Não verificado*: a planilha não tinha essa informação. Não soma pontos.
- *Sem site informado*: a planilha tinha a coluna, mas sem site próprio. Confira antes de abordar.
- *Sem site*: alguém da equipe confirmou nos detalhes da empresa.
## Onde ficam os dados

- `dados/crm.db`: todos os registros (SQLite).
- `dados/copias/`: uma cópia por dia e outra antes de importar, desfazer, restaurar ou atualizar o CRM. Baixe uma de vez em quando e guarde fora deste computador.
- `dados/original/`: cópia do `index.html` feita antes da migração.

As fotos são carregadas do Google e precisam de internet.

## Publicar na internet

O GitHub guarda o código e roda os testes. O **GitHub Pages não serve** para este CRM: ele só entrega páginas prontas, sem login de verdade, sem banco e sem servidor. O CRM vai para uma hospedagem com servidor e disco, ligada a este repositório. O `render.yaml` já traz tudo configurado para o Render.

1. Crie a conta em https://render.com e conecte o seu GitHub.
2. Escolha **New**, **Blueprint** e este repositório. Confira o preço mostrado antes de confirmar: o disco permanente exige plano pago.
3. Quando terminar, abra o serviço, vá em **Environment** e copie o valor de `CODIGO_INSTALACAO`.
4. Abra o endereço `.onrender.com` do serviço e crie a conta de administrador com esse código.
5. No CRM deste computador, em **Configurações**, **Cópias de segurança**, crie e baixe uma cópia. No CRM novo, envie esse arquivo na mesma tela e use **Restaurar**. As contas de acesso não vão na cópia.

Depois disso, cada envio ao GitHub publica sozinho quando os testes passam. Use só um dos dois CRMs no dia a dia: eles não sincronizam entre si.

O `Dockerfile` funciona em qualquer hospedagem com contêiner, disco permanente em `/app/dados` e HTTPS. Fora do Render, defina também `SITE_URL`, `CONFIAR_PROXY=1` e `CODIGO_INSTALACAO`.

## Acesso e privacidade

- **Administrador** faz tudo. **Comercial** cadastra, edita, importa e exporta. **Somente leitura** consulta.
- O CRM atende só este computador. Para abrir em outros aparelhos, copie `.env.example` para `.env` e ajuste. Fora da sua rede, use HTTPS.
- `dados/`, `.env`, planilhas e o `index.html` original têm informações de clientes e leads. O `.gitignore` já os deixa fora do repositório.

## Para quem for mexer no código

```
npm test
```

- `servidor/`: regras, banco, importação e API. Os testes usam bancos temporários, nunca os dados reais, e empresas fictícias quando o `index.html` original não está na pasta.
- `site/`: as telas. As animações usam o Motion (licença MIT), incluído em `site/js/motion.js`. A marca está em `site/imagens/marca.svg`; troque o arquivo para usar o logo oficial.
