# Aulas

Arrancar:  `node server.js`  →  http://localhost:4747

Ou fazer duplo clique em `Aulas.command` (macOS): arranca o servidor e abre o browser; se já estiver a correr, só abre o browser. Para parar, fechar a janela do Terminal. Precisa do Node.js instalado.

- `data/data.json` – turmas, tarefas, notas, horário (gravado automaticamente a cada alteração)
- `data/backups/` – cópias com data (a cada 5 min de edição, últimas 100)
- `data/horario.*` – imagem do horário
- `data/anexos/` – ficheiros anexados na app, numa pasta por turma (`ano_turma_id`); os documentos de um aluno ficam em `aluno/trabalho/` dentro da pasta da turma
- `documentos/` – põe aqui os teus ficheiros; aparecem em Conteúdos com miniaturas (Quick Look do macOS)
