// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';

import { Input } from '@/components/ui/input';
import { escreverKz, lerKz } from '@/lib/valorKz';

/** O valor como vai para fora: «25000.5», ou '' quando está vazio ou não se percebe. */
const normal = (texto, negativo) => {
  const n = lerKz(texto);
  return n === null || Number.isNaN(n) || (n < 0 && !negativo) ? '' : String(n);
};

/**
 * Um campo de dinheiro (lib/valorKz.js). Usa-se como um `<Input>`: `onChange` e `onBlur` recebem `e.target.value` já em número
 * («25.000» dá «25000»). Ao sair do campo, mostra o valor com os milhares separados, para se ver o que foi entendido. O que
 * não é um valor dá '' e o formulário não segue. `negativo`: aceita valores abaixo de zero.
 */
const CampoKz = React.forwardRef(({ value, defaultValue, onChange, onBlur, negativo = false, ...props }, ref) => {
  const [texto, setTexto] = React.useState(() => escreverKz(value ?? defaultValue));
  const dado = React.useRef(normal(value ?? defaultValue, negativo)); // o último valor que saiu daqui
  const interno = React.useRef(null);
  React.useImperativeHandle(ref, () => interno.current);

  // O formulário mudou o valor por fora (limpou-se, abriu-se outro registo): o texto acompanha.
  React.useEffect(() => {
    if (value === undefined) return;
    const fora = normal(value, negativo);
    if (fora === dado.current) return;
    dado.current = fora;
    setTexto(escreverKz(value));
  }, [value, negativo]);

  const invalido = !!texto.trim() && normal(texto, negativo) === '';
  React.useEffect(() => {
    interno.current?.setCustomValidity?.(invalido ? 'Escreva o valor assim: 25 000 ou 25 000,50.' : '');
  }, [invalido]);

  return (
    <Input
      {...props}
      ref={interno}
      type="text"
      inputMode={negativo ? 'text' : 'decimal'}
      autoComplete="off"
      value={texto}
      aria-invalid={invalido || undefined}
      onChange={(e) => {
        setTexto(e.target.value);
        dado.current = normal(e.target.value, negativo);
        onChange?.({ target: { value: dado.current } });
      }}
      onBlur={() => {
        if (dado.current !== '') setTexto(escreverKz(dado.current));
        onBlur?.({ target: { value: dado.current } });
      }}
    />
  );
});
CampoKz.displayName = 'CampoKz';

export { CampoKz };
