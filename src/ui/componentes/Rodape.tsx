interface Props {
  tabelasPendentes: string[];
}

export function Rodape({ tabelasPendentes }: Props) {
  return (
    <footer className="rodape">
      <span className="atalhos">
        <kbd>W</kbd>
        <kbd>A</kbd>
        <kbd>S</kbd>
        <kbd>D</kbd> ou setas: andar · <kbd>E</kbd> interagir · <kbd>Espaço</kbd> pausar · <kbd>1</kbd>
        <kbd>2</kbd>
        <kbd>3</kbd> velocidade
      </span>
      <span className="aviso-legal">
        Simulação educativa: não substitui contador ou advogado.
        {tabelasPendentes.length > 0 && (
          <span className="pendentes" title={`Pendentes: ${tabelasPendentes.join(', ')}`}>
            {' '}
            {tabelasPendentes.length} tabelas legais aguardando validação.
          </span>
        )}
      </span>
    </footer>
  );
}
