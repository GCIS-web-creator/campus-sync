'use client';

import { useEffect, useRef, useState } from 'react';

type MathFieldElementLike = HTMLElement & {
  value: string;
  readOnly: boolean;
  mathVirtualKeyboardPolicy: string;
};

export default function MathLiveAnswerInput({
  value,
  onChange,
  disabled,
  isDarkMode,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  isDarkMode: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<MathFieldElementLike | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let field: MathFieldElementLike | null = null;
    const onInput = () => {
      if (field) onChange(field.value || '');
    };

    void import('mathlive').then(() => {
      if (cancelled || !hostRef.current) return;
      field = document.createElement('math-field') as MathFieldElementLike;
      field.className = 'block min-h-14 w-full rounded-2xl border px-4 py-3 text-lg outline-none focus-within:border-cyan-500';
      field.style.background = isDarkMode ? '#0f172a' : '#ffffff';
      field.style.color = isDarkMode ? '#f8fafc' : '#0f172a';
      field.style.borderColor = isDarkMode ? '#475569' : '#cbd5e1';
      field.setAttribute('aria-label', '数式による記述解答');
      field.setAttribute('placeholder', '数式を入力');
      field.mathVirtualKeyboardPolicy = 'manual';
      field.value = value;
      field.readOnly = disabled;
      field.addEventListener('input', onInput);
      hostRef.current.replaceChildren(field);
      fieldRef.current = field;
      setReady(true);
    }).catch(error => {
      console.error('CampusSync MathLive initialization failed:', error);
      if (!cancelled) setFailed(true);
    });

    return () => {
      cancelled = true;
      field?.removeEventListener('input', onInput);
      if (fieldRef.current === field) fieldRef.current = null;
    };
  }, []);

  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    if (field.value !== value) field.value = value;
    field.readOnly = disabled;
  }, [value, disabled]);

  return (
    <div className="mt-6">
      <label className="mb-2 block text-sm font-black">あなたの数式解答</label>
      {!ready && !failed && <p className="mb-2 text-[10px] text-slate-500">数式入力欄を準備しています…</p>}
      <div ref={hostRef} />
      {failed && (
        <textarea value={value} onChange={event => onChange(event.target.value)} disabled={disabled}
          placeholder="LaTeXまたは文章で解答を入力"
          className={'min-h-24 w-full rounded-2xl border px-4 py-3 text-sm outline-none focus:border-cyan-500 ' + (isDarkMode ? 'border-slate-600 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900')} />
      )}
      <p className="mt-2 text-[10px] leading-5 text-slate-500">
        記述式の回答は数式データとして保存されます。自動採点・XP付与の対象ではないため、解説を確認して自己採点してください。
      </p>
    </div>
  );
}
