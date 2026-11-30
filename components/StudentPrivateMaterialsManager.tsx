"use client";

import React, { useState } from "react";
import { BookPlus, LockKeyhole, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";

export type StudentPrivateStudyMaterial = {
  id: string;
  user_id: string;
  title: string;
  subject_name: string;
  description: string;
  default_range: string;
  created_at: string;
  updated_at: string;
};

type MaterialInput = {
  title: string;
  subject_name: string;
  description: string;
  default_range: string;
};

type Props = {
  materials: StudentPrivateStudyMaterial[];
  subjects: readonly string[];
  selectedId: string;
  loading: boolean;
  disabled: boolean;
  isDarkMode?: boolean;
  onSelect: (id: string) => void;
  onCreate: (input: MaterialInput) => Promise<string | null>;
  onUpdate: (id: string, input: MaterialInput) => Promise<string | null>;
  onDelete: (id: string) => Promise<string | null>;
};

const EMPTY_FORM: MaterialInput = {
  title: "",
  subject_name: "その他",
  description: "",
  default_range: "",
};

export default function StudentPrivateMaterialsManager({
  materials,
  subjects,
  selectedId,
  loading,
  disabled,
  isDarkMode = false,
  onSelect,
  onCreate,
  onUpdate,
  onDelete,
}: Props) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<MaterialInput>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");

  const dark = isDarkMode;
  const muted = dark ? "text-slate-400" : "text-slate-500";
  const input = "w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/15 " +
    (dark ? "border-slate-600 bg-slate-900 text-slate-100" : "border-slate-200 bg-white text-slate-900");
  const secondary = "inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold " +
    (dark ? "border-slate-600 bg-slate-900 text-slate-200" : "border-slate-200 bg-white text-slate-700");
  const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-2.5 text-xs font-black text-white hover:bg-cyan-600 disabled:opacity-50";
  const card = "rounded-xl border p-3 " +
    (dark ? "border-slate-700 bg-slate-900" : "border-slate-200 bg-slate-50");

  const beginCreate = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, subject_name: subjects.includes("その他") ? "その他" : subjects[0] || "その他" });
    setFeedback("");
    setFormOpen(true);
  };

  const beginEdit = (material: StudentPrivateStudyMaterial) => {
    setEditingId(material.id);
    setForm({
      title: material.title,
      subject_name: material.subject_name,
      description: material.description || "",
      default_range: material.default_range || "",
    });
    setFeedback("");
    setFormOpen(true);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const payload: MaterialInput = {
      title: form.title.trim(),
      subject_name: form.subject_name.trim() || "その他",
      description: form.description.trim(),
      default_range: form.default_range.trim(),
    };
    if (!payload.title) {
      setFeedback("教材名を入力してください。");
      return;
    }
    if (payload.title.length > 120 || payload.subject_name.length > 80 ||
        payload.description.length > 500 || payload.default_range.length > 160) {
      setFeedback("入力文字数が上限を超えています。");
      return;
    }

    setSaving(true);
    setFeedback("");
    try {
      const error = editingId ? await onUpdate(editingId, payload) : await onCreate(payload);
      if (error) {
        setFeedback(error);
        return;
      }
      setFeedback(editingId ? "自分専用教材を更新しました。" : "自分専用教材を追加しました。");
      setFormOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      setFeedback(editingId ? "自分専用教材を更新しました。" : "自分専用教材を追加しました。");
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : "教材を保存できませんでした。");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (material: StudentPrivateStudyMaterial) => {
    if (deletingId) return;
    if (!window.confirm("「" + material.title + "」を自分専用教材から削除しますか？過去の学習記録と学習時間は残ります。")) return;
    setDeletingId(material.id);
    setFeedback("");
    try {
      const error = await onDelete(material.id);
      setFeedback(error || "自分専用教材を削除しました。過去の学習記録はそのまま残ります。");
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : "教材を削除できませんでした。");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className={"rounded-2xl border p-4 " + (dark ? "border-slate-700 bg-slate-800 text-slate-100" : "border-slate-200 bg-white text-slate-900")}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-black">
            <LockKeyhole size={18} className="text-cyan-600" />
            自分専用教材
            <span className={"rounded-full px-2 py-1 text-[9px] font-black " + (dark ? "bg-emerald-400/10 text-emerald-300" : "bg-emerald-50 text-emerald-700")}>非公開</span>
          </h2>
          <p className={"mt-1 text-[11px] leading-5 " + muted}>自作問題集・授業プリント・個人ノートなどを登録できます。他の生徒の一覧や検索には表示されません。</p>
        </div>
        <button type="button" onClick={beginCreate} disabled={disabled} className={primary}>
          <Plus size={14} />教材を追加
        </button>
      </div>

      <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
        <div className="mb-2 flex items-center gap-2 text-xs font-black">
          <ShieldCheck size={15} className="text-emerald-600" />
          ポモドーロに使用する教材
        </div>
        <select className={input} value={selectedId} onChange={event => onSelect(event.target.value)} disabled={disabled || loading}>
          <option value="">自分専用教材を指定しない</option>
          {materials.map(material => (
            <option key={material.id} value={material.id}>{material.subject_name} ・ {material.title}</option>
          ))}
        </select>
        <p className={"mt-2 text-[10px] " + muted}>
          教材を選ぶと、教科・学習範囲・課題名がタイマーに反映され、保存した学習記録にも教材名が残ります。
        </p>
      </div>

      {formOpen && (
        <form onSubmit={submit} className={card + " mt-3 space-y-3"}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-black">{editingId ? "自分専用教材を編集" : "自分専用教材を新規登録"}</h3>
            <button type="button" className={secondary} onClick={() => { setFormOpen(false); setEditingId(null); }}>閉じる</button>
          </div>
          <label className="block space-y-1 text-xs font-bold">
            教材名（必須）
            <input className={input} value={form.title} onChange={event => setForm(current => ({ ...current, title: event.target.value }))} maxLength={120} placeholder="例：数学・自作問題集" required />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs font-bold">
              教科
              <select className={input} value={form.subject_name} onChange={event => setForm(current => ({ ...current, subject_name: event.target.value }))}>
                {subjects.map(subject => <option key={subject} value={subject}>{subject}</option>)}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-bold">
              学習範囲・単元（任意）
              <input className={input} value={form.default_range} onChange={event => setForm(current => ({ ...current, default_range: event.target.value }))} maxLength={160} placeholder="例：微分法・問題1〜20" />
            </label>
          </div>
          <label className="block space-y-1 text-xs font-bold">
            説明・メモ（任意）
            <textarea className={input} value={form.description} onChange={event => setForm(current => ({ ...current, description: event.target.value }))} rows={2} maxLength={500} placeholder="この教材の内容や使い方など" />
          </label>
          {feedback && <p role="status" className="text-xs font-semibold text-cyan-600">{feedback}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className={secondary} onClick={() => { setFormOpen(false); setEditingId(null); }} disabled={saving}>キャンセル</button>
            <button type="submit" className={primary} disabled={saving}>{saving ? "保存中…" : editingId ? "変更を保存" : "教材を登録"}</button>
          </div>
        </form>
      )}

      {feedback && !formOpen && <p role="status" className="mt-3 text-xs font-semibold text-cyan-600">{feedback}</p>}

      <div className="mt-4 flex items-center justify-between gap-2">
        <h3 className="text-xs font-black">登録済み教材</h3>
        <span className={"text-[10px] " + muted}>{loading ? "読み込み中…" : materials.length + "件"}</span>
      </div>
      {loading ? (
        <p className={"mt-2 text-xs " + muted}>自分専用教材を読み込んでいます。</p>
      ) : materials.length === 0 ? (
        <div className={"mt-2 rounded-xl border border-dashed p-4 text-center " + (dark ? "border-slate-600" : "border-slate-300")}>
          <BookPlus size={22} className={"mx-auto " + muted} />
          <p className="mt-2 text-xs font-bold">自分専用教材はまだありません。</p>
          <p className={"mt-1 text-[10px] " + muted}>「教材を追加」から、自分だけの教材を登録できます。</p>
        </div>
      ) : (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {materials.map(material => (
            <article key={material.id} className={card + (selectedId === material.id ? " ring-2 ring-cyan-500/60" : "")}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-black break-words">{material.title}</p>
                  <p className={"mt-1 text-[10px] " + muted}>{material.subject_name}{material.default_range ? " ・ " + material.default_range : ""}</p>
                </div>
                {selectedId === material.id && <span className="shrink-0 rounded-full bg-cyan-500/10 px-2 py-1 text-[9px] font-black text-cyan-600">選択中</span>}
              </div>
              {material.description && <p className={"mt-2 whitespace-pre-wrap text-[10px] leading-5 " + muted}>{material.description}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={secondary} disabled={disabled} onClick={() => onSelect(selectedId === material.id ? "" : material.id)}>
                  {selectedId === material.id ? "選択解除" : "タイマーに設定"}
                </button>
                <button type="button" className={secondary} disabled={disabled} onClick={() => beginEdit(material)}><Pencil size={12} />編集</button>
                <button type="button" className={secondary + " text-rose-500"} disabled={disabled || deletingId === material.id} onClick={() => void remove(material)}><Trash2 size={12} />{deletingId === material.id ? "削除中…" : "削除"}</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
