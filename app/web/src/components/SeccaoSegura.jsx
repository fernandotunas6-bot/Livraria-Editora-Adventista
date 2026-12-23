// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { useLocation } from 'react-router-dom';
import { AlertTriangle, RotateCcw } from '@/icones';
import { Button } from '@/components/ui/button';
import { reportarErro } from '@/lib/telemetry';

class Fronteira extends React.Component {
  constructor(props) {
    super(props);
    this.state = { falhou: false };
  }

  static getDerivedStateFromError() {
    return { falhou: true };
  }

  componentDidCatch(erro, info) {
    console.error('Uma secção falhou e o resto da página continua:', erro, info?.componentStack);
    reportarErro(erro, 'secção');
  }

  componentDidUpdate(antes) {
    if (this.state.falhou && antes.endereco !== this.props.endereco) this.setState({ falhou: false });
  }

  render() {
    if (!this.state.falhou) return this.props.children;
    return (
      <div role="alert" className="mx-auto my-8 max-w-md rounded-xl border bg-card p-6 text-center" data-seccao-falhou>
        <AlertTriangle className="mx-auto h-7 w-7 text-amber-600" aria-hidden="true" />
        <h2 className="mt-3 text-lg font-semibold">Esta secção não abriu</h2>
        <p className="mt-1 text-sm text-muted-foreground">O resto continua a funcionar. Tente outra vez; se voltar a falhar, recarregue a página.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button type="button" onClick={() => this.setState({ falhou: false })}><RotateCcw className="h-4 w-4" aria-hidden="true" /> Tentar outra vez</Button>
          <Button type="button" variant="outline" onClick={() => window.location.reload()}>Recarregar a página</Button>
        </div>
      </div>
    );
  }
}

/**
 * Uma secção de uma página grande (o painel, a conta, a área do colportor): se ela falhar, só ela dá lugar ao aviso, e o menu
 * e as outras continuam. Antes, um relatório sem dados deitava abaixo o painel inteiro. Volta a tentar sozinha quando se muda
 * de secção ou de vista, que é quando o endereço muda.
 */
export default function SeccaoSegura({ children }) {
  const { pathname, search } = useLocation();
  return <Fronteira endereco={`${pathname}${search}`}>{children}</Fronteira>;
}
