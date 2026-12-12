import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n/I18nContext';
import { useModalFocus } from '../utils/useModalFocus';
import { D20Renderer } from './D20Renderer';

export interface D20CheckResult {
  label: string;
  face: number;
  modifier: number;
  entryLane: number;
}

interface D20CheckRollProps {
  result: D20CheckResult;
  onClose: () => void;
}

const FLIGHT_MS = 780;
const IMPACTS = [
  { duration: 225, height: 44 },
  { duration: 155, height: 15 },
  { duration: 105, height: 4 },
] as const;
const SETTLE_MS = IMPACTS.reduce((duration, bounce) => duration + bounce.duration, 0) + 125;
const FLIGHT_ANGLE = Math.PI * 0.8;

export function D20CheckRoll({ result, onClose }: D20CheckRollProps) {
  const { t } = useI18n();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const dieRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [settled, setSettled] = useState(false);
  useModalFocus(dialogRef, onClose);

  useEffect(() => {
    const context = canvasRef.current?.getContext('2d');
    const die = dieRef.current;
    if (!context || !die) {
      setSettled(true);
      return;
    }
    context.setTransform(2, 0, 0, 2, 0, 0);
    const renderer = new D20Renderer(context, result.face);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      renderer.draw(0, 0, 1);
      setSettled(true);
      return;
    }

    const restingBounds = die.getBoundingClientRect();
    const startX = result.entryLane * window.innerWidth * 0.27;
    const startY = -restingBounds.bottom;
    const bend = Math.min(window.innerWidth * 0.13, 135) * (result.entryLane === 1 ? -1 : 1);
    const landingX = -Math.sign(bend) * 25;
    die.style.transform = `translate(${startX}px, ${startY}px)`;
    renderer.draw(1, 0, 0);
    const start = performance.now();
    let frame = window.requestAnimationFrame(function animate(now: number) {
      const elapsed = now - start;
      if (elapsed < FLIGHT_MS) {
        const fall = elapsed / FLIGHT_MS;
        const angle = FLIGHT_ANGLE * (0.48 * fall + 0.52 * fall ** 2);
        const distance = (Math.cos(angle) - Math.cos(FLIGHT_ANGLE)) / (1 - Math.cos(FLIGHT_ANGLE));
        const arc = Math.sin(angle) - Math.sin(FLIGHT_ANGLE) * (1 - distance);
        const x = startX * distance + landingX * (1 - distance) + bend * arc;
        die.style.transform = `translate(${x}px, ${startY * distance}px)`;
        renderer.draw(1 - 0.72 * fall, 0, fall ** 6);
      } else {
        const timeOnSurface = elapsed - FLIGHT_MS;
        const remaining = Math.max(1 - timeOnSurface / SETTLE_MS, 0);
        let lift = 0;
        let bounceTime = timeOnSurface;
        for (const bounce of IMPACTS) {
          if (bounceTime < bounce.duration) {
            const fraction = bounceTime / bounce.duration;
            lift = 4 * bounce.height * fraction * (1 - fraction);
            break;
          }
          bounceTime -= bounce.duration;
        }
        die.style.transform = `translateX(${landingX * remaining ** 2}px)`;
        renderer.draw(0.28 * remaining ** 1.65, lift, 1);
      }

      if (elapsed < FLIGHT_MS + SETTLE_MS) frame = window.requestAnimationFrame(animate);
      else {
        die.style.removeProperty('transform');
        setSettled(true);
      }
    });
    return () => {
      window.cancelAnimationFrame(frame);
      die.style.removeProperty('transform');
    };
  }, [result.entryLane, result.face]);

  const total = result.face + result.modifier;
  const operator = result.modifier < 0 ? '−' : '+';
  const expression = `${result.face} ${operator} ${Math.abs(result.modifier)} = ${total}`;

  return createPortal(
    <div className="fixed inset-0 z-[100] grid place-items-center overflow-hidden bg-black/55 p-4">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-w-[360px] text-center text-white">
        <h2 id={titleId} className="text-xl font-bold [text-shadow:0_2px_6px_black]">{result.label}</h2>
        <button
          ref={dieRef}
          type="button"
          data-lock-exempt
          onClick={onClose}
          aria-label={t('dice.dismissRoll')}
          title={t('dice.dismissRoll')}
          className="relative z-10 mx-auto block w-full max-w-[216px] rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
        >
          <canvas ref={canvasRef} width={720} height={560} aria-hidden="true" className="block h-auto w-full" />
        </button>
        <div role="status" aria-atomic="true" className="flex min-h-24 items-start justify-center">
          {settled && (
            <div className="rounded-xl border border-amber-200/40 bg-slate-950 px-6 py-2 shadow-xl">
              <p className="text-3xl font-black tabular-nums">{t('dice.checkTotal', { total })}</p>
              <p className="text-amber-100 tabular-nums">{expression}</p>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
