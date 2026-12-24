# Publicar o NexPage CRM pelo navegador

O CRM tem 47 arquivos e o maior tem menos de 0,1 MB. O limite do GitHub é de 100 arquivos por envio e 25 MB por arquivo, então **existe um único lote: `LOTE-1`**.

| Lote | Arquivos | Onde enviar |
|---|---|---|
| `LOTE-1` | 47 | Na raiz do repositório (a página inicial dele) |

## Antes de enviar

Em 23/12/2026, o repositório `gbbdantas-cpu/Dash-Board` **já tinha exatamente estes arquivos**. Se for usar esse repositório, pule para "Ligar no Render". O envio abaixo serve para um repositório novo, para o `nexpage-crm` (que está desatualizado) ou para repor arquivos.

## Enviar ao GitHub

1. Clique com o botão direito no ZIP e escolha **Extrair tudo**. Não arraste arquivos de dentro do ZIP fechado.
2. No Chrome ou no Edge, abra https://github.com e entre na sua conta.
3. Para um repositório novo: **+**, **New repository**, marque **Private**, marque a opção de criar um **README** e confirme. O README será substituído pelo do CRM.
4. Na página inicial do repositório, confira se a ramificação mostrada é **main**. Clique em **Add file** e **Upload files**.
5. No Explorador de Arquivos, **entre** na pasta `LOTE-1` e aperte **Ctrl+A**. Devem aparecer selecionados:
   - 4 pastas: `.github`, `ferramentas`, `servidor`, `site`
   - 7 arquivos: `.dockerignore`, `.env.example`, `.gitignore`, `Dockerfile`, `package.json`, `README.md`, `render.yaml`
6. Arraste tudo para a área de envio do GitHub. Não use **choose your files**: esse botão não leva as pastas.
7. Espere a lista terminar de carregar. Os nomes devem aparecer com o caminho, como `servidor/api.mjs` e `site/js/app.js`. Se aparecer `LOTE-1/servidor/...`, cancele: você arrastou a pasta em vez do conteúdo dela.
8. Escreva uma mensagem, como "NexPage CRM", escolha **Commit directly to the main branch** e clique em **Commit changes**.

## Conferir

- A página inicial do repositório deve mostrar as 4 pastas e os 7 arquivos acima, sem nenhuma pasta `LOTE-1`.
- Se `.github` não aparecer: **Add file**, **Create new file**, digite `.github/workflows/testes.yml` no nome, cole o conteúdo do arquivo de mesmo nome em `LOTE-1` e confirme.
- Em **Actions**, o fluxo **Testes** deve ficar verde. O Render só publica sozinho quando ele passa.

## Ligar no Render

1. Em https://dashboard.render.com, escolha **New**, **Blueprint** e o repositório. Confira o preço antes de confirmar: o disco permanente exige plano pago.
2. Quando terminar, abra o serviço, vá em **Environment** e copie o valor de `CODIGO_INSTALACAO`.
3. Abra o endereço `.onrender.com` e crie a conta de administrador com esse código.

O CRM publicado começa vazio, com os segmentos padrão. Para levar seus leads, use **Configurações**, **Cópias de segurança** no CRM do computador, baixe uma cópia e restaure-a na mesma tela do CRM publicado. **Nunca envie essa cópia ao GitHub.**

## O que ficou de fora

- `dados/`: banco com os leads, contas e cópias.
- `index.html` da raiz: CRM antigo, com leads reais dentro. O `site/index.html` é a página do CRM novo e está incluído.
- `.git/`, `.claude/` e o pacote anterior `Dash-Board-GitHub-Ready`.

O CRM não usa pacotes do npm, por isso não há `node_modules` nem etapa de compilação.
