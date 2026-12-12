'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addScanAction,
  resolveScanAction,
  type ResolveScanResult,
} from '@/app/(app)/actions';

type Stage = 'starting' | 'camera' | 'reading' | 'confirm' | 'saving' | 'done' | 'error';

type OcrWorker = {
  recognize: (image: HTMLCanvasElement) => Promise<{ data: { text: string; confidence: number } }>;
  setParameters: (params: Record<string, unknown>) => Promise<unknown>;
  terminate: () => Promise<unknown>;
};

const DIGIT_MAP: Record<string, string> = {
  O: '0',
  Q: '0',
  D: '0',
  I: '1',
  L: '1',
  Z: '2',
  S: '5',
  B: '8',
  G: '6',
  T: '7',
  A: '4',
};

function mostCommon(values: string[]): string | null {
  if (values.length === 0) return null;
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

function parseOcrText(text: string): { passcode: string | null; setcode: string | null } {
  const normalized = text
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const setMatches = normalized.match(/[A-Z0-9]{2,5}-[A-Z]{0,2}\d{3,4}/g) ?? [];

  let passcode: string | null = null;
  for (const token of normalized.split(' ')) {
    const asDigits = token
      .replace(/[A-Z]/g, (letter) => DIGIT_MAP[letter] ?? letter)
      .replace(/[^0-9]/g, '');
    if (asDigits.length === 8) {
      passcode = asDigits;
      break;
    }
  }

  return { passcode, setcode: setMatches[0] ?? null };
}

function parseMoney(value: string): number | null {
  const parsed = Number(value.replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round(parsed * 100);
}

const selectClass =
  'mt-1 w-full rounded-lg border border-line bg-panel px-3 py-2 text-[13px] text-white outline-none focus:border-gold/50';

export function Scanner() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const workerRef = useRef<OcrWorker | null>(null);

  const [stage, setStage] = useState<Stage>('starting');
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState('');

  const [result, setResult] = useState<ResolveScanResult | null>(null);
  const [printingId, setPrintingId] = useState('');
  const [condition, setCondition] = useState('NM');
  const [edition, setEdition] = useState('');
  const [purchase, setPurchase] = useState('');

  const [manualOpen, setManualOpen] = useState(false);
  const [rawPasscode, setRawPasscode] = useState('');
  const [rawSetcode, setRawSetcode] = useState('');
  const [confidence, setConfidence] = useState(0);
  const [verification, setVerification] = useState<'auto' | 'corrigida'>('auto');

  const [saved, setSaved] = useState<{ quantity: number; incremented: boolean; cardId: string } | null>(null);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const startCamera = useCallback(async () => {
    setStage('starting');
    setError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Câmera não suportada neste navegador.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } },
        audio: false,
      });
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      const track = stream.getVideoTracks()[0];
      const capabilities = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
      setTorchAvailable(Boolean(capabilities.torch));
      setStage('camera');
    } catch {
      setError(
        'Não consegui ligar a câmera. Permita o acesso nas configurações do navegador (é necessário HTTPS) ou digite o código manualmente.',
      );
      setStage('error');
    }
  }, []);

  useEffect(() => {
    void startCamera();
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      void workerRef.current?.terminate();
    };
  }, [startCamera]);

  const getWorker = useCallback(async (): Promise<OcrWorker> => {
    if (workerRef.current) return workerRef.current;
    setProgress('Preparando leitor…');
    const { createWorker } = await import('tesseract.js');
    const worker = await createWorker('eng', 1, {
      workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
      corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
      langPath: 'https://tessdata.projectnaptha.com/4.0.0',
    });
    const wrapped = worker as unknown as OcrWorker;
    await wrapped.setParameters({
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-',
      tessedit_pageseg_mode: '6',
    });
    workerRef.current = wrapped;
    return wrapped;
  }, []);

  const captureFrame = useCallback((mode: 'gray' | 'threshold'): HTMLCanvasElement | null => {
    const video = videoRef.current;
    const guide = guideRef.current;
    if (!video || !guide || video.videoWidth === 0) return null;

    const videoRect = video.getBoundingClientRect();
    const guideRect = guide.getBoundingClientRect();
    if (videoRect.width === 0 || guideRect.width === 0) return null;

    const scaleX = video.videoWidth / videoRect.width;
    const scaleY = video.videoHeight / videoRect.height;

    const sx = Math.max(0, (guideRect.left - videoRect.left) * scaleX);
    const sy = Math.max(0, (guideRect.top - videoRect.top) * scaleY);
    const sw = Math.min(video.videoWidth - sx, guideRect.width * scaleX);
    const sh = Math.min(video.videoHeight - sy, guideRect.height * scaleY);
    if (sw <= 0 || sh <= 0) return null;

    const upscale = 3;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(sw * upscale);
    canvas.height = Math.round(sh * upscale);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;

    context.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const data = image.data;
    let sum = 0;
    for (let index = 0; index < data.length; index += 4) {
      const gray = 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2];
      data[index] = gray;
      data[index + 1] = gray;
      data[index + 2] = gray;
      sum += gray;
    }

    if (mode === 'threshold') {
      const mean = sum / (data.length / 4);
      const threshold = Math.max(55, mean * 0.82);
      for (let index = 0; index < data.length; index += 4) {
        const value = data[index] > threshold ? 255 : 0;
        data[index] = value;
        data[index + 1] = value;
        data[index + 2] = value;
      }
    }

    context.putImageData(image, 0, 0);
    return canvas;
  }, []);

  const resolve = useCallback(
    async (input: {
      passcode?: string | null;
      setcode?: string | null;
      confidence?: number;
      verification?: 'auto' | 'corrigida';
    }) => {
      setStage('reading');
      setProgress('Consultando catálogo…');
      setError(null);

      const response = await resolveScanAction({
        passcode: input.passcode ?? null,
        setcode: input.setcode ?? null,
      });

      setConfidence(input.confidence ?? 0);
      setVerification(input.verification ?? 'auto');

      if (!response.ok) {
        setError(response.error ?? 'Carta não encontrada.');
        setManualOpen(true);
        setStage('camera');
        return;
      }

      setResult(response);
      setPrintingId(response.printing?.id ?? response.printings?.[0]?.id ?? '');
      setStage('confirm');
    },
    [],
  );

  const scan = useCallback(async () => {
    setStage('reading');
    setError(null);
    setManualOpen(false);

    try {
      const worker = await getWorker();
      const passcodes: string[] = [];
      const setcodes: string[] = [];
      const confidences: number[] = [];

      for (let attempt = 0; attempt < 3; attempt += 1) {
        setProgress(`Lendo ${attempt + 1}/3…`);
        const canvas = captureFrame(attempt === 1 ? 'threshold' : 'gray');
        if (!canvas) continue;
        const { data } = await worker.recognize(canvas);
        const parsed = parseOcrText(data.text ?? '');
        if (parsed.passcode) passcodes.push(parsed.passcode);
        if (parsed.setcode) setcodes.push(parsed.setcode);
        confidences.push(data.confidence ?? 0);
        await new Promise((resolvePromise) => setTimeout(resolvePromise, 150));
      }

      const passcode = mostCommon(passcodes);
      const setcode = mostCommon(setcodes);
      const averageConfidence = confidences.length
        ? confidences.reduce((sum, value) => sum + value, 0) / confidences.length
        : 0;

      setRawPasscode(passcode ?? '');
      setRawSetcode(setcode ?? '');

      if (!passcode && !setcode) {
        setError('Não consegui ler o código. Aproxime mais, evite reflexo e tente de novo — ou digite os números.');
        setManualOpen(true);
        setStage('camera');
        return;
      }

      await resolve({ passcode, setcode, confidence: averageConfidence, verification: 'auto' });
    } catch (scanError) {
      setError(
        `Falha ao ler a imagem: ${(scanError as Error).message}. Verifique sua conexão (o leitor é baixado na primeira vez).`,
      );
      setStage('camera');
    }
  }, [captureFrame, getWorker, resolve]);

  async function save() {
    if (!result?.card || !printingId) return;
    setStage('saving');
    setError(null);

    const response = await addScanAction({
      cardId: result.card.id,
      printingId,
      condition,
      edition: edition || null,
      purchasePriceCents: parseMoney(purchase),
      verification,
      passcodeRaw: rawPasscode || null,
      setcodeRaw: rawSetcode || null,
      confidence,
    });

    if (!response.ok) {
      setError(response.error ?? 'Não foi possível salvar.');
      setStage('confirm');
      return;
    }

    setSaved({
      quantity: response.quantity ?? 1,
      incremented: Boolean(response.incremented),
      cardId: response.cardId ?? result.card.id,
    });
    setStage('done');
  }

  function restart() {
    setResult(null);
    setSaved(null);
    setError(null);
    setPurchase('');
    setEdition('');
    setCondition('NM');
    setRawPasscode('');
    setRawSetcode('');
    setManualOpen(false);
    setStage('camera');
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn }] } as unknown as MediaTrackConstraints);
      setTorchOn((value) => !value);
    } catch {
      setTorchAvailable(false);
    }
  }

  const cameraVisible = stage !== 'confirm' && stage !== 'saving' && stage !== 'done';
  const selected = result?.printings?.find((printing) => printing.id === printingId) ?? null;

  return (
    <div className="space-y-4">
      {error && (
        <p className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-xs leading-relaxed text-danger">
          {error}
        </p>
      )}

      <div className={cameraVisible ? 'space-y-3' : 'hidden'}>
        <div className="relative overflow-hidden rounded-2xl border border-line bg-black">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="aspect-[3/4] w-full object-cover"
          />

          <div className="pointer-events-none absolute inset-0">
            <div
              ref={guideRef}
              className="absolute bottom-[16%] left-[10%] h-[19%] w-[74%] rounded-lg border-2 border-gold/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.5)]"
            >
              <span className="absolute -top-5 left-0 text-[10px] font-semibold uppercase tracking-widest text-gold">
                código da carta
              </span>
              <span className="absolute -bottom-5 right-0 text-[10px] text-white/70">
                setcode + passcode
              </span>
            </div>
          </div>

          {stage === 'reading' && (
            <div className="absolute inset-0 grid place-items-center bg-ink/60 backdrop-blur-sm">
              <div className="flex flex-col items-center gap-3">
                <span className="h-9 w-9 animate-spin rounded-full border-2 border-gold/30 border-t-gold" />
                <span className="text-xs font-medium text-gold">{progress || 'Processando…'}</span>
              </div>
            </div>
          )}

          {stage === 'starting' && (
            <div className="absolute inset-0 grid place-items-center bg-ink/70">
              <span className="text-xs text-muted">Ligando a câmera…</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void scan()}
            disabled={stage === 'reading' || stage === 'starting'}
            className="rounded-xl bg-gold px-4 py-3.5 text-sm font-bold text-ink transition hover:brightness-110 disabled:opacity-50"
          >
            {stage === 'reading' ? 'Lendo…' : 'Escanear'}
          </button>
          <button
            type="button"
            onClick={() => setManualOpen((value) => !value)}
            className="rounded-xl border border-line bg-panel px-4 py-3.5 text-sm font-semibold text-white transition hover:border-gold/40"
          >
            Digitar código
          </button>
        </div>

        {torchAvailable && (
          <button
            type="button"
            onClick={() => void toggleTorch()}
            className={`w-full rounded-lg border px-4 py-2 text-xs font-medium transition ${
              torchOn ? 'border-gold/50 bg-gold/10 text-gold' : 'border-line text-muted'
            }`}
          >
            {torchOn ? 'Desligar lanterna' : 'Ligar lanterna'}
          </button>
        )}

        {stage === 'error' && (
          <button
            type="button"
            onClick={() => void startCamera()}
            className="w-full rounded-lg border border-gold/40 bg-gold/10 px-4 py-2 text-xs font-semibold text-gold"
          >
            Tentar ligar a câmera novamente
          </button>
        )}
      </div>

      {manualOpen && cameraVisible && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void resolve({
              passcode: rawPasscode,
              setcode: rawSetcode,
              verification: 'corrigida',
              confidence: 0,
            });
          }}
          className="panel space-y-3 rounded-xl p-4"
        >
          <p className="text-xs text-muted">
            Digite o que está impresso na carta. O passcode tem 8 dígitos; o setcode se parece com
            <span className="font-mono text-white/80"> LOB-EN005</span>.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] text-muted">
              Passcode
              <input
                value={rawPasscode}
                onChange={(event) => setRawPasscode(event.target.value.replace(/\D/g, '').slice(0, 8))}
                inputMode="numeric"
                placeholder="89631139"
                className={selectClass}
              />
            </label>
            <label className="text-[11px] text-muted">
              Setcode
              <input
                value={rawSetcode}
                onChange={(event) => setRawSetcode(event.target.value.toUpperCase())}
                placeholder="LOB-EN005"
                className={selectClass}
              />
            </label>
          </div>
          <button
            type="submit"
            className="w-full rounded-lg border border-gold/40 bg-gold/10 px-4 py-2.5 text-xs font-bold text-gold"
          >
            Buscar no catálogo
          </button>
        </form>
      )}

      {stage === 'confirm' && result?.card && (
        <div className="panel space-y-4 rounded-2xl p-4">
          <div className="flex gap-3">
            {result.card.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={result.card.image}
                alt={result.card.name}
                className="h-36 w-[6.2rem] shrink-0 rounded-lg border border-line object-cover"
              />
            ) : null}
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-gold">Carta identificada</p>
              <h2 className="mt-0.5 text-lg font-bold leading-tight">{result.card.name}</h2>
              <p className="mt-1 text-[11px] text-muted">
                {[result.card.type, result.card.attribute, result.card.race].filter(Boolean).join(' · ')}
              </p>
              <p className="mt-1 font-mono text-[10px] text-muted">#{result.card.id}</p>
              {result.price ? (
                <p className="mt-2 text-sm font-semibold text-gold">
                  {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
                    result.price.valueCents / 100,
                  )}
                </p>
              ) : null}
            </div>
          </div>

          {result.owned && result.owned > 0 ? (
            <p className="rounded-lg border border-gold/30 bg-gold/10 px-3 py-2 text-[11px] text-gold">
              Você já tem {result.owned} cópia(s) desta versão. Confirmar vai somar mais uma.
            </p>
          ) : null}

          {verification === 'corrigida' && (
            <p className="rounded-lg border border-line bg-panel-2 px-3 py-2 text-[11px] text-muted">
              Identificação manual — registrada como verificação corrigida.
            </p>
          )}

          <div className="space-y-2">
            <label className="block text-[11px] text-muted">
              Versão (set · raridade)
              <select value={printingId} onChange={(event) => setPrintingId(event.target.value)} className={selectClass}>
                {(result.printings ?? []).map((printing) => (
                  <option key={printing.id} value={printing.id}>
                    {printing.setCode} · {printing.rarity ?? 'sem raridade'} · {printing.setName}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] text-muted">
                Condição
                <select value={condition} onChange={(event) => setCondition(event.target.value)} className={selectClass}>
                  <option value="NM">NM — Near Mint</option>
                  <option value="LP">LP — Lightly Played</option>
                  <option value="MP">MP — Moderately Played</option>
                  <option value="HP">HP — Heavily Played</option>
                  <option value="DMG">DMG — Damaged</option>
                </select>
              </label>
              <label className="text-[11px] text-muted">
                Edição (opcional)
                <select value={edition} onChange={(event) => setEdition(event.target.value)} className={selectClass}>
                  <option value="">—</option>
                  <option value="1st">1ª edição</option>
                  <option value="unlimited">Unlimited</option>
                </select>
              </label>
            </div>

            <label className="block text-[11px] text-muted">
              Quanto você pagou? (opcional)
              <input
                value={purchase}
                onChange={(event) => setPurchase(event.target.value)}
                inputMode="decimal"
                placeholder="0,00"
                className={selectClass}
              />
            </label>
          </div>

          {selected ? (
            <p className="text-[10px] text-muted">
              Versão selecionada: {selected.setCode} · lançamento {selected.releaseDate ?? '—'}
            </p>
          ) : (
            <p className="text-[11px] text-danger">
              Nenhuma versão disponível no catálogo para esta carta.
            </p>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void save()}
              disabled={!printingId || (result.printings?.length ?? 0) === 0}
              className="flex-1 rounded-xl bg-gold px-4 py-3 text-sm font-bold text-ink transition hover:brightness-110 disabled:opacity-50"
            >
              Confirmar que eu tenho
            </button>
            <button
              type="button"
              onClick={restart}
              className="rounded-xl border border-line px-4 py-3 text-sm font-medium text-muted hover:text-white"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {stage === 'done' && saved && (
        <div className="panel space-y-4 rounded-2xl p-6 text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full border border-ok/40 bg-ok/10 text-ok">
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="m5 13 4 4L19 7" />
            </svg>
          </div>
          <div>
            <h2 className="text-lg font-bold">
              {saved.incremented ? 'Mais uma cópia registrada!' : 'Carta adicionada!'}
            </h2>
            <p className="mt-1 text-sm text-muted">
              Você agora tem <strong className="text-white">{saved.quantity}</strong> cópia(s) desta versão.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={restart}
              className="rounded-xl bg-gold px-4 py-3 text-sm font-bold text-ink transition hover:brightness-110"
            >
              Escanear outra carta
            </button>
            <Link
              href={`/carta/${saved.cardId}`}
              className="rounded-xl border border-line px-4 py-3 text-sm font-semibold text-white hover:border-gold/40"
            >
              Ver no acervo
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
