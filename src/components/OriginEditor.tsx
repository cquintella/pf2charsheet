import React, { useState, useRef } from 'react';
import { OriginDraft, type OriginInput, type OriginKind, type OriginRecord } from '../domain/Origin';
import { origins } from '../services/origins';
import { useI18n } from '../i18n/I18nContext';
import { ALL_ATTRIBUTES, ALL_SKILLS } from '../utils/formatters';
import { attributeName, skillName } from '../i18n/gameTerms';
import { useModalFocus } from '../utils/useModalFocus';
import { ConfirmDialog } from './ConfirmDialog';

interface Props { kind: OriginKind; record?: OriginRecord; ancestries: OriginRecord[]; onClose: () => void; onSaved: () => void; }
export const OriginEditor: React.FC<Props> = ({ kind, record, ancestries, onClose, onSaved }) => {
  const { t } = useI18n();
  const [initial] = useState<OriginInput>(() => new OriginDraft(record).input());
  const [form, setForm] = useState<OriginInput>(initial);
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<boolean>(false);
  const [confirmClose, setConfirmClose] = useState<boolean>(false);
  const requestClose = (): void => {
    if (busy) return;
    if (JSON.stringify(initial) !== JSON.stringify(form)) setConfirmClose(true);
    else onClose();
  };
  const modalRef = useRef<HTMLDivElement>(null);
  useModalFocus(modalRef, requestClose, !confirmClose);
  const field: string = 'w-full bg-inset border border-border-strong rounded p-2';
  const change = <K extends keyof OriginInput>(key: K, value: OriginInput[K]): void => setForm(previous => ({ ...previous, [key]: value }));
  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault(); setBusy(true); setError(false);
    try { await origins.save(kind,form,record?.id); onSaved(); }
    catch { setError(true); } finally { setBusy(false); }
  };
  return <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
    <div ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="origin-editor-title" className="bg-surface rounded-xl border border-border-strong p-5 max-w-3xl w-full max-h-[90vh] overflow-auto">
      <h2 id="origin-editor-title" className="text-xl font-bold mb-3">{t(record ? 'origins.edit' : 'origins.new')}</h2>
      <form onSubmit={save} className="space-y-3">
        {error && <p role="alert" className="text-status-danger">{t('origins.error')}</p>}
        <label className="block">{t('featEditor.name')}<input required maxLength={200} className={field} value={form.name} onChange={event => change('name',event.target.value)} /></label>
        <label className="block">{t('featEditor.source')}<input className={field} value={form.source} onChange={event => change('source',event.target.value)} /></label>
        <label className="block">{t('filters.rarity')}<select className={field} value={form.rarity} onChange={event => change('rarity',event.target.value as OriginInput['rarity'])}>{(['common','uncommon','rare','unique'] as const).map(value => <option key={value} value={value}>{t(`rarity.${value}`)}</option>)}</select></label>
        {kind === 'ancestry' && <>
          <div className="grid grid-cols-3 gap-3">
            <label>{t('common.hp')}<input className={field} type="number" min={1} max={100} required value={form.hp} onChange={event => change('hp',Number(event.target.value))} /></label>
            <label>{t('origins.speed')}<input className={field} type="number" min={0} max={200} required value={form.speed} onChange={event => change('speed',Number(event.target.value))} /></label>
            <label>{t('origins.size')}<select className={field} value={form.size} onChange={event => change('size',event.target.value)}>{(['tiny','sm','med','lg','huge','grg'] as const).map(size => <option key={size} value={size}>{t(`origins.size.${size}`)}</option>)}</select></label>
          </div>
          <fieldset><legend>{t('origins.flaws')}</legend><div className="flex flex-wrap gap-3">{ALL_ATTRIBUTES.map(attribute => <label key={attribute}><input type="checkbox" checked={form.flaws.includes(attribute)} onChange={event => change('flaws',event.target.checked ? [...form.flaws,attribute] : form.flaws.filter(value => value !== attribute))} /> {attributeName(t,attribute)}</label>)}</div></fieldset>
          <label className="block">{t('origins.languages')}<input className={field} value={form.languages.join(', ')} onChange={event => change('languages',event.target.value.split(','))} /></label>
          <label className="block">{t('origins.additionalLanguages')}<input className={field} type="number" min={0} max={100} required value={form.additionalLanguages} onChange={event => change('additionalLanguages',Number(event.target.value))} /></label>
        </>}
        {kind !== 'heritage' && <fieldset><legend>{t('origins.boosts')}</legend><p className="text-sm text-text-secondary">{t('origins.boostHint')}</p>{form.boosts.slice(0,kind === 'background' ? 2 : 3).map((slot,index) => <fieldset key={index} className="border border-border-subtle p-2 mt-2"><legend>{t('origins.boostSlot',{number:index+1})}</legend><div className="flex flex-wrap gap-3">{ALL_ATTRIBUTES.map(attribute => <label key={attribute}><input type="checkbox" checked={slot.includes(attribute)} onChange={event => change('boosts',form.boosts.map((values,position) => position !== index ? values : event.target.checked ? [...values,attribute] : values.filter(value => value !== attribute)))} /> {attributeName(t,attribute)}</label>)}</div></fieldset>)}</fieldset>}
        {kind === 'background' && <fieldset><legend>{t('origins.skills')}</legend><div className="grid grid-cols-2 gap-2">{ALL_SKILLS.map(skill => <label key={skill}><input type="checkbox" checked={form.skills.includes(skill)} onChange={event => change('skills',event.target.checked ? [...form.skills,skill] : form.skills.filter(value => value !== skill))} /> {skillName(t,skill)}</label>)}</div></fieldset>}
        {kind === 'heritage' && <label className="block">{t('common.ancestry')}<select className={field} value={form.ancestrySlug} onChange={event => change('ancestrySlug',event.target.value)}><option value="">{t('origins.versatile')}</option>{ancestries.map(ancestry => <option key={ancestry.id} value={ancestry.slug}>{ancestry.name}</option>)}</select></label>}
        <label className="block">{t('featEditor.description')}<textarea className={field} rows={5} value={form.description} onChange={event => change('description',event.target.value)} /></label>
        <details><summary>{t('catalogEditor.advanced')}</summary><p className="text-sm text-text-secondary">{t('catalogEditor.advancedHint')}</p><textarea aria-label={t('catalogEditor.advanced')} className={`${field} font-mono`} rows={8} value={form.systemJson} onChange={event => change('systemJson',event.target.value)} /></details>
        <div className="flex justify-end gap-3"><button type="button" disabled={busy} onClick={requestClose}>{t('common.cancel')}</button><button disabled={busy} className="bg-accent text-accent-contrast px-4 py-2 rounded">{t(busy ? 'common.saving' : 'common.save')}</button></div>
      </form>
    </div>
    {confirmClose && <ConfirmDialog title={t('app.unsavedTitle')} message={t('featEditor.discardChanges')} confirmLabel={t('app.dontSave')} onCancel={() => setConfirmClose(false)} onConfirm={onClose} />}
  </div>;
};
