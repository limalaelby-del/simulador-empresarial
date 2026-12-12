/** Verdadeiro quando a tecla foi digitada num campo de texto: aí ela é do campo, não do jogo. */
export function digitandoEmCampo(evento: Event): boolean {
  const alvo = evento.target;
  if (!(alvo instanceof HTMLElement)) return false;
  if (alvo.isContentEditable) return true;
  if (alvo instanceof HTMLTextAreaElement || alvo instanceof HTMLSelectElement) return true;
  if (alvo instanceof HTMLInputElement) {
    return !['button', 'checkbox', 'radio', 'range', 'color', 'submit', 'reset', 'file'].includes(alvo.type);
  }
  return false;
}
