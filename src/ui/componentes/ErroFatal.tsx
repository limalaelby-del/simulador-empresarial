export function ErroFatal({ erro }: { erro: unknown }) {
  const mensagem = erro instanceof Error ? erro.message : String(erro);
  return (
    <div className="erro-fatal">
      <h1>O jogo não conseguiu iniciar</h1>
      <p>Algo nos dados do jogo está com problema. Detalhes técnicos:</p>
      <pre>{mensagem}</pre>
    </div>
  );
}
