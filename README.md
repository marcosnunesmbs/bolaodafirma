# Bolão da Firma

O organizador cadastra os participantes e cria os bolões dentro do site. Cada participante entra com código
por e-mail, assina o termo e vota. As dezenas mais votadas formam uma única aposta.

## Rodar no seu computador
    npm install
    copy .env.example .env     (preencha o .env)
    npm start

Abra http://localhost:3000. Sem SMTP configurado, o código de acesso aparece no terminal.
O `npm start` gera a interface e sobe o site. Para desenvolver, use `npm run dev`: tela e servidor atualizam sozinhos.
Testes: `npm test`.

## Publicar no Coolify
- Build Pack **Docker Compose**, arquivo `docker-compose.yml`. A porta interna vem de `APP_PORT` (padrão 3000); use a mesma no domínio, por exemplo `https://seu-dominio:3457` com `APP_PORT=3457`.
- Preencha `SECRET_KEY`, `ADMIN_EMAIL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` e `SMTP_FROM`.
- O volume `bolao-dados` guarda o banco. Apagá-lo apaga votos e assinaturas.
- Use HTTPS (o cookie de sessão só funciona assim em produção).

## Uso
1. Entre com o e-mail de `ADMIN_EMAIL` (o único que fica no `.env`).
2. Em **Participantes**, cadastre as pessoas. Só entra no site quem está cadastrado.
3. Em **Novo bolão**, informe loteria, concurso, dezenas, quantas pessoas dividem, prazo, data do sorteio e quem participa. Envie o link do site ao grupo.
   Cadastre também a chave Pix, o nome e o banco de quem recebe: quem não pagou vê esses dados em **Meu voto**.
4. Em **Participantes e Pix**, marque quem pagou **antes do prazo**. Só contam os votos de quem assinou e pagou.
   Se quiser, anexe ali o comprovante (imagem ou PDF, até 5 MB). Ele entra no documento final; cada participante vê só o próprio.
   O participante também pode enviar o dele em **Meu voto**. Aí aparece **Conferir comprovante** para você: aprovar confirma o Pix; recusar pede outro.
5. Em **Meu voto**, cada um marca o volante. A surpresinha sorteia tudo ou só completa o que falta. Depois, lê o termo e assina.
6. Em **Mais votados**, todos acompanham a prévia. Ela conta quem já assinou; o resultado final conta só quem também pagou.
7. No prazo (ou em "Encerrar votação"), o bolão trava. Empate na última vaga é decidido pelo horário do encerramento. Se o prazo acabou sozinho e houve empate, confirme o encerramento em **Resultado**.
   Antes de encerrar, veja em **Ajustes > Ver prévia do documento** como ele ficaria. Só o organizador vê a prévia.
8. Abra o documento final, salve como PDF e, se quiser, assine no gov.br. A segunda parte, **Registro das assinaturas**, serve para auditar cada voto. O documento também mostra a chave Pix, o titular e o banco que receberam as cotas.
   O seu PDF tem CPF, IP e aparelho de todos: guarde com você e peça que cada um abra o documento pelo site, onde os CPFs dos outros aparecem mascarados.
9. Registre a aposta e, em **Resultado**, anexe o comprovante dela (imagem ou PDF, até 5 MB). Todos os participantes do bolão podem abrir, e ele entra no documento final.
   Quem salvou o PDF antes disso precisa abrir o documento e salvar de novo.
   O site não avisa por e-mail: mande uma mensagem no grupo.

## Testar e limpar
Em **Ajustes**, arquive o bolão de teste: ele some para os participantes e dá para voltar atrás. Depois de arquivado,
"Excluir de vez" apaga votos, assinaturas e CPFs. Ninguém recebe e-mail.

## Atualizar da versão de um bolão só
Na primeira subida, mantenha `PARTICIPANTES`, `ORGANIZADOR_NOME`, `VALOR_COTA`, `PRAZO` e `FONTE_DESEMPATE`
exatamente como estavam: o bolão existente é importado com assinaturas e pagamentos. Faça antes uma cópia de `data/`.
Depois de conferir no site, apague essas variáveis; elas não são mais usadas.

## Cuidados
- A cota é calculada pelo preço do bilhete dividido pelas pessoas. Se a Caixa reajustar, mude `preco` em `src/rules.js`.
- Bolões criados com o termo anterior desempatam pela Loteria Federal. Para trocar, use **Ajustes > Usar o termo novo**: quem já assinou precisa assinar de novo, e em **Participantes e Pix** há uma mensagem pronta para o grupo.
- Se os pagamentos não cobrirem o bilhete, o termo diz que a diferença é dividida entre os confirmados; se sobrar, a sobra volta para eles. O site mostra o valor após o encerramento.
- Mudar o termo (concurso, loteria, dezenas, cota, organizador) invalida as assinaturas já feitas. O site avisa antes.
- Não troque a `SECRET_KEY`: os CPFs guardados ficariam ilegíveis.
- Depois do sorteio e sem pendências, guarde o PDF e apague os dados (há CPFs neles).
