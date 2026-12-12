import { Scanner } from '@/components/Scanner';

export default function EscanearPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Escanear carta</h1>
        <p className="text-xs text-muted">
          Enquadre o bloco de código no canto inferior esquerdo. A carta só entra no acervo depois da
          confirmação.
        </p>
      </div>
      <Scanner />
    </div>
  );
}
