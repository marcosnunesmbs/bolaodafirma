export const TIPOS = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
export const LIMITE = 5 * 1024 * 1024;
const MAX_PAGINAS = 5;

const paraBase64 = (blob) => new Promise((ok, erro) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.split(',')[1]);
  r.onerror = () => erro(new Error('Não deu para ler o arquivo.'));
  r.readAsDataURL(blob);
});

/** Desenha cada página do PDF como JPEG, porque um PDF não aparece dentro do documento impresso. */
async function paginasDoPdf(arquivo) {
  // o leitor de PDF é pesado: só carrega quando alguém envia um
  const [pdfjs, { default: worker }] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.min.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) });
  try {
    const pdf = await tarefa.promise.catch((e) => {
      throw new Error(e.name === 'PasswordException' ? 'Este PDF tem senha. Envie uma foto da tela.' : 'Não deu para abrir este PDF. Envie uma foto da tela.');
    });
    if (pdf.numPages > MAX_PAGINAS) throw new Error(`O PDF tem ${pdf.numPages} páginas. Envie um com até ${MAX_PAGINAS}.`);
    const paginas = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const pagina = await pdf.getPage(i);
      const viewport = pagina.getViewport({ scale: 1200 / pagina.getViewport({ scale: 1 }).width });
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.floor(viewport.width), height: Math.floor(viewport.height) });
      await pagina.render({ canvas, viewport, background: '#fff' }).promise;
      paginas.push(await paraBase64(await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.85))));
    }
    return paginas;
  } finally { tarefa.destroy(); }
}

/** Confere o arquivo e monta o que a API recebe. */
export async function lerComprovante(arquivo) {
  if (!arquivo.size) throw new Error('Este arquivo está vazio (0 byte). Baixe o comprovante de novo ou envie uma foto da tela.');
  if (!TIPOS.includes(arquivo.type)) throw new Error('Envie uma imagem (PNG, JPG ou WebP) ou um PDF.');
  if (arquivo.size > LIMITE) throw new Error('O arquivo passa de 5 MB. Envie uma foto da tela.');
  return { nome: arquivo.name, dados: await paraBase64(arquivo), paginas: arquivo.type === 'application/pdf' ? await paginasDoPdf(arquivo) : undefined };
}
